// The feed's embedded data, read from #pagedata[data-blob] in the isolated world and
// projected to exactly what Bandpass needs. The blob also carries the fan's profile,
// their email in some builds, and 110 signed stream urls: none of that survives this
// function (BP-3, BP-6).
import * as z from "zod/mini";

const Id = z.number().check(z.int(), z.minimum(0), z.maximum(2 ** 53));

const RawTrack = z.object({
  track_id: Id,
  title: z.string(),
  duration: z.number().check(z.minimum(0)),
  album_id: z.nullable(z.optional(Id)),
  band_id: Id,
  art_id: z.nullable(z.optional(Id)),
  track_num: z.nullable(z.optional(z.number())),
});

const RawCollectors = z.object({
  thumbs: z.optional(z.array(z.unknown())),
  more_thumbs_available: z.optional(z.boolean()),
});
const RawThumbFan = z.object({ fan_id: z.number().check(z.int(), z.minimum(0)), username: z.optional(z.nullable(z.string())) });
const SLUG = /^[a-z0-9_.-]{1,64}$/;

const RawBlob = z.object({
  fan_info: z.object({ fan_id: Id }),
  feed: z.object({
    oldest_story_date: Id,
    newest_story_date: Id,
    following_bands: z.optional(z.nullable(z.record(z.string(), z.unknown()))),
    story_collectors: z.optional(z.nullable(z.record(z.string(), z.unknown()))),
  }),
  track_list: z.optional(z.nullable(z.array(z.unknown()))),
  item_lookup: z.optional(z.nullable(z.record(z.string(), z.unknown()))),
});
const RawLookup = z.object({ item_type: z.string(), purchased: z.optional(z.nullable(z.boolean())) });

export interface PageTrack { trackId: number; title: string; duration: number; albumId: number; bandId: number; artId: number; trackNum: number }
export interface PageData {
  fanId: number;
  oldestStoryDate: number;
  newestStoryDate: number;
  /** band id -> followed */
  followingBands: Record<string, boolean>;
  /** tralbum key -> { shown, more } supporter thumbs as the page rendered them */
  supporters: Record<string, { shown: number; more: boolean }>;
  /** The initial thumbs' fan ids and page slugs, for the page session's directory that matches Bandcamp's thumbs to fans you follow (2026-09-10). Memory only. */
  thumbFans?: Array<{ fanId: number; slug: string }>;
  tracks: PageTrack[];
  /** Rendered items the page already knows you own or wishlisted, keyed `${type}${id}`. */
  owned: string[];
  wishlisted: string[];
}

export function readPageData(doc: Document): PageData | null {
  try {
    const raw = doc.querySelector("#pagedata")?.getAttribute("data-blob");
    if (!raw) return null;
    const parsed = RawBlob.safeParse(JSON.parse(raw));
    if (!parsed.success) return null;
    const b = parsed.data;
    const followingBands: Record<string, boolean> = {};
    for (const [k, v] of Object.entries(b.feed.following_bands ?? {})) if (/^\d+$/.test(k)) followingBands[k] = Boolean(v);
    const supporters: Record<string, { shown: number; more: boolean }> = {};
    const thumbFans: Array<{ fanId: number; slug: string }> = [];
    const seenFans = new Set<number>();
    for (const [k, v] of Object.entries(b.feed.story_collectors ?? {})) {
      const c = RawCollectors.safeParse(v);
      if (/^[at]\d+$/.test(k) && c.success) {
        supporters[k] = { shown: c.data.thumbs?.length ?? 0, more: Boolean(c.data.more_thumbs_available) };
        for (const t of c.data.thumbs ?? []) {
          const f = RawThumbFan.safeParse(t);
          const slug = f.success && typeof f.data.username === "string" ? f.data.username.toLowerCase() : "";
          if (f.success && SLUG.test(slug) && !seenFans.has(f.data.fan_id)) { seenFans.add(f.data.fan_id); thumbFans.push({ fanId: f.data.fan_id, slug }); }
        }
      }
    }
    const tracks: PageTrack[] = [];
    for (const t of b.track_list ?? []) {
      const p = RawTrack.safeParse(t);
      if (!p.success) continue;
      tracks.push({ trackId: p.data.track_id, title: p.data.title, duration: p.data.duration, albumId: p.data.album_id ?? 0, bandId: p.data.band_id, artId: p.data.art_id ?? 0, trackNum: Math.max(0, Math.trunc(p.data.track_num ?? 0)) });
    }
    const owned: string[] = [];
    const wishlisted: string[] = [];
    for (const [k, v] of Object.entries(b.item_lookup ?? {})) {
      const l = RawLookup.safeParse(v);
      if (!l.success || !/^\d+$/.test(k) || (l.data.item_type !== "a" && l.data.item_type !== "t")) continue;
      (l.data.purchased ? owned : wishlisted).push(`${l.data.item_type}${k}`);
    }
    return { fanId: b.fan_info.fan_id, oldestStoryDate: b.feed.oldest_story_date, newestStoryDate: b.feed.newest_story_date, followingBands, supporters, thumbFans, tracks, owned, wishlisted };
  } catch {
    return null;
  }
}

const LoggedIn = z.object({ identities: z.optional(z.nullable(z.object({ fan: z.optional(z.nullable(z.object({ id: Id }))) }))), fan_info: z.optional(z.nullable(z.object({ fan_id: Id }))) });
/** The logged-in fan's id on any bandcamp.com page that carries `#pagedata` (`identities.fan.id`, else the feed's `fan_info`); null when logged out or unreadable (009: the pass runs in any apex tab). */
export function readLoggedInFanId(doc: Document): number | null {
  try {
    const raw = doc.querySelector<HTMLElement>("#pagedata")?.getAttribute("data-blob");
    if (!raw) return null;
    const p = LoggedIn.safeParse(JSON.parse(raw));
    if (!p.success) return null;
    return p.data.identities?.fan?.id ?? p.data.fan_info?.fan_id ?? null;
  } catch { return null; }
}
