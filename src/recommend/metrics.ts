// Per-algorithm metrics (012): every play started from a list carries the list's origin into the listen log;
// wishlist and cart adds are logged here; purchases come from the collection summary. The report
// attributes each outcome to the latest play of the album before it. Ids, origins, counts and times only (BP-6).
import { browser } from "wxt/browser";
import * as z from "zod/mini";
import type { GenerateSettings } from "../messages";

/** Bumped whenever a learned model changes, so the metrics compare versions. */
export const MODEL_VERSION = "012.1";
/** The Fans source (010's closeness). */
export const FANS_ORIGIN = "fans@010";
/** Bandcamp's own feed, played through Bandpass: the baseline. */
export const FEED_ORIGIN = "feed";
export const originOf = (what: GenerateSettings["what"]): string => (what === "fans" ? FANS_ORIGIN : `${what}@${MODEL_VERSION}`);


export type ActionKind = "wishlist" | "cart";
export type Action = [key: string, kind: ActionKind, at: number];
const KEY = (fanId: number) => `metrics:${fanId}`;
/** The action log's length: the oldest go first. */
const CAP = 5_000;
const Key = z.string().check(z.regex(/^[at]\d{1,16}$/));
const Schema = z.object({ v: z.literal(1), actions: z.array(z.tuple([Key, z.union([z.literal("wishlist"), z.literal("cart")]), z.number()])), /** The wishlist as last seen, to tell an add from a summary. */ wished: z.optional(z.array(Key)) });
type Metrics = z.infer<typeof Schema>;

export async function readMetrics(fanId: number): Promise<{ actions: Action[]; wished: string[] | null }> {
  try { const p = Schema.safeParse((await browser.storage.local.get(KEY(fanId)))[KEY(fanId)]); if (p.success) return { actions: p.data.actions, wished: p.data.wished ?? null }; } catch { /* none */ }
  return { actions: [], wished: null };
}
/** Writes in this context one after another: a read-modify-write each. */
let chain: Promise<void> = Promise.resolve();
const update = (fanId: number, fn: (m: Metrics) => Metrics): Promise<void> => {
  chain = chain.then(async () => {
    const cur = await readMetrics(fanId);
    const next = fn({ v: 1, actions: cur.actions, ...(cur.wished ? { wished: cur.wished } : {}) });
    await browser.storage.local.set({ [KEY(fanId)]: { ...next, actions: next.actions.slice(-CAP) } });
  }).catch(() => undefined);
  return chain;
};
/** A wishlist or cart add, at its time. A wishlist add joins the baseline so the next summary does not count it again. */
export function noteAction(fanId: number, key: string, kind: ActionKind, now: number): Promise<void> {
  if (!Key.safeParse(key).success) return Promise.resolve();
  return update(fanId, (m) => ({ ...m, actions: [...m.actions, [key, kind, now]], ...(kind === "wishlist" && m.wished && !m.wished.includes(key) ? { wished: [...m.wished, key] } : {}) }));
}
/** A fetched wishlist: the first is a silent baseline; after it, each key not seen before is an add at `now`. */
export function noteWishlist(fanId: number, wished: string[], now: number): Promise<void> {
  const keys = wished.filter((k) => Key.safeParse(k).success);
  return update(fanId, (m) => {
    if (!m.wished) return { ...m, wished: keys };
    const was = new Set(m.wished);
    return { ...m, actions: [...m.actions, ...keys.filter((k) => !was.has(k)).map((k): Action => [k, "wishlist", now])], wished: keys };
  });
}

export interface ListenIn { key: string; at: number; seconds: number; outcome: "ended" | "skipped"; origin?: string }
export interface OriginRow { origin: string; albums: number; listenSeconds: number; fullListens: number; earlySkips: number; wishlisted: number; carted: number; bought: number }
const OUTCOME_HORIZON = 7 * 24 * 3_600_000;
const PURCHASE_HORIZON = 30 * 24 * 3_600_000;
/** A play under this many seconds, every time it was played, is an early skip. */
const EARLY_SKIP_S = 30;
/** Per origin, over plays inside the window: the albums played, listen seconds per album, the shares with a full listen, with only early
    skips, wishlisted, carted and bought after. An outcome goes to the latest play of its album before it (seven days, thirty for a purchase). */
export function report(o: { now: number; windowMs: number; listens: ListenIn[]; actions: Action[]; purchases: Record<string, number>; albumOf: (key: string) => string }): OriginRow[] {
  type Unit = { seconds: number; ended: boolean; longest: number; wishlisted: boolean; carted: boolean; bought: boolean };
  const units = new Map<string, Map<string, Unit>>();
  const plays = new Map<string, Array<{ at: number; origin: string }>>();
  for (const l of o.listens) {
    if (l.at < o.now - o.windowMs || l.at > o.now) continue;
    const origin = l.origin ?? "other"; const album = o.albumOf(l.key);
    const byAlbum = units.get(origin) ?? new Map<string, Unit>(); units.set(origin, byAlbum);
    const u = byAlbum.get(album) ?? { seconds: 0, ended: false, longest: 0, wishlisted: false, carted: false, bought: false }; byAlbum.set(album, u);
    u.seconds += l.seconds; u.ended ||= l.outcome === "ended"; u.longest = Math.max(u.longest, l.seconds);
    const list = plays.get(album) ?? []; list.push({ at: l.at, origin }); plays.set(album, list);
  }
  const unitAt = (key: string, at: number, horizon: number): Unit | null => {
    const album = o.albumOf(key); let best: { at: number; origin: string } | null = null;
    for (const p of plays.get(album) ?? []) if (p.at <= at && at - p.at <= horizon && (!best || p.at > best.at)) best = p;
    return best ? units.get(best.origin)!.get(album)! : null;
  };
  for (const [key, kind, at] of o.actions) { const u = unitAt(key, at, OUTCOME_HORIZON); if (u) { if (kind === "wishlist") u.wishlisted = true; else u.carted = true; } }
  for (const [key, at] of Object.entries(o.purchases)) { const u = unitAt(key, at, PURCHASE_HORIZON); if (u) u.bought = true; }
  const rows: OriginRow[] = [];
  for (const [origin, byAlbum] of units) {
    const us = [...byAlbum.values()]; const n = us.length;
    const share = (f: (u: Unit) => boolean) => us.filter(f).length / n;
    rows.push({ origin, albums: n, listenSeconds: us.reduce((t, u) => t + u.seconds, 0) / n, fullListens: share((u) => u.ended), earlySkips: share((u) => !u.ended && u.longest < EARLY_SKIP_S), wishlisted: share((u) => u.wishlisted), carted: share((u) => u.carted), bought: share((u) => u.bought) });
  }
  return rows.sort((a, b) => (a.origin === "other" ? 1 : 0) - (b.origin === "other" ? 1 : 0) || (a.origin < b.origin ? -1 : a.origin > b.origin ? 1 : 0));
}
