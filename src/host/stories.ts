// Feed entries as data: the normaliser every later spec builds on, and the one call
// that fetches older stories the way Bandcamp's own page does. Never called on a timer.
import * as z from "zod/mini";
import { bandcampFetch, type Result } from "./http";

const Id = z.number().check(z.int(), z.minimum(0), z.maximum(2 ** 53));
const MaybeId = z.nullable(z.optional(Id));
const Str = z.nullable(z.optional(z.string()));

const RawEntry = z.object({
  story_type: z.string(),
  story_date: Str,
  fan_id: MaybeId,
  item_type: z.string(),
  item_id: Id,
  item_title: Str,
  item_url: Str,
  band_id: MaybeId,
  band_name: Str,
  album_id: MaybeId,
  album_title: Str,
  tralbum_type: Str,
  tralbum_id: MaybeId,
  featured_track: MaybeId,
  featured_track_title: Str,
  featured_track_duration: z.nullable(z.optional(z.number())),
  item_art_id: MaybeId,
  price: z.nullable(z.optional(z.number())),
  currency: Str,
  is_purchasable: z.nullable(z.optional(z.boolean())),
  is_preorder: z.nullable(z.optional(z.boolean())),
  also_collected_count: z.nullable(z.optional(z.number())),
  tags: z.nullable(z.optional(z.array(z.object({ name: z.string(), isloc: z.nullable(z.optional(z.boolean())) })))),
});

export interface Story {
  key: string;
  type: string;
  storyDate: number;
  fan: { id: number; name: string };
  item: { type: "a" | "t"; id: number; title: string; url: string };
  band: { id: number; name: string };
  albumId: number;
  featuredTrack: { id: number; title: string; duration: number } | null;
  artId: number;
  price: number;
  currency: string;
  purchasable: boolean;
  preorder: boolean;
  supporters: number;
  tags: { name: string; isLocation: boolean }[];
}

type Sidecar = Record<string, unknown>;

const nameOf = (sidecar: Sidecar, id: number): string => {
  const rec = sidecar[String(id)];
  return rec && typeof rec === "object" && typeof (rec as { name?: unknown }).name === "string" ? (rec as { name: string }).name : "";
};

const parseDate = (s: string | null | undefined): number => {
  const t = s ? Date.parse(s) : NaN;
  return Number.isFinite(t) ? Math.trunc(t / 1000) : 0;
};

const count = (n: number | null | undefined): number => (Number.isFinite(n) && n! >= 0 ? Math.min(Math.trunc(n!), 1e9) : 0);

export function normaliseEntry(entry: unknown, fanInfo: Sidecar, bandInfo: Sidecar): Story | null {
  const p = RawEntry.safeParse(entry);
  if (!p.success) return null;
  const e = p.data;
  const type = e.item_type === "a" || e.item_type === "t" ? e.item_type : e.tralbum_type === "a" || e.tralbum_type === "t" ? e.tralbum_type : null;
  if (!type) return null;
  const id = e.tralbum_id ?? e.item_id;
  const bandId = e.band_id ?? 0;
  const fanId = e.fan_id ?? 0;
  return {
    key: `${type}${id}`,
    type: e.story_type,
    storyDate: parseDate(e.story_date),
    fan: { id: fanId, name: nameOf(fanInfo, fanId) },
    item: { type, id, title: e.item_title ?? e.album_title ?? "", url: e.item_url ?? "" },
    band: { id: bandId, name: e.band_name ?? nameOf(bandInfo, bandId) },
    albumId: e.album_id ?? (type === "a" ? id : 0),
    featuredTrack: e.featured_track ? { id: e.featured_track, title: e.featured_track_title ?? "", duration: Math.max(0, e.featured_track_duration ?? 0) } : null,
    artId: e.item_art_id ?? 0,
    price: Math.max(0, e.price ?? 0),
    currency: e.currency ?? "",
    purchasable: Boolean(e.is_purchasable),
    preorder: Boolean(e.is_preorder),
    supporters: count(e.also_collected_count),
    tags: (e.tags ?? []).map((t) => ({ name: t.name, isLocation: Boolean(t.isloc) })),
  };
}

const RawFeedUpdates = z.object({
  ok: z.literal(true),
  stories: z.object({ entries: z.array(z.unknown()), oldest_story_date: Id, newest_story_date: Id }),
  fan_info: z.optional(z.nullable(z.record(z.string(), z.unknown()))),
  band_info: z.optional(z.nullable(z.record(z.string(), z.unknown()))),
  story_collectors: z.optional(z.nullable(z.record(z.string(), z.unknown()))),
});
const RawThumbs = z.object({ thumbs: z.optional(z.nullable(z.array(z.unknown()))) });
const RawThumbFan = z.object({ fan_id: Id, username: z.optional(z.nullable(z.string())) });
const SLUG = /^[a-z0-9_.-]{1,64}$/;

export interface FeedPage {
  stories: Story[]; oldest: number; newest: number; end: boolean;
  /** The page's thumbs, as fan id and page slug, once per fan: the page session's directory that matches Bandcamp's thumbs to the fans you follow (2026-09-10). Memory only, never in the walk store. */
  thumbFans?: Array<{ fanId: number; slug: string }>;
}

export function parseFeedUpdates(raw: unknown): Result<FeedPage> {
  const p = RawFeedUpdates.safeParse(raw);
  if (!p.success) return { ok: false, failure: { kind: "shape" } };
  const fanInfo = p.data.fan_info ?? {};
  const bandInfo = p.data.band_info ?? {};
  const stories = p.data.stories.entries.map((e) => normaliseEntry(e, fanInfo, bandInfo)).filter((s): s is Story => s !== null);
  const thumbFans: Array<{ fanId: number; slug: string }> = [];
  const seen = new Set<number>();
  for (const v of Object.values(p.data.story_collectors ?? {})) {
    const c = RawThumbs.safeParse(v);
    if (!c.success) continue;
    for (const t of c.data.thumbs ?? []) {
      const f = RawThumbFan.safeParse(t);
      const slug = f.success && typeof f.data.username === "string" ? f.data.username.toLowerCase() : "";
      if (f.success && SLUG.test(slug) && !seen.has(f.data.fan_id)) { seen.add(f.data.fan_id); thumbFans.push({ fanId: f.data.fan_id, slug }); }
    }
  }
  return { ok: true, value: { stories, oldest: p.data.stories.oldest_story_date, newest: p.data.stories.newest_story_date, end: p.data.stories.entries.length === 0, thumbFans } };
}

/** One page of older stories, exactly as the feed page requests it. The caller owns the cursor. */
export async function olderStories(fanId: number, olderThanSeconds: number): Promise<Result<FeedPage>> {
  if (!Number.isInteger(fanId) || !Number.isInteger(olderThanSeconds)) return { ok: false, failure: { kind: "shape" } };
  const r = await bandcampFetch("/fan_dash_feed_updates", { form: { fan_id: String(fanId), older_than: String(olderThanSeconds) } });
  return r.ok ? parseFeedUpdates(r.value) : r;
}
