// The research crawl's adapter: a job from the crawl's queue, by endpoint name and params, to Bandcamp's own request.
// The call itself is made by the crawl's worker from a bandcamp.com page in a real Chrome (ml/crawler/worker, spec 024),
// which bundles this file; the extension makes no research call since then. The answer goes back raw, status and body as
// text, so the queue keeps every field and sees a challenge page for what it is.
// The endpoints are the public ones the adapters already call (research/fan, research/following, research/discover).
import { firstCursor } from "./cursor";

type Params = Record<string, unknown>;
export interface ResearchRequest { method: "GET" | "POST"; path: string; json?: Record<string, unknown> }
export interface ResearchAnswer { status: number; ms: number; body: string; retryAfterMs?: number }

const id = (p: Params, k: string): number => { const v = p[k]; if (!Number.isSafeInteger(v) || (v as number) < 0) throw new Error(`bad ${k}`); return v as number; };
const type = (p: Params): "a" | "t" => { if (p.tralbum_type !== "a" && p.tralbum_type !== "t") throw new Error("bad tralbum_type"); return p.tralbum_type; };
const opt = (p: Params, k: string): unknown => p[k];
const FAN = ["collection_items", "wishlist_items", "following_fans", "followers", "following_bands"];

export function researchRequest(endpoint: string, p: Params, now: number): ResearchRequest {
  if (FAN.includes(endpoint)) return { method: "POST", path: `/api/fancollection/1/${endpoint}`, json: { fan_id: id(p, "fan_id"), older_than_token: (opt(p, "older_than_token") as string | undefined) ?? firstCursor(now), count: 100 } };
  if (endpoint === "collectors") {
    const base = { tralbum_type: type(p), tralbum_id: id(p, "tralbum_id") };
    return typeof p.token === "string" ? { method: "POST", path: "/api/tralbumcollectors/2/thumbs", json: { ...base, token: p.token, count: 500 } } : { method: "POST", path: "/api/tralbumcollectors/2/initial", json: { ...base, reviews_count: 20, thumbs_count: 500 } };
  }
  if (endpoint === "tralbum_details") return { method: "GET", path: `/api/mobile/24/tralbum_details?band_id=${id(p, "band_id")}&tralbum_type=${type(p)}&tralbum_id=${id(p, "tralbum_id")}` };
  if (endpoint === "band_details") return { method: "GET", path: `/api/mobile/24/band_details?band_id=${id(p, "band_id")}` };
  if (endpoint === "discover") {
    const q: Record<string, unknown> = {};
    for (const k of ["category_id", "tag_norm_names", "geoname_id", "slice", "time_facet_id"]) if (p[k] !== undefined) q[k] = p[k];
    return { method: "POST", path: "/api/discover/1/discover_web", json: { ...q, cursor: (p.cursor as string | undefined) ?? "*", size: 60, include_result_types: ["a", "s"] } };
  }
  throw new Error(`unknown endpoint ${endpoint}`);
}

/** A page's raw answer as the queue takes it: Retry-After counts on a 429 only, capped at an hour. Shared with the worker (ml/crawler/worker, spec 024). */
export function answerOf(r: { status: number; ms: number; body: string; retryAfter?: string | null }): ResearchAnswer {
  const ra = Number(r.retryAfter);
  return { status: r.status, ms: r.ms, body: r.body, ...(r.status === 429 && Number.isFinite(ra) && ra > 0 ? { retryAfterMs: Math.min(ra, 3_600) * 1000 } : {}) };
}
