// A release's record, projected. The raw response carries signed stream urls and
// the artist's prose; the projection carries neither (BP-3, BP-6).
import * as z from "zod/mini";
import { bandcampFetch, type Result } from "./http";

const Id = z.number().check(z.int(), z.minimum(0), z.maximum(2 ** 53));
const Str = z.nullable(z.optional(z.string()));

const RawTrack = z.object({ track_id: Id, title: Str, duration: z.nullable(z.optional(z.number())), track_num: z.nullable(z.optional(z.number())) });
const Raw = z.object({
  id: Id,
  type: z.string(),
  title: Str,
  tralbum_artist: Str,
  album_id: z.nullable(z.optional(Id)),
  art_id: z.nullable(z.optional(Id)),
  label: Str,
  release_date: z.nullable(z.optional(z.number())),
  band: z.optional(z.nullable(z.object({ band_id: z.optional(z.nullable(Id)) }))),
  tracks: z.array(z.unknown()),
});

export interface ReleaseTrack { id: number; title: string; duration: number; num: number }
export interface Release {
  key: string;
  type: "a" | "t";
  id: number;
  albumId: number;
  bandId: number;
  title: string;
  artist: string;
  trackCount: number;
  tracks: ReleaseTrack[];
  artId: number;
  label: string;
  releaseDate: number;
}

export function projectRelease(raw: unknown): Result<Release> {
  const p = Raw.safeParse(raw);
  if (!p.success || (p.data.type !== "a" && p.data.type !== "t")) return { ok: false, failure: { kind: "shape" } };
  const d = p.data;
  const type = d.type as "a" | "t";
  const tracks: ReleaseTrack[] = [];
  for (const t of d.tracks) {
    const r = RawTrack.safeParse(t);
    if (r.success) tracks.push({ id: r.data.track_id, title: r.data.title ?? "", duration: Math.max(0, Math.trunc(r.data.duration ?? 0)), num: Math.max(0, Math.trunc(r.data.track_num ?? 0)) });
  }
  return {
    ok: true,
    value: {
      key: `${type}${d.id}`,
      type,
      id: d.id,
      albumId: d.album_id ?? (type === "a" ? d.id : 0),
      bandId: d.band?.band_id ?? 0,
      title: d.title ?? "",
      artist: d.tralbum_artist ?? "",
      trackCount: tracks.length,
      tracks,
      artId: d.art_id ?? 0,
      label: d.label ?? "",
      releaseDate: Math.max(0, Math.trunc(d.release_date ?? 0)),
    },
  };
}

export async function fetchRelease(type: "a" | "t", id: number, bandId: number): Promise<Result<Release>> {
  if ((type !== "a" && type !== "t") || !Number.isInteger(id) || !Number.isInteger(bandId) || id < 0 || bandId < 0) return { ok: false, failure: { kind: "shape" } };
  const r = await bandcampFetch(`/api/mobile/24/tralbum_details?band_id=${bandId}&tralbum_type=${type}&tralbum_id=${id}`);
  return r.ok ? projectRelease(r.value) : r;
}
