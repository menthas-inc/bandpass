// Per-algorithm metrics (012): every play started from a list carries the list's origin into the listen log;
// wishlist and cart adds are logged here; purchases come from the collection summary. The report
// attributes each outcome to the latest play of the album before it. Ids, origins, counts and times only (BP-6).
import { browser } from "wxt/browser";
import * as z from "zod/mini";
import { ImpressionSchema, SlotSchema, StoryKey, type LikeOrder } from "../messages";

/** The browser's own rankers' version: stamps a Like list walked here, and the Build log. */
export const MODEL_VERSION = "014";
/** Bandcamp's own feed, played through Bandpass: the baseline. */
export const FEED_ORIGIN = "feed";
/** 023: For you, the server's nightly list, on the web and the phone alike (015 named it for the laptop it came from). The server's model versions itself. */
export const LOCAL_ORIGIN = "local@1";
/** 2026-11-20: plays started on a page rather than a list: the band's page, discover, and a fan's page (see fanPageOrigin). */
export const BAND_ORIGIN = "band";
export const DISCOVER_ORIGIN = "discover";
/** The person's own collection or wishlist, or another fan's page, read off the address at the time of the play. */
/** 026 AC-15: a play from a list in taste order carries the list's own origin with this spec's number: `band@026`, `collection@026`, `fan@026`, `feed@026` (Like this has its own, 027). */
export const TASTE_ORIGIN = "@026";
/** 027 AC-21: a play from a Like this list says which engine and which order listed it, composed on the device and naming no seed. Fans also bought (the walk):
    `like@027.1` List order, `.2` Blended, `.3` Your taste; Nearby albums (slice C): `.4`, `.5`, `.6`. The phone composes the same six. */
export type LikeEngine = "walk" | "near";
export const LIKE_ENGINES: readonly LikeEngine[] = ["walk", "near"];
export const LIKE_ORDERS: readonly LikeOrder[] = ["list", "blended", "taste"];
export const likeOrigin = (engine: LikeEngine, order: LikeOrder): string => `like@027.${LIKE_ENGINES.indexOf(engine) * 3 + LIKE_ORDERS.indexOf(order) + 1}`;
export const fanPageOrigin = (ownPage: boolean, pathname: string): "collection" | "wishlist" | "fan" => (!ownPage ? "fan" : /\/wishlist\/?$/.test(pathname) ? "wishlist" : "collection");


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

// ---- 014: the Build log and the impressions (the research's O0), each under its own `metrics:` key, written by the worker alone ----
const BUILDS = (fanId: number) => `metrics:builds:${fanId}`;
const IMPRESSIONS = (fanId: number) => `metrics:imp:${fanId}`;
const BUILD_CAP = 30;
const IMPRESSION_CAP = 5_000;
const BuildSchema = z.object({ at: z.number(), version: z.string().check(z.maxLength(16)), what: z.union([z.literal("albums"), z.literal("labels"), z.literal("local")]), list: z.array(StoryKey).check(z.maxLength(200)), newToMe: z.optional(z.array(StoryKey).check(z.maxLength(200))), slots: z.array(SlotSchema).check(z.maxLength(10)) });
export type Build = z.infer<typeof BuildSchema>;
/** A drawn card: key, 0-based position, time, the list's origin, the Build's time. */
export type Impression = z.infer<typeof ImpressionSchema>;
const readList = async <T,>(key: string, row: z.ZodMiniType<T>): Promise<T[]> => {
  try { const p = z.array(row).safeParse((await browser.storage.local.get(key))[key]); if (p.success) return p.data; } catch { /* none */ }
  return [];
};
/** `merge` (impressions): what to keep of the stored rows and the new ones. */
const append = <T,>(key: string, row: z.ZodMiniType<T>, rows: T[], cap: number, merge: (old: T[], rows: T[]) => T[] = (old, r) => [...old, ...r]): Promise<void> => {
  chain = chain.then(async () => { await browser.storage.local.set({ [key]: merge(await readList(key, row), rows).slice(-cap) }); }).catch(() => undefined);
  return chain;
};
/** The report's window: an impression older than it is never read again (BP-6). */
const IMPRESSION_MAX_AGE = 30 * 24 * 3_600_000;
export const readBuilds = (fanId: number): Promise<Build[]> => readList(BUILDS(fanId), BuildSchema);
export const readImpressions = (fanId: number): Promise<Impression[]> => readList(IMPRESSIONS(fanId), ImpressionSchema);
/** One Build of a release list; refused whole unless it is ids, positions and times only (BP-6). */
export function noteBuild(fanId: number, b: Build): Promise<void> {
  const p = BuildSchema.safeParse(b);
  return p.success ? append(BUILDS(fanId), BuildSchema, [p.data], BUILD_CAP) : Promise.resolve();
}
/** Cards drawn; a malformed row is dropped, so is one already stored for its Build, origin, key and position (two open tabs), and anything past the report's window. */
export function noteImpressions(fanId: number, rows: Impression[], now = Date.now()): Promise<void> {
  const ok = rows.flatMap((r) => { const p = ImpressionSchema.safeParse(r); return p.success ? [p.data] : []; });
  const id = ([key, pos, , origin, buildAt]: Impression) => `${buildAt}|${origin}|${key}|${pos}`;
  return ok.length ? append(IMPRESSIONS(fanId), ImpressionSchema, ok, IMPRESSION_CAP, (old, fresh) => {
    const seen = new Set(old.map(id)); const keep = (r: Impression) => r[2] >= now - IMPRESSION_MAX_AGE;
    return [...old, ...fresh.filter((r) => { const k = id(r); if (seen.has(k)) return false; seen.add(k); return true; })].filter(keep);
  }) : Promise.resolve();
}

export interface ListenIn { key: string; at: number; seconds: number; outcome: "ended" | "skipped"; origin?: string }
export interface OriginRow { origin: string; albums: number; listenSeconds: number; fullListens: number; earlySkips: number; wishlisted: number; carted: number; bought: number; /** 014: cards drawn from the list in the window. */ shown: number }
const OUTCOME_HORIZON = 7 * 24 * 3_600_000;
const PURCHASE_HORIZON = 30 * 24 * 3_600_000;
/** A play under this many seconds, every time it was played, is an early skip. */
const EARLY_SKIP_S = 30;
/** Per origin, over plays inside the window: the albums played, listen seconds per album, the shares with a full listen, with only early
    skips, wishlisted, carted and bought after. An outcome goes to the latest play of its album before it (seven days, thirty for a purchase). */
export function report(o: { now: number; windowMs: number; listens: ListenIn[]; actions: Action[]; purchases: Record<string, number>; albumOf: (key: string) => string; impressions?: Impression[] }): OriginRow[] {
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
  const shown = new Map<string, number>();
  for (const [, , at, origin] of o.impressions ?? []) if (at >= o.now - o.windowMs && at <= o.now) { shown.set(origin, (shown.get(origin) ?? 0) + 1); if (!units.has(origin)) units.set(origin, new Map()); }
  const rows: OriginRow[] = [];
  for (const [origin, byAlbum] of units) {
    const us = [...byAlbum.values()]; const n = us.length;
    const share = (f: (u: Unit) => boolean) => (n ? us.filter(f).length / n : 0);
    rows.push({ origin, albums: n, listenSeconds: n ? us.reduce((t, u) => t + u.seconds, 0) / n : 0, fullListens: share((u) => u.ended), earlySkips: share((u) => !u.ended && u.longest < EARLY_SKIP_S), wishlisted: share((u) => u.wishlisted), carted: share((u) => u.carted), bought: share((u) => u.bought), shown: shown.get(origin) ?? 0 });
  }
  return rows.sort((a, b) => (a.origin === "other" ? 1 : 0) - (b.origin === "other" ? 1 : 0) || (a.origin < b.origin ? -1 : a.origin > b.origin ? 1 : 0));
}
