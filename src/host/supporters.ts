// Supporters adapter: who bought an item, as fan ids and nothing else in the store. Bandcamp's
// response carries names, usernames, image ids, per-fan paging tokens and the
// buyer's comment; all of it stays inside this function (BP-6, 003 AC-12), except the first six
// thumbs (id, slug, image id, name), handed back for the page session's supporter row on a
// recommendation card the way the host draws its own; memory only, never stored (009). The
// paging token lives in a local for one task and is never stored or logged.
import * as z from "zod/mini";
import { SCHEDULER } from "../scheduler/config";
import { bandcampFetch, type Result } from "./http";

const Id = z.number().check(z.int(), z.minimum(0), z.maximum(2 ** 53));
const Thumb = z.object({ fan_id: Id, token: z.optional(z.nullable(z.string())), username: z.optional(z.nullable(z.string())), image_id: z.optional(z.nullable(z.number())), name: z.optional(z.nullable(z.string())) });
const THUMBS = 6;
const SLUG = /^[a-z0-9_.-]{1,64}$/;
const Initial = z.object({ thumbs: z.array(z.unknown()), more_thumbs_available: z.boolean() });
const Page = z.object({ results: z.array(z.unknown()), more_available: z.boolean() });

export interface Collectors {
  /** Unique fan ids, in Bandcamp's order (newest first). Package buyers of an album count. */
  fanIds: number[];
  /** Unique fans seen, equal to `fanIds.length` unless the ids cap cut the list. */
  total: number;
  /** False when the page cap or the ids cap stopped the walk before Bandcamp ran out. */
  complete: boolean;
  /** The fans' page slugs beside their ids, for the page session's directory that matches Bandcamp's thumbs (2026-09-10). Memory only: the collectors store writes named fields and never this. */
  fans?: Array<{ id: number; slug: string; /** The fan's photo id, 0 for none (2026-09-10 night: the person card's avatar). */ imageId: number }>;
  /** The first six buyers as the host's row draws them (009): id, slug (empty when not a page slug), image id (0 for none), name. Memory only. */
  thumbs?: Array<{ id: number; slug: string; imageId: number; name: string }>;
}

/** Full supporter list for one item, up to the page and ids caps. */
/** `pageCap` overrides the scheduler's page cap (009: the pass asks for one page per item). */
export async function fetchCollectors(type: "a" | "t", id: number, o: { pageCap?: number } = {}): Promise<Result<Collectors>> {
  if ((type !== "a" && type !== "t") || !Number.isInteger(id) || id < 0) return { ok: false, failure: { kind: "shape" } };
  const size = SCHEDULER.collectorsPageSize;
  const ids: number[] = [];
  const fans: Array<{ id: number; slug: string; imageId: number }> = [];
  const thumbs: Array<{ id: number; slug: string; imageId: number; name: string }> = [];
  const seen = new Set<number>();
  let token: string | null = null;
  let more = false;

  /** Returns how many rows parsed, or -1 when a non-empty page parsed nothing (the shape moved). */
  const take = (rows: unknown[]): { parsed: number; added: number } => {
    let parsed = 0, added = 0;
    for (const row of rows) {
      const p = Thumb.safeParse(row);
      if (!p.success) continue;
      parsed++;
      if (typeof p.data.token === "string") token = p.data.token;
      if (seen.has(p.data.fan_id)) continue;
      seen.add(p.data.fan_id);
      added++;
      if (ids.length < SCHEDULER.collectorsIdsCap) {
        ids.push(p.data.fan_id);
        const slug = typeof p.data.username === "string" ? p.data.username.toLowerCase() : "";
        if (SLUG.test(slug)) fans.push({ id: p.data.fan_id, slug, imageId: Number.isInteger(p.data.image_id) && (p.data.image_id as number) > 0 ? (p.data.image_id as number) : 0 });
        if (thumbs.length < THUMBS) thumbs.push({ id: p.data.fan_id, slug: SLUG.test(slug) ? slug : "", imageId: Number.isInteger(p.data.image_id) && (p.data.image_id as number) > 0 ? (p.data.image_id as number) : 0, name: typeof p.data.name === "string" ? p.data.name.slice(0, 100) : "" });
      }
    }
    return { parsed, added };
  };
  const room = () => ids.length < SCHEDULER.collectorsIdsCap;

  const first = await bandcampFetch("/api/tralbumcollectors/2/initial", { json: { tralbum_type: type, tralbum_id: id, reviews_count: 0, thumbs_count: size } });
  if (!first.ok) return first;
  const init = Initial.safeParse(first.value);
  if (!init.success) return { ok: false, failure: { kind: "shape" } };
  const first_ = take(init.data.thumbs);
  if (init.data.thumbs.length && first_.parsed === 0) return { ok: false, failure: { kind: "shape" } };
  more = init.data.more_thumbs_available;

  let pages = 1;
  let progressed = true;
  // Stop on the cap, on the ids cap, and when a page adds nothing new (a stuck token would
  // otherwise re-post the same page until the cap).
  const pageCap = o.pageCap ?? SCHEDULER.collectorsPageCap;
  while (more && room() && token && progressed && pages < pageCap) {
    const r = await bandcampFetch("/api/tralbumcollectors/2/thumbs", { json: { tralbum_type: type, tralbum_id: id, token, count: size } });
    if (!r.ok) return r;
    const page = Page.safeParse(r.value);
    if (!page.success) return { ok: false, failure: { kind: "shape" } };
    pages++;
    const got = take(page.data.results);
    if (page.data.results.length && got.parsed === 0) return { ok: false, failure: { kind: "shape" } };
    progressed = got.added > 0;
    more = page.data.more_available;
  }
  return { ok: true, value: { fanIds: ids, total: seen.size, complete: !more && room(), fans, thumbs } };
}
