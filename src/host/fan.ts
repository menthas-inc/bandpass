// A fan's whole collection, read for sorting (013), and the links to a fan's page and photo. Ground truth:
// research/fan/FAN_REFERENCE.md. Bandcamp's answers carry names, avatars, locations, urls and
// per-row tokens; all of it stays inside these functions. What leaves is catalogue data per item
// (BP-3, BP-6). 027: the first-page read the collection pass made, the follow list and the fan follow
// left with the pass and the person cards; `following_fans` and `fan_follow_cb` are no longer called.
import * as z from "zod/mini";
import { validIds } from "./crumb";
import { bandcampFetch, type Result } from "./http";
import { viewerOwnedFrom } from "./fanpage";
import { SCHEDULER } from "../scheduler/config";
import { firstCursor } from "./cursor";

const Id = z.number().check(z.int(), z.minimum(0), z.maximum(2 ** 53));
const Short = z.string().check(z.maxLength(400));
const SLUG = /^[a-z0-9_.-]{1,64}$/i;
/** `<unix seconds>:<item id>:<a|t|p>::`, nothing else is ever sent back as a cursor. */
const CURSOR = /^\d{1,12}:\d{0,16}:[a-z]{1,2}::?$/;
/** Bandcamp's `last_token` points at the twentieth item whatever the count (research 2026-10-15), so the cursor is the last row's own token, and `last_token` only when no row carries one. */
function nextCursor(rows: unknown[], lastToken: string | null | undefined): string | null {
  const last = rows.at(-1) as { token?: unknown } | undefined;
  if (last && typeof last.token === "string" && CURSOR.test(last.token)) return last.token;
  return lastToken && CURSOR.test(lastToken) ? lastToken : null;
}
const ErrorEnvelope = z.object({ error: z.literal(true) });
const monthOf = (s: string | null | undefined): number | null => {
  if (!s) return null;
  const t = Date.parse(s);
  if (!Number.isFinite(t)) return null;
  const d = new Date(t);
  return d.getUTCFullYear() * 100 + d.getUTCMonth() + 1;
};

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

/** 026: one page of a fan's wishlist at a hundred, for sorting it by the person's taste. The same answer shape as the collection's (research/wishlist/WISHLIST_REFERENCE.md), so the same parser. */
export async function fetchWishlistPage(pageFanId: number, cursor: string | null, o: { now?: () => number } = {}): Promise<Result<CollectionPage>> {
  if (!validIds(pageFanId)) return { ok: false, failure: { kind: "shape" } };
  const r = await bandcampFetch("/api/fancollection/1/wishlist_items", { json: { fan_id: pageFanId, older_than_token: cursor ?? firstCursor((o.now ?? Date.now)()), count: SCHEDULER.fanCollPageSize } });
  return r.ok ? parseCollectionPage(r.value) : r;
}

export { firstCursor };

/** Bandcamp's image host for a fan's or a band's photo id, ten digits zero-padded at the 42 px thumb size (009: the supporter row, the card's sidebar); undefined for none. */
export function avatarUrl(imageId: number): string | undefined {
  return Number.isInteger(imageId) && imageId > 0 && imageId < 1e10 ? `https://f4.bcbits.com/img/${String(imageId).padStart(10, "0")}_42.jpg` : undefined;
}

/** The fan's page for a slug the adapter vetted; null for anything else (SEC-1, AC-11). */
export function fanUrl(slug: string): string | null {
  return SLUG.test(slug) ? `https://bandcamp.com/${slug}` : null;
}
