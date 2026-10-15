// Another fan's collection page, the fans a fan follows, and the fan follow (009). Ground truth:
// research/fan/FAN_REFERENCE.md. Bandcamp's answers carry names, avatars, locations, urls and
// per-row tokens; all of it stays inside these functions. What leaves is catalogue data per item,
// a fan id with its page slug, and a purchase month (BP-3, BP-6, 009 AC-4).
import * as z from "zod/mini";
import { CrumbAnswer, crumbPost, validIds } from "./crumb";
import { bandcampFetch, type Result } from "./http";
import { viewerOwnedFrom } from "./fanpage";
import { SCHEDULER } from "../scheduler/config";

const Id = z.number().check(z.int(), z.minimum(0), z.maximum(2 ** 53));
const Short = z.string().check(z.maxLength(400));
const SLUG = /^[a-z0-9_.-]{1,64}$/i;
const RawItem = z.object({
  item_id: Id, tralbum_id: Id, tralbum_type: z.union([z.literal("a"), z.literal("t")]), band_id: Id,
  item_title: z.nullable(z.optional(Short)), band_name: z.nullable(z.optional(Short)), item_art_id: z.nullable(z.optional(Id)),
  also_collected_count: z.nullable(z.optional(Id)), purchased: z.nullable(z.optional(z.string())), is_private: z.nullable(z.optional(z.boolean())),
  // 012: the album a track belongs to (null for a single and on an album itself), the label and the genre, each optional (observed live 2026-10-14).
  album_id: z.nullable(z.optional(Id)), label_id: z.nullable(z.optional(Id)), label: z.nullable(z.optional(Short)), genre_id: z.nullable(z.optional(Id)),
  /** The item's own paging cursor: the next page starts from the last item's (research 2026-10-15). */
  token: z.nullable(z.optional(z.string())),
});
/** `<unix seconds>:<item id>:<a|t|p>::`, nothing else is ever sent back as a cursor. */
const CURSOR = /^\d{1,12}:\d{0,16}:[a-z]{1,2}::?$/;
/** Bandcamp's `last_token` points at the twentieth item whatever the count (research 2026-10-15), so the cursor is the last row's own token, and `last_token` only when no row carries one. */
function nextCursor(rows: unknown[], lastToken: string | null | undefined): string | null {
  const last = rows.at(-1) as { token?: unknown } | undefined;
  if (last && typeof last.token === "string" && CURSOR.test(last.token)) return last.token;
  return lastToken && CURSOR.test(lastToken) ? lastToken : null;
}
// `more_available` missing on a last page reads as false, not as a moved shape (host-page review 2026-09-10 night).
const Page = z.object({ items: z.array(z.unknown()), more_available: z.nullable(z.optional(z.boolean())), last_token: z.nullable(z.optional(z.string())) });
const RawFan = z.object({ fan_id: Id, trackpipe_url: z.nullable(z.optional(z.string())), image_id: z.nullable(z.optional(z.number())) });
const Follows = z.object({ followeers: z.array(z.unknown()), more_available: z.nullable(z.optional(z.boolean())), last_token: z.nullable(z.optional(z.string())) });
const FollowAnswer = CrumbAnswer;

export interface FanPageItem { key: string; type: "a" | "t"; id: number; bandId: number; artId: number; title: string; artist: string; supporters: number; /** yyyymm of the purchase, null when the date did not parse. */ month: number | null; /** 012: the album: an album's own id, a track's album, 0 for a single. */ albumId: number; /** 012: 0 and "" when unknown. */ labelId: number; labelName: string; genreId: number }
export interface FanPage { items: FanPageItem[]; /** Private items dropped at parse. */ dropped: number; /** Every item private, or the page said so: nothing kept, no second ask for ninety days. */ private: boolean; more: boolean; token: string | null; /** Bandcamp answered with its error envelope (`{error: true}`: no such fan, or a collection it will not show): no data, not a moved shape. */ error?: boolean }

const monthOf = (s: string | null | undefined): number | null => {
  if (!s) return null;
  const t = Date.parse(s);
  if (!Number.isFinite(t)) return null;
  const d = new Date(t);
  return d.getUTCFullYear() * 100 + d.getUTCMonth() + 1;
};

/** Names every field it keeps; spreads nothing (008's rule). */
function projectFanItem(raw: unknown): { item: FanPageItem | null; private: boolean } | null {
  const p = RawItem.safeParse(raw);
  if (!p.success) return null;
  const r = p.data;
  if (r.is_private) return { item: null, private: true };
  return { private: false, item: { key: `${r.tralbum_type}${r.tralbum_id}`, type: r.tralbum_type, id: r.tralbum_id, bandId: r.band_id, artId: r.item_art_id ?? 0, title: r.item_title ?? "", artist: r.band_name ?? "", supporters: r.also_collected_count ?? 0, month: monthOf(r.purchased), albumId: r.tralbum_type === "a" ? r.tralbum_id : r.album_id ?? 0, labelId: r.label_id ?? 0, labelName: r.label ?? "", genreId: r.genre_id ?? 0 } };
}

const ErrorEnvelope = z.object({ error: z.literal(true) });
export function parseFanPage(raw: unknown): Result<FanPage> {
  if (ErrorEnvelope.safeParse(raw).success) return { ok: true, value: { items: [], dropped: 0, private: true, more: false, token: null, error: true } };
  const p = Page.safeParse(raw);
  if (!p.success) return { ok: false, failure: { kind: "shape" } };
  const items: FanPageItem[] = [];
  let dropped = 0, parsed = 0;
  for (const row of p.data.items) {
    const r = projectFanItem(row);
    if (!r) continue;
    parsed++;
    if (r.private) { dropped++; continue; }
    if (r.item) items.push(r.item);
  }
  if (p.data.items.length > 0 && parsed === 0) return { ok: false, failure: { kind: "shape" } };
  const priv = parsed > 0 && items.length === 0;
  return { ok: true, value: { items, dropped, private: priv, more: priv ? false : (p.data.more_available ?? false), token: priv ? null : nextCursor(p.data.items, p.data.last_token) } };
}

// ---- 013: a fan's whole collection, read for sorting ----
const CollectionRaw = z.object({
  tralbum_id: Id, tralbum_type: z.union([z.literal("a"), z.literal("t")]), band_id: Id, item_type: z.nullable(z.optional(z.string())),
  item_title: z.nullable(z.optional(Short)), band_name: z.nullable(z.optional(Short)), item_art_id: z.nullable(z.optional(Id)), item_url: z.nullable(z.optional(z.string())),
  featured_track: z.nullable(z.optional(Id)), also_collected_count: z.nullable(z.optional(Id)), is_purchasable: z.nullable(z.optional(z.boolean())), is_preorder: z.nullable(z.optional(z.boolean())),
  num_streamable_tracks: z.nullable(z.optional(Id)), is_private: z.nullable(z.optional(z.boolean())), hidden: z.nullable(z.optional(z.boolean())), is_subscriber_only: z.nullable(z.optional(z.boolean())),
  album_id: z.nullable(z.optional(Id)), label_id: z.nullable(z.optional(Id)), label: z.nullable(z.optional(Short)), genre_id: z.nullable(z.optional(Id)), purchased: z.nullable(z.optional(z.string())),
});
const CollectionEnvelope = z.object({ items: z.array(z.unknown()), more_available: z.nullable(z.optional(z.boolean())), last_token: z.nullable(z.optional(z.string())), item_lookup: z.nullable(z.optional(z.record(z.string(), z.unknown()))) });
/** The release's own page on a Bandcamp subdomain; a custom domain or any other scheme is no link (SEC-1). */
const RELEASE_URL = /^https:\/\/[a-z0-9-]{1,63}\.bandcamp\.com\/(album|track)\/[A-Za-z0-9._~%-]{1,200}$/;

/** One item as a card and the sort need it. `month` and `labelName` are for the recommendations' row only; the sorting store keeps neither. */
export interface CollectionPageItem {
  key: string; type: "a" | "t"; id: number; bandId: number; albumId: number; artId: number; featuredTrackId: number;
  title: string; artist: string; url?: string; supporters: number; purchasable: boolean; preorder: boolean; trackCount?: number;
  labelId: number; genreId: number; month: number | null; labelName: string;
}
export interface CollectionPage { items: CollectionPageItem[]; /** Item keys the logged-in fan owns, from the answer's own lookup (memory only). */ viewerOwned: string[]; more: boolean; next: string | null; /** Rows not shown: private, hidden, subscriber-only. */ dropped: number; private: boolean; error?: boolean }

/** Default-deny: only an item Bandcamp marks `is_private: false` is kept, and never a hidden or subscriber-only one (013 AC-6). Names every field it keeps. */
function projectCollectionItem(raw: unknown): CollectionPageItem | "dropped" | null {
  const p = CollectionRaw.safeParse(raw);
  if (!p.success) return null;
  const r = p.data;
  if (r.is_private !== false || r.hidden === true || r.is_subscriber_only === true) return "dropped";
  const url = r.item_url && RELEASE_URL.test(r.item_url) ? r.item_url : undefined;
  return {
    key: `${r.tralbum_type}${r.tralbum_id}`, type: r.tralbum_type, id: r.tralbum_id, bandId: r.band_id, albumId: r.tralbum_type === "a" ? r.tralbum_id : r.album_id ?? 0,
    artId: r.item_art_id ?? 0, featuredTrackId: r.featured_track ?? 0, title: r.item_title ?? "", artist: r.band_name ?? "", ...(url ? { url } : {}),
    supporters: r.also_collected_count ?? -1, purchasable: r.is_purchasable !== false && (!r.item_type || r.item_type === "album" || r.item_type === "track"), preorder: r.is_preorder === true,
    ...(r.num_streamable_tracks !== null && r.num_streamable_tracks !== undefined ? { trackCount: r.num_streamable_tracks } : {}),
    labelId: r.label_id ?? 0, genreId: r.genre_id ?? 0, month: monthOf(r.purchased), labelName: r.label ?? "",
  };
}

export function parseCollectionPage(raw: unknown): Result<CollectionPage> {
  if (ErrorEnvelope.safeParse(raw).success) return { ok: true, value: { items: [], viewerOwned: [], more: false, next: null, dropped: 0, private: false, error: true } };
  const p = CollectionEnvelope.safeParse(raw);
  if (!p.success) return { ok: false, failure: { kind: "shape" } };
  const items: CollectionPageItem[] = [];
  let dropped = 0, parsed = 0;
  for (const row of p.data.items) {
    const r = projectCollectionItem(row);
    if (r === null) continue;
    parsed++;
    if (r === "dropped") dropped++; else items.push(r);
  }
  if (p.data.items.length > 0 && parsed === 0) return { ok: false, failure: { kind: "shape" } };
  const priv = parsed > 0 && items.length === 0;
  const keys = new Set(items.map((i) => i.key));
  return { ok: true, value: { items, viewerOwned: [...viewerOwnedFrom(p.data.item_lookup)].filter((k) => keys.has(k)), more: priv ? false : (p.data.more_available ?? false), next: priv ? null : nextCursor(p.data.items, p.data.last_token), dropped, private: priv } };
}

/** The release's own page when it is one on a Bandcamp subdomain over https; anything else is no link (SEC-1). */
export function releaseUrl(u: string | undefined | null): string | undefined {
  return u && RELEASE_URL.test(u) ? u : undefined;
}
/** Bandcamp's own "buy now" for a release: its page with the buy dialog asked for (research/fan: `…?action=buy`); only for a validated release url. */
export function buyNowUrl(itemUrl: string | undefined): string | undefined {
  return itemUrl && RELEASE_URL.test(itemUrl) ? `${itemUrl}?action=buy` : undefined;
}

/** 013: one page of a fan's collection at a hundred, for the person's sorting. */
export async function fetchCollectionPage(pageFanId: number, cursor: string | null, o: { now?: () => number } = {}): Promise<Result<CollectionPage>> {
  if (!validIds(pageFanId)) return { ok: false, failure: { kind: "shape" } };
  const r = await bandcampFetch("/api/fancollection/1/collection_items", { json: { fan_id: pageFanId, older_than_token: cursor ?? firstCursor((o.now ?? Date.now)()), count: SCHEDULER.fanCollPageSize } });
  return r.ok ? parseCollectionPage(r.value) : r;
}

/** Bandcamp's paging cursor is `<unix seconds>:<item id>:<type>::`; with no page in hand the first ask uses the clock and no id (accepted live 2026-09-14: twenty items and more, see `research/fan/FAN_REFERENCE.md`). */
export const firstCursor = (nowMs: number): string => `${Math.floor(nowMs / 1000)}::a::`;

export async function fetchFanPage(fanId: number, cursor: string | null, o: { now?: () => number; /** 2026-09-15: a person's "Load 20 more" asks a larger first page; bounded at a hundred. */ count?: number } = {}): Promise<Result<FanPage>> {
  if (!validIds(fanId)) return { ok: false, failure: { kind: "shape" } };
  const count = Math.max(1, Math.min(100, Math.trunc(o.count ?? 20)));
  const r = await bandcampFetch("/api/fancollection/1/collection_items", { json: { fan_id: fanId, older_than_token: cursor ?? firstCursor((o.now ?? Date.now)()), count } });
  return r.ok ? parseFanPage(r.value) : r;
}

export interface FollowingFans { fans: Array<{ fanId: number; slug: string; /** The fan's photo id, 0 for none (2026-09-10 night). */ imageId: number }>; more: boolean; token: string | null }

export function parseFollowingFans(raw: unknown): Result<FollowingFans> {
  const p = Follows.safeParse(raw);
  if (!p.success) return { ok: false, failure: { kind: "shape" } };
  const fans: FollowingFans["fans"] = [];
  for (const row of p.data.followeers) {
    const f = RawFan.safeParse(row);
    if (!f.success) continue;
    const m = f.data.trackpipe_url?.match(/^https:\/\/bandcamp\.com\/([^/?#]+)\/?$/);
    const slug = m?.[1];
    if (!slug || !SLUG.test(slug)) continue;
    fans.push({ fanId: f.data.fan_id, slug: slug.toLowerCase(), imageId: Number.isInteger(f.data.image_id) && (f.data.image_id as number) > 0 ? (f.data.image_id as number) : 0 });
  }
  return { ok: true, value: { fans, more: p.data.more_available ?? false, token: p.data.last_token ?? null } };
}

export async function fetchFollowingFans(fanId: number, cursor: string | null, count: number, o: { now?: () => number } = {}): Promise<Result<FollowingFans>> {
  if (!validIds(fanId) || !Number.isInteger(count) || count < 1 || count > 100) return { ok: false, failure: { kind: "shape" } };
  const r = await bandcampFetch("/api/fancollection/1/following_fans", { json: { fan_id: fanId, older_than_token: cursor ?? firstCursor((o.now ?? Date.now)()), count } });
  return r.ok ? parseFollowingFans(r.value) : r;
}

export interface FanFollowTarget { fanId: number; followId: number }
export interface FanFollowOutcome { /** The state after the call: the intent when Bandcamp said ok, the old state when it refused. */ following: boolean; refused?: "read_only" | "other" }

/** `POST /fan_follow_cb` with the page's crumb, one challenge replay, never a retry on a refusal (AC-11). */
export async function setFanFollowed(target: FanFollowTarget, on: boolean, doc: Document | null = typeof document !== "undefined" ? document : null): Promise<Result<FanFollowOutcome>> {
  if (!validIds(target.fanId, target.followId)) return { ok: false, failure: { kind: "shape" } };
  const base: Record<string, string> = { fan_id: String(target.fanId), follow_id: String(target.followId), action: on ? "follow" : "unfollow" };
  const r = await crumbPost("/fan_follow_cb", base, FollowAnswer, doc);
  if (r.ok) return { ok: true, value: { following: on } };
  if (r.failure.kind === "http" && r.failure.status === 403) return { ok: true, value: { following: !on, refused: r.failure.reason === "read_only" ? "read_only" : "other" } };
  return r;
}

/** Bandcamp's image host for a fan's or a band's photo id, ten digits zero-padded at the 42 px thumb size (009: the supporter row, the card's sidebar); undefined for none. */
export function avatarUrl(imageId: number): string | undefined {
  return Number.isInteger(imageId) && imageId > 0 && imageId < 1e10 ? `https://f4.bcbits.com/img/${String(imageId).padStart(10, "0")}_42.jpg` : undefined;
}

/** The fan's page for a slug the adapter vetted; null for anything else (SEC-1, AC-11). */
export function fanUrl(slug: string): string | null {
  return SLUG.test(slug) ? `https://bandcamp.com/${slug}` : null;
}
