// The play-time projection of a release: the tracks with their signed stream urls.
// Never cached (the urls expire and must not be stored, BP-3); `projectRelease`
// stays the url-free projection for the cache. The url gate is the schema.
import { webPurchasable } from "./release";
import * as z from "zod/mini";
import { Stream } from "../messages";
import { bandcampFetch, type Result } from "./http";

const Id = z.number().check(z.int(), z.minimum(0), z.maximum(2 ** 53));
const Str = z.nullable(z.optional(z.string()));
const RawTrack = z.object({
  track_id: Id, title: Str, duration: z.nullable(z.optional(z.number())), track_num: z.nullable(z.optional(z.number())), price: z.nullable(z.optional(z.number())),
  is_streamable: z.nullable(z.optional(z.boolean())), streaming_url: z.nullable(z.optional(z.record(z.string(), z.string()))), has_digital_download: z.nullable(z.optional(z.boolean())),
});
const Raw = z.object({
  id: Id, type: z.string(), title: Str, tralbum_artist: Str, album_id: z.nullable(z.optional(Id)), art_id: z.nullable(z.optional(Id)),
  label: Str, release_date: z.nullable(z.optional(z.number())), featured_track_id: z.nullable(z.optional(Id)),
  streaming_limit: z.nullable(z.optional(z.number())), bandcamp_url: Str,
  price: z.nullable(z.optional(z.number())), currency: Str, is_purchasable: z.nullable(z.optional(z.boolean())), has_digital_download: z.nullable(z.optional(z.boolean())), is_set_price: z.nullable(z.optional(z.boolean())),
  band: z.optional(z.nullable(z.object({ band_id: z.optional(z.nullable(Id)) }))), tracks: z.array(z.unknown()),
});

export interface StreamTrack { id: number; num: number; title: string; duration: number; streamable: boolean; url: string | null; /** The track's own price (the minimum when name-your-price); undefined when Bandcamp gives none. */ price?: number }
export interface ReleaseStreams {
  type: "a" | "t"; id: number; albumId: number; bandId: number; title: string; artist: string; artId: number; label: string; releaseDate: number;
  featuredTrackId: number; tracks: StreamTrack[];
  /** Bandcamp's free plays per track for this release (its own player stops at it); 0 when unlimited or unknown. */
  streamingLimit: number;
  /** The release's page on bandcamp.com over https, or null. Kept in memory by the caller, never stored. */
  releaseUrl: string | null;
  /** The release's price, which is the minimum for a name-your-price release (verified 2026-09-08); undefined when absent. */
  price?: number;
  currency?: string;
  /** False when Bandcamp says the release cannot be bought; undefined reads as purchasable. */
  purchasable?: boolean;
  /** A fixed price: no price picker (2026-09-14 evening). */
  setPrice?: boolean;
}
const RELEASE_URL = /^https:\/\/[a-z0-9-]+\.bandcamp\.com\/(album|track)\/[^\s"'<>?]+$/i;

export function projectStreams(raw: unknown): Result<ReleaseStreams> {
  const p = Raw.safeParse(raw);
  if (!p.success || (p.data.type !== "a" && p.data.type !== "t")) return { ok: false, failure: { kind: "shape" } };
  const d = p.data;
  const type = d.type as "a" | "t";
  const tracks: StreamTrack[] = [];
  for (const t of d.tracks) {
    const r = RawTrack.safeParse(t);
    if (!r.success) continue;
    const candidate = r.data.streaming_url?.["mp3-128"];
    const gate = candidate ? Stream.safeParse({ trackId: r.data.track_id, url: candidate }) : null;
    // A track Bandcamp says is not streamable gets no url, whatever the payload carries.
    const url = r.data.is_streamable === false ? null : gate?.success ? gate.data.url : null;
    const price = typeof r.data.price === "number" && r.data.price >= 0 && r.data.has_digital_download !== false && r.data.is_streamable !== false ? r.data.price : undefined;
    tracks.push({ id: r.data.track_id, num: Math.max(0, Math.trunc(r.data.track_num ?? 0)), title: r.data.title ?? "", duration: Math.max(0, r.data.duration ?? 0), streamable: r.data.is_streamable !== false && url !== null, url, ...(price !== undefined ? { price } : {}) });
  }
  const albumId = d.album_id ?? (type === "a" ? d.id : 0);
  return {
    ok: true,
    value: {
      type, id: d.id, albumId, bandId: d.band?.band_id ?? 0, title: d.title ?? "", artist: d.tralbum_artist ?? "", artId: d.art_id ?? 0, label: d.label ?? "", releaseDate: Math.max(0, Math.trunc(d.release_date ?? 0)),
      featuredTrackId: d.featured_track_id ?? tracks[0]?.id ?? 0, tracks, streamingLimit: Math.max(0, Math.trunc(d.streaming_limit ?? 0)),
      releaseUrl: d.bandcamp_url && RELEASE_URL.test(d.bandcamp_url.split("?")[0] ?? "") ? d.bandcamp_url.split("?")[0]! : null,
      ...(typeof d.price === "number" && d.price >= 0 ? { price: d.price } : {}),
      ...(d.currency && /^[A-Z]{3}$/.test(d.currency) ? { currency: d.currency } : {}),
      purchasable: webPurchasable(d.has_digital_download, d.is_purchasable),
      ...(typeof d.is_set_price === "boolean" ? { setPrice: d.is_set_price } : {}),
    },
  };
}

/** Fetched at play time, used for that play, dropped. */
export async function fetchStreams(type: "a" | "t", id: number, bandId: number): Promise<Result<ReleaseStreams>> {
  if ((type !== "a" && type !== "t") || !Number.isInteger(id) || !Number.isInteger(bandId) || id < 0 || bandId < 0) return { ok: false, failure: { kind: "shape" } };
  const r = await bandcampFetch(`/api/mobile/24/tralbum_details?band_id=${bandId}&tralbum_type=${type}&tralbum_id=${id}`);
  return r.ok ? projectStreams(r.value) : r;
}
