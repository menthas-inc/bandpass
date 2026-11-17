// The search adapter (019, BP-4): a pasted Bandcamp link parsed on the device and resolved through the menubar's own
// autocomplete call (`POST /api/bcsearch_public_api/1/autocomplete_elastic`, research/search/SEARCH_REFERENCE.md,
// probed again 2026-11-10). The pasted page is never requested: a subdomain is cross-origin from the feed, a custom
// domain is outside our host permissions, and the worker would meet the Client Challenge. The answer's rows carry
// their own address (custom domains as themselves), so an exact host-and-path match is the resolution. Rows are
// projected by allowlist; the analytics string, images, tags and locations never survive the parse (BP-6, SEC-1).
import * as z from "zod/mini";
import { bandcampFetch, type Result } from "./http";

export interface SeedLink { kind: "a" | "t" | "b"; host: string; /** Lowercased, no trailing slash; "" for an artist's root. */ path: string; /** The search text. */ text: string }
export interface SeedHit { kind: "release" | "band" | "label"; /** `a<id>` or `t<id>` for a release; null for a band or label. */ key: string | null; bandId: number; title: string; artist: string }

const MAX = 400;
const SLUG = /^[a-z0-9%_.~-]{1,300}$/;
const GENERIC = new Set(["www", "music", "shop"]);

const decode = (s: string): string => { try { return decodeURIComponent(s); } catch { return s; } };

/** The link, or null when it is not a release, artist or label page (019 AC-4, AC-6). */
export function parseSeedLink(raw: string): SeedLink | null {
  const text = raw.trim();
  if (!text || text.length > MAX) return null;
  let u: URL;
  try { u = new URL(text); } catch { return null; }
  if ((u.protocol !== "https:" && u.protocol !== "http:") || u.username || u.password || u.port) return null;
  const host = u.hostname.toLowerCase();
  if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(host) || host === "bandcamp.com" || host === "www.bandcamp.com") return null;
  const path = u.pathname.toLowerCase().replace(/\/+$/, "");
  const release = /^\/(album|track)\/([^/]+)$/.exec(path);
  if (release) {
    if (!SLUG.test(release[2]!)) return null;
    return { kind: release[1] === "album" ? "a" : "t", host, path, text: decode(release[2]!).replace(/-/g, " ").trim() };
  }
  if (path !== "" && path !== "/music" && path !== "/releases") return null;
  const sub = /^([a-z0-9-]+)\.bandcamp\.com$/.exec(host);
  if (/\.bandcamp\.com$/.test(host) && !sub) return null;
  const labels = host.split(".").slice(0, -1).filter((l) => !GENERIC.has(l));
  const word = sub ? sub[1]! : labels.sort((a, b) => b.length - a.length)[0];
  return word ? { kind: "b", host, path: "", text: word } : null;
}

const Id = z.number().check(z.int(), z.minimum(1), z.maximum(2 ** 53));
const Str = z.string().check(z.maxLength(2_000));
const Name = z.nullable(z.optional(Str));
const Band = z.object({ type: z.literal("b"), id: Id, name: Str, is_label: z.nullable(z.optional(z.boolean())), item_url_root: Str });
const Album = z.object({ type: z.literal("a"), id: Id, name: Str, band_id: Id, band_name: Name, item_url_root: Str, item_url_path: Str });
const Track = z.object({ type: z.literal("t"), id: Id, name: Str, band_id: Id, band_name: Name, album_id: z.nullable(z.optional(Id)), album_name: Name, item_url_root: Str, item_url_path: Str });
const Answer = z.object({ auto: z.object({ results: z.array(z.unknown()).check(z.maxLength(200)) }) });

type Row = z.infer<typeof Band> | z.infer<typeof Album> | z.infer<typeof Track>;
const short = (s: string | null | undefined): string => (s ?? "").slice(0, MAX);

function debug(message: string): void { if (import.meta.env.DEV) console.debug(`[bandpass] search: ${message}`); }
const KNOWN = new Set(["a", "t", "b"]);

/** The answer's rows by allowlist, fans and unknown types dropped; null when the answer has another shape, or when every
    band, album and track row lost a field it needs (a renamed field is a moved shape, not a miss; host-page review). */
export function projectResults(raw: unknown): Row[] | null {
  const p = Answer.safeParse(raw);
  if (!p.success) return null;
  const rows: Row[] = [];
  let known = 0;
  for (const r of p.data.auto.results) {
    if (KNOWN.has((r as { type?: unknown } | null)?.type as string)) known++;
    for (const S of [Band, Album, Track] as const) {
      const x = S.safeParse(r);
      if (x.success) {
        const { type, id, name, item_url_root } = x.data;
        if (type === "b") rows.push({ type, id, name, is_label: x.data.is_label === true, item_url_root });
        else if (type === "a") rows.push({ type, id, name, band_id: x.data.band_id, band_name: x.data.band_name ?? null, item_url_root, item_url_path: x.data.item_url_path });
        else rows.push({ type, id, name, band_id: x.data.band_id, band_name: x.data.band_name ?? null, album_id: x.data.album_id ?? null, album_name: x.data.album_name ?? null, item_url_root, item_url_path: x.data.item_url_path });
        break;
      }
    }
  }
  if (known > 0 && rows.length === 0) { debug(`${known} rows of a known type, none of the observed shape`); return null; }
  return rows;
}

/** A row's address as host and normalised path; null when it does not parse. `item_url_path` is absolute in live answers and a bare path in older ones. */
function addressOf(root: string, p?: string): { host: string; path: string } | null {
  try { const u = new URL(p ?? "", root); return { host: u.hostname.toLowerCase(), path: u.pathname.toLowerCase().replace(/\/+$/, "") }; } catch { return null; }
}

function hitOf(r: Row): SeedHit {
  if (r.type === "b") return { kind: r.is_label ? "label" : "band", key: null, bandId: r.id, title: short(r.name), artist: short(r.name) };
  const artist = short(r.band_name);
  if (r.type === "t" && r.album_id) return { kind: "release", key: `a${r.album_id}`, bandId: r.band_id, title: short(r.album_name) || short(r.name), artist };
  return { kind: "release", key: `${r.type}${r.id}`, bandId: r.band_id, title: short(r.name), artist };
}

/** The artist's words from a host: the subdomain with spaces for hyphens, or a custom domain's longest label that is not www, music or shop. */
function hostWords(host: string): string {
  const sub = /^([a-z0-9-]+)\.bandcamp\.com$/.exec(host);
  if (sub) return sub[1]!.replace(/-/g, " ");
  return host.split(".").slice(0, -1).filter((l) => !GENERIC.has(l)).sort((a, b) => b.length - a.length)[0] ?? "";
}

/** The row whose own address is the link's, or null (019 AC-7). One autocomplete call; for a release that misses, one more
    with the artist's words added, then one with the artist's words alone ("meadow" answers fifty rows without pi-pi-pi's track, "meadow pi pi pi" answers it first;
    bug 2026-11-10). Each call goes through `under`, the caller's pacing. Only from the apex: on a band's subdomain
    `bandcampFetch` would call that subdomain, and off bandcamp.com the call is not same-origin. */
export async function lookupSeed(link: SeedLink, under: <T>(fn: () => Promise<Result<T>>) => Promise<Result<T>> = (fn) => fn()): Promise<Result<SeedHit | null>> {
  if (typeof location !== "undefined" && location.hostname !== "bandcamp.com") return { ok: false, failure: { kind: "network" } };
  const words = link.kind === "b" ? "" : hostWords(link.host);
  // Last, the artist's words alone: their releases come back by name when the title's words do not reach them
  // ("are u ok 2" and "are u ok 2 saltqueen" miss saltqueen's are-u-ok-2; "saltqueen" answers it first; bug 2026-11-17).
  const texts = [link.text, ...(words && !link.text.includes(words) ? [`${link.text} ${words}`.slice(0, MAX)] : []), ...(words && words !== link.text ? [words] : [])];
  for (const text of texts) {
    // fan_id null: the lookups do not join the person's search profile (019 security review); the answer is the same catalogue.
    const r = await under(() => bandcampFetch("/api/bcsearch_public_api/1/autocomplete_elastic", { json: { search_text: text, search_filter: link.kind, fan_id: null, full_page: false } }));
    if (!r.ok) return r;
    const rows = projectResults(r.value);
    if (!rows) return { ok: false, failure: { kind: "shape" } };
    const hit = matchRow(link, rows);
    if (hit) return { ok: true, value: hit };
  }
  return { ok: true, value: null };
}

/** The row for the link: an exact host first, then a custom domain standing in for the artist's subdomain. */
function matchRow(link: SeedLink, rows: Row[]): SeedHit | null {
  // An artist on their own domain answers with that domain even when the person pasted the bandcamp subdomain
  // (x-kalay.bandcamp.com → xkalay.com, bug 2026-11-10): after an exact host, a custom-domain row stands in for a
  // subdomain whose name, without its hyphens, is one of that domain's labels; the path must still match.
  const sub = /^([a-z0-9-]+)\.bandcamp\.com$/.exec(link.host)?.[1];
  const squash = (x: string) => x.replace(/[^a-z0-9]/g, "");
  const sameArtist = (host: string) => Boolean(sub) && !/(^|\.)bandcamp\.com$/.test(host) && host.split(".").some((l) => squash(l) === squash(sub!));
  for (const accept of [(host: string) => host === link.host, sameArtist]) {
    for (const row of rows) {
      if (row.type !== link.kind) continue;
      const at = row.type === "b" ? addressOf(row.item_url_root) : addressOf(row.item_url_root, row.item_url_path);
      if (at && accept(at.host) && (row.type === "b" || at.path === link.path)) return hitOf(row);
    }
  }
  return null;
}
