// The band adapter (010, BP-4): a band's or a label's discography from `GET /api/mobile/24/band_details`,
// probed 2026-09-14 (research/following/FOLLOWING_REFERENCE.md): newest first, `artist_name` null on the band's
// own releases and set on a collaboration or on a label's release, the artist's own `band_id` on each entry of a
// label's list, a roster under `artists` on a label. Projected field by field; the bio, sites, location, merch,
// shows, urls and image ids never survive the parse (BP-6).
import * as z from "zod/mini";
import { bandcampFetch, type Result } from "./http";
import { SCHEDULER } from "../scheduler/config";

const Id = z.number().check(z.int(), z.minimum(0), z.maximum(2 ** 53));
const Str = z.nullable(z.optional(z.string()));
const RawEntry = z.object({ item_id: Id, item_type: Str, artist_name: Str, band_name: Str, title: Str, art_id: z.nullable(z.optional(z.number())), release_date: Str, band_id: z.nullable(z.optional(Id)) });
const Raw = z.object({ id: Id, name: Str, artists: z.nullable(z.optional(z.array(z.unknown()))), discography: z.nullable(z.optional(z.array(z.unknown()))) });
/** Bandcamp answers a dead or unknown band with a 200 and an error envelope (`{ error: true, error_message }`, the 404 fixture); the pass tombstones it. */
const Gone = z.object({ error: z.literal(true) });

export interface BandRelease { key: string; type: "a" | "t"; title: string; artist: string; artId: number; bandId: number; releasedAt: number | null }
export interface BandDetails { id: number; name: string; kind: "artist" | "label" | "unknown"; releases: BandRelease[]; /** Entries of a type the projection does not know (merch and the like). */ dropped: number }

const short = (s: string | null | undefined): string => (s ?? "").slice(0, 400);
const parseDate = (s: string | null | undefined): number | null => { if (!s) return null; const t = Date.parse(s); return Number.isFinite(t) ? t : null; };

/** The answer projected, or null when its shape is unknown or it answers for another band. */
export function projectBandDetails(raw: unknown, bandId: number, _now: number): BandDetails | null {
  void _now; // the clock is the caller's; kept in the signature for the freshness rule's sake
  const p = Raw.safeParse(raw);
  if (!p.success || p.data.id !== bandId) return null;
  const name = short(p.data.name);
  const listed = p.data.discography ?? [];
  const kind: BandDetails["kind"] = !listed.length ? "unknown" : Array.isArray(p.data.artists) ? (p.data.artists.length > 0 ? "label" : "artist") : "unknown";
  const releases: Array<BandRelease & { i: number }> = [];
  let dropped = 0;
  listed.forEach((e, i) => {
    const r = RawEntry.safeParse(e);
    if (!r.success) { dropped++; return; }
    const type = r.data.item_type === "album" ? "a" : r.data.item_type === "track" ? "t" : null;
    if (!type) { dropped++; return; }
    const art = r.data.art_id;
    releases.push({ i, key: `${type}${r.data.item_id}`, type, title: short(r.data.title), artist: short(r.data.artist_name) || short(r.data.band_name) || name, artId: typeof art === "number" && Number.isInteger(art) && art > 0 ? art : 0, bandId: r.data.band_id ?? bandId, releasedAt: parseDate(r.data.release_date) });
  });
  // Newest first, undated last, the answer's own order between equals.
  releases.sort((a, b) => (b.releasedAt ?? -Infinity) - (a.releasedAt ?? -Infinity) || a.i - b.i);
  return { id: p.data.id, name, kind, releases: releases.slice(0, SCHEDULER.bandKeep).map((r) => { const { i, ...rest } = r; void i; return rest; }), dropped };
}

/** One GET, no crumb; a 404 or 410 is `http`, an answer of another shape is `shape`. */
export async function fetchBandDetails(bandId: number, now = Date.now()): Promise<Result<BandDetails>> {
  if (!Number.isInteger(bandId) || bandId <= 0) return { ok: false, failure: { kind: "shape" } };
  const r = await bandcampFetch(`/api/mobile/24/band_details?band_id=${bandId}`);
  if (!r.ok) return r;
  if (Gone.safeParse(r.value).success) return { ok: false, failure: { kind: "http", status: 404 } };
  const b = projectBandDetails(r.value, bandId, now);
  return b ? { ok: true, value: b } : { ok: false, failure: { kind: "shape" } };
}
