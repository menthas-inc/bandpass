// A release's record, projected. The raw response carries signed stream urls and
// the artist's prose; the projection carries neither (BP-3, BP-6).
import * as z from "zod/mini";
import { bandcampFetch, type Result } from "./http";

const Id = z.number().check(z.int(), z.minimum(0), z.maximum(2 ** 53));
const Str = z.nullable(z.optional(z.string()));

const RawTag = z.object({ name: Str, norm_name: Str });
/** A tag's slug as Bandcamp's discover path takes it. */
const TAG = /^[a-z0-9._-]{1,64}$/;
const RawTrack = z.object({ track_id: Id, title: Str, duration: z.nullable(z.optional(z.number())), track_num: z.nullable(z.optional(z.number())), price: z.nullable(z.optional(z.number())), has_digital_download: z.nullable(z.optional(z.boolean())), is_streamable: z.nullable(z.optional(z.boolean())) });
const Raw = z.object({
  id: Id,
  type: z.string(),
  title: Str,
  tralbum_artist: Str,
  album_id: z.nullable(z.optional(Id)),
  art_id: z.nullable(z.optional(Id)),
  label: Str,
  release_date: z.nullable(z.optional(z.number())),
  band: z.optional(z.nullable(z.object({ band_id: z.optional(z.nullable(Id)), image_id: z.optional(z.nullable(z.number())) }))),
  tracks: z.array(z.unknown()),
  price: z.nullable(z.optional(z.number())),
  currency: Str,
  is_purchasable: z.nullable(z.optional(z.boolean())),
  is_preorder: z.nullable(z.optional(z.boolean())),
  has_digital_download: z.nullable(z.optional(z.boolean())),
  is_set_price: z.nullable(z.optional(z.boolean())),
  label_id: z.nullable(z.optional(Id)),
  featured_track_id: z.nullable(z.optional(Id)),
  tags: z.nullable(z.optional(z.array(z.unknown()))),
  bandcamp_url: Str,
});

/** A tag as the story footer shows it (009): its name and its discover slug; the url is `tagUrl`'s alone. */
export interface ReleaseTag { name: string; slug: string }
export interface ReleaseTrack { id: number; title: string; duration: number; num: number; price?: number; /** False when Bandcamp streams no audio for it (011): the card's row is drawn disabled. Absent means playable. */ streamable?: false }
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
  /** The band's own currency, as the release call gives it (005 D3); absent on an older cached entry. */
  price?: number;
  currency?: string;
  purchasable?: boolean;
  /** Bandcamp's `is_set_price`: a fixed price, so no price picker is offered (2026-09-14 evening); absent on an older cached entry. */
  setPrice?: boolean;
  /** Bandcamp's `is_preorder` (011): a band page has no other word for it; no release cart row then, the released tracks still sell. Absent otherwise. */
  preorder?: true;
  /** The label's own band id (010): the one way a label is matched; absent when the release names no label or on an older entry. */
  labelId?: number;
  /** 014: an album's featured track as Bandcamp names it (the card's lead track after the fans' own buys); absent on a track, when none is given, or on an older cached entry. */
  featuredTrackId?: number;
  /** The release's tags, at most twenty; absent when Bandcamp gave none. */
  tags?: ReleaseTag[];
  /** The band's photo id for the card's sidebar (`avatarUrl`), 0 when none (2026-09-10 night); absent on an older cached entry. */
  bandImageId?: number;
  /** The item's own page, the one url the projection keeps (2026-09-10 night: the recommendation card's title, buy now and more... are Bandcamp's links); https only. */
  pageUrl?: string;
}

/** The item's page as origin and path alone, https only: no query, no hash, nothing that could carry a token or a referrer (SEC-1). */
function pageUrlOf(raw: string | null | undefined): { pageUrl?: string } {
  if (typeof raw !== "string") return {};
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:" || !/^[a-z0-9.-]+$/i.test(u.hostname) || u.username || u.password) return {};
    const pageUrl = `${u.origin}${u.pathname}`;
    return pageUrl.length <= 400 ? { pageUrl } : {};
  } catch { return {}; }
}

export function projectRelease(raw: unknown): Result<Release> {
  const p = Raw.safeParse(raw);
  if (!p.success || (p.data.type !== "a" && p.data.type !== "t")) return { ok: false, failure: { kind: "shape" } };
  const d = p.data;
  const type = d.type as "a" | "t";
  const tracks: ReleaseTrack[] = [];
  for (const t of d.tracks) {
    const r = RawTrack.safeParse(t);
    // A track is sold on its own when it has a digital download, a price and is streamable (a preorder's unreleased tracks carry a price
    // but no stream and no "buy track"); the mobile API's per-track `is_purchasable` is not the web's answer (research 2026-09-09).
    if (r.success) tracks.push({ id: r.data.track_id, title: r.data.title ?? "", duration: Math.max(0, Math.trunc(r.data.duration ?? 0)), num: Math.max(0, Math.trunc(r.data.track_num ?? 0)), ...(typeof r.data.price === "number" && r.data.has_digital_download !== false && r.data.is_streamable !== false ? { price: Math.max(0, r.data.price) } : {}), ...(r.data.is_streamable === false ? { streamable: false as const } : {}) });
  }
  const tags: ReleaseTag[] = [];
  for (const t of d.tags ?? []) {
    const r = RawTag.safeParse(t);
    if (r.success && typeof r.data.name === "string" && r.data.name.trim() && typeof r.data.norm_name === "string" && TAG.test(r.data.norm_name) && tags.length < 20) tags.push({ name: r.data.name.trim().slice(0, 100), slug: r.data.norm_name });
  }
  return {
    ok: true,
    value: {
      key: `${type}${d.id}`,
      type,
      id: d.id,
      albumId: d.album_id ?? (type === "a" ? d.id : 0),
      bandId: d.band?.band_id ?? 0,
      bandImageId: Number.isInteger(d.band?.image_id) && (d.band!.image_id as number) > 0 ? (d.band!.image_id as number) : 0,
      title: d.title ?? "",
      artist: d.tralbum_artist ?? "",
      trackCount: tracks.length,
      tracks,
      artId: d.art_id ?? 0,
      label: d.label ?? "",
      releaseDate: Math.max(0, Math.trunc(d.release_date ?? 0)),
      // A missing price stays unknown rather than reading as free (review 2026-09-09); the currency is kept only as an ISO code, as streams.ts does.
      ...(typeof d.price === "number" ? { price: Math.max(0, d.price) } : {}),
      ...(typeof d.currency === "string" && /^[A-Z]{3}$/.test(d.currency) ? { currency: d.currency } : {}),
      purchasable: webPurchasable(d.has_digital_download, d.is_purchasable),
      ...(typeof d.is_set_price === "boolean" ? { setPrice: d.is_set_price } : {}),
      ...(d.is_preorder === true ? { preorder: true as const } : {}),
      ...(typeof d.label_id === "number" && d.label_id > 0 ? { labelId: d.label_id } : {}),
      ...(type === "a" && typeof d.featured_track_id === "number" && d.featured_track_id > 0 ? { featuredTrackId: d.featured_track_id } : {}),
      ...(Array.isArray(d.tags) ? { tags } : {}),
      ...(pageUrlOf(d.bandcamp_url)),
    },
  };
}

/**
 * What the web sells: a release with a digital download. `is_purchasable` from the mobile API was false on an
 * album the site sells whole and track by track (a discounted "bonus" album, 2026-09-09), so it only counts
 * when the download flag is absent.
 */
export function webPurchasable(hasDigitalDownload: boolean | null | undefined, isPurchasable: boolean | null | undefined): boolean {
  if (typeof hasDigitalDownload === "boolean") return hasDigitalDownload;
  return isPurchasable !== false;
}

/** The band's page: the origin of the item's page (a bandcamp.com subdomain or the band's own domain), https only; undefined otherwise (2026-09-10 night). */
export function bandUrl(pageUrl: string): string | undefined {
  try { const u = new URL(pageUrl); return u.protocol === "https:" ? u.origin : undefined; } catch { return undefined; }
}

/** The discover page for a tag slug the adapter vetted; undefined for anything else (SEC-1). */
export function tagUrl(slug: string): string | undefined {
  return TAG.test(slug) ? `https://bandcamp.com/discover/${slug}` : undefined;
}

export async function fetchRelease(type: "a" | "t", id: number, bandId: number): Promise<Result<Release>> {
  if ((type !== "a" && type !== "t") || !Number.isInteger(id) || !Number.isInteger(bandId) || id < 0 || bandId <= 0) return { ok: false, failure: { kind: "shape" } };
  const r = await bandcampFetch(`/api/mobile/24/tralbum_details?band_id=${bandId}&tralbum_type=${type}&tralbum_id=${id}`);
  return r.ok ? projectRelease(r.value) : r;
}
