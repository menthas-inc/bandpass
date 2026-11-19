// The feature's small `chrome.storage.local` stores (009): the pass cursor (with the engaged notes
// the wiring appends), the negatives, the result (validated on read, AC-10), the rate-limit events
// (counts and times only, AC-13) and the cross-tab pass record shared with 008's pass. All under
// the never-sync registry; Forget removes every `recommend:` key and `ratelimit`.
import * as z from "zod/mini";
import { browser } from "wxt/browser";
import { SCHEDULER } from "../scheduler/config";
import { GenerateSettingsSchema, LikeSeedSchema, ModelScoreSchema, Origin, StoryKey as Key, ReasonSchema, TrackBuyersSchema } from "../messages";
import type { PassCursor, RateLimitEvent } from "./pass";

const Id = z.number().check(z.int(), z.minimum(0));
const Slug = z.string().check(z.regex(/^[a-z0-9_.-]{1,64}$/i));

// ---- the pass cursor ----
const CursorSchema = z.object({ phase: z.union([z.literal("buyers"), z.literal("fans"), z.literal("followed"), z.literal("bands"), z.literal("refresh")]), engaged: z.array(Key).check(z.maxLength(500)), followedDone: z.array(Id).check(z.maxLength(20_000)), bandsDone: z.optional(z.array(Id).check(z.maxLength(2_000))), takenPerItem: z.record(z.string(), Id), startedAt: z.number(), lastTickAt: z.number(), /** 012 */ ownAt: z.optional(z.number()), ownToken: z.optional(z.nullable(z.string().check(z.maxLength(200)))) });
const CURSOR = (fanId: number) => `recommend:pass:${fanId}`;
export async function readCursor(fanId: number): Promise<PassCursor | null> {
  try { const p = CursorSchema.safeParse((await browser.storage.local.get(CURSOR(fanId)))[CURSOR(fanId)]); return p.success ? p.data : null; } catch { return null; }
}
export async function writeCursor(fanId: number, c: PassCursor): Promise<void> {
  await browser.storage.local.set({ [CURSOR(fanId)]: { ...c, engaged: c.engaged.slice(-500), followedDone: c.followedDone.slice(-20_000), ...(c.bandsDone ? { bandsDone: c.bandsDone.slice(-2_000) } : {}) } });
}
/** An item the person played past the seen mark, wishlisted or bought: its buyers join the graph at the next tick (AC-3). */
export async function noteEngaged(fanId: number, key: string, now = Date.now()): Promise<void> {
  if (!Key.safeParse(key).success) return;
  const c = (await readCursor(fanId)) ?? { phase: "buyers" as const, engaged: [], followedDone: [], takenPerItem: {}, startedAt: now, lastTickAt: now };
  if (c.engaged.includes(key)) return;
  await writeCursor(fanId, { ...c, engaged: [...c.engaged, key] });
}

// ---- the tab and the recs filters, per fan (2026-09-10 rework) ----
const UiSchema = z.object({ tab: z.union([z.literal("feed"), z.literal("recs"), /** 019 */ z.literal("like")]), unheard: z.boolean(), purchasable: z.boolean(), albumsOnly: z.boolean(), /** 2026-09-15: hide releases from bands the person buys from or follows; absent on a record written before. */ newToMe: z.optional(z.boolean()) });
export type RecsUi = z.infer<typeof UiSchema>;
export const DEFAULT_UI: RecsUi = { tab: "feed", unheard: false, purchasable: false, albumsOnly: false, newToMe: false };
const UI = (fanId: number) => `recommend:ui:${fanId}`;
export async function readUi(fanId: number): Promise<RecsUi> {
  try { const p = UiSchema.safeParse((await browser.storage.local.get(UI(fanId)))[UI(fanId)]); return p.success ? p.data : DEFAULT_UI; } catch { return DEFAULT_UI; }
}
export async function writeUi(fanId: number, ui: RecsUi): Promise<void> { await browser.storage.local.set({ [UI(fanId)]: ui }); }

// ---- negatives ----
// 006 slice D: the list syncs, and the server keeps 20,000 entries a fan. The cap here is the same (10,000 of each kind), so
// this device never drops an entry the server holds: a dropped entry would read as a removal and un-hide it everywhere.
export const NEGATIVES_CAP = 10_000;
const NegativesSchema = z.object({ writtenAt: z.number(), items: z.array(Key).check(z.maxLength(NEGATIVES_CAP)), fans: z.array(Id).check(z.maxLength(NEGATIVES_CAP)) });
const NEG = (fanId: number) => `recommend:negatives:${fanId}`;
export async function readNegatives(fanId: number): Promise<{ items: string[]; fans: number[] }> {
  try { const p = NegativesSchema.safeParse((await browser.storage.local.get(NEG(fanId)))[NEG(fanId)]); return p.success ? { items: p.data.items, fans: p.data.fans } : { items: [], fans: [] }; } catch { return { items: [], fans: [] }; }
}
/** As `readNegatives`, but a record that is there and cannot be read is `null`, not an empty list: the sync must not take it for a Clear. */
export async function readNegativesStrict(fanId: number): Promise<{ items: string[]; fans: number[] } | null> {
  try {
    const raw: unknown = (await browser.storage.local.get(NEG(fanId)))[NEG(fanId)];
    if (raw === undefined) return { items: [], fans: [] };
    const p = NegativesSchema.safeParse(raw);
    return p.success ? { items: p.data.items, fans: p.data.fans } : null;
  } catch { return null; }
}
type Negative = { item: string } | { fan: number };
async function patchNegatives(fanId: number, fn: (n: { items: string[]; fans: number[] }) => { items: string[]; fans: number[] }, now: number): Promise<void> {
  const next = fn(await readNegatives(fanId));
  await browser.storage.local.set({ [NEG(fanId)]: { writtenAt: now, items: next.items.slice(-NEGATIVES_CAP), fans: next.fans.slice(-NEGATIVES_CAP) } });
}
export const addNegative = (fanId: number, n: Negative, now = Date.now()) => patchNegatives(fanId, (cur) => ("item" in n ? { ...cur, items: cur.items.includes(n.item) ? cur.items : [...cur.items, n.item] } : { ...cur, fans: cur.fans.includes(n.fan) ? cur.fans : [...cur.fans, n.fan] }), now);
export const removeNegative = (fanId: number, n: Negative, now = Date.now()) => patchNegatives(fanId, (cur) => ("item" in n ? { ...cur, items: cur.items.filter((k) => k !== n.item) } : { ...cur, fans: cur.fans.filter((f) => f !== n.fan) }), now);
export async function clearNegatives(fanId: number): Promise<void> { await browser.storage.local.remove(NEG(fanId)); }
/** 006 slice D: the list as the sync merged it with the other devices' (src/sync/heard.ts). */
export async function writeNegatives(fanId: number, n: { items: string[]; fans: number[] }, now = Date.now()): Promise<void> {
  if (!n.items.length && !n.fans.length) { await clearNegatives(fanId); return; }
  await browser.storage.local.set({ [NEG(fanId)]: { writtenAt: now, items: n.items.slice(-NEGATIVES_CAP), fans: n.fans.slice(-NEGATIVES_CAP) } });
}

// ---- the result ----
const ReleaseEntry = z.object({ key: Key, score: z.number(), neighbours: Id, shared: Id, /** 010 */ bandId: z.optional(Id), reason: z.optional(ReasonSchema), /** 014: the album's tracks by fans who bought them on their own. */ trackBuyers: z.optional(TrackBuyersSchema), /** The item's catalogue fields from the graph, so a card draws without a call (AC-6); absent when the item store had none. */ item: z.optional(z.object({ type: z.union([z.literal("a"), z.literal("t")]), id: Id, bandId: Id, artId: Id, title: z.string().check(z.maxLength(400)), artist: z.string().check(z.maxLength(400)), supporters: Id, /** 010: from a band's discography, no release call yet: buyability unknown. */ source: z.optional(z.literal("band")), /** 010: a future date gets no buyer list. */ releasedAt: z.optional(z.number()) })) });
export const ResultSchema = z.object({
  // 012: v3, the learned model's score; an older record reads as absent and the tab builds on open.
  v: z.literal(3), generatedAt: z.number(), settings: GenerateSettingsSchema,
  /** 006: a Local list's own standing, for the rail's build line: "Last built 12 Nov", and whether the server answered. */
  note: z.optional(z.string().check(z.maxLength(80))),
  graph: z.object({ fans: Id, items: Id, /** Buyer lists the model walked over (009, second look). */ lists: z.optional(Id), extendedAt: z.number(), /** 010: cached discographies and distinct labels known. */ bands: z.optional(Id), labels: z.optional(Id) }),
  score: z.nullable(ModelScoreSchema),
  releases: z.array(ReleaseEntry).check(z.maxLength(200)),
  /** 014: New to me's own list (Albums); absent on a record from before it, and the chip then filters. */
  newToMe: z.optional(z.array(ReleaseEntry).check(z.maxLength(200))),
  fans: z.array(z.object({ fanId: Id, slug: z.optional(Slug), /** The fan's photo id from the graph (2026-09-10 night). */ imageId: z.optional(Id), score: z.number(), shared: Id, total: z.optional(Id), unowned: Id, /** 010: of the person's labels and bands, how many the fan buys from. */ labels: z.optional(Id), bands: z.optional(Id), /** The fan's page items with their catalogue fields, the person card's run. */ items: z.array(z.object({ key: Key, type: z.union([z.literal("a"), z.literal("t")]), id: Id, bandId: Id, artId: Id, title: z.string().check(z.maxLength(400)), artist: z.string().check(z.maxLength(400)) })).check(z.maxLength(20)) })).check(z.maxLength(100)),
});
export type ResultRecord = z.infer<typeof ResultSchema>;
const RESULT = (fanId: number) => `recommend:result:${fanId}`;
/** 019: Like this's list, the Recs entry's shape, its seed by ids and names; never the pasted address. */
export const LikeRecordSchema = z.object({ v: z.literal(1), builtAt: z.number(), seed: LikeSeedSchema, graph: z.object({ fans: Id, items: Id }), releases: z.array(ReleaseEntry).check(z.maxLength(200)),
  /** 020: where the list was built (absent: this browser, as 019), the server night it was read from, and the server's ranking version for the plays' origin. */
  source: z.optional(z.enum(["server", "browser"])), nightAt: z.optional(z.number()), version: z.optional(Origin) });
export type LikeRecord = z.infer<typeof LikeRecordSchema>;
const LIKE = (fanId: number) => `recommend:like:${fanId}`;
const readKey = async <T>(key: string, schema: z.ZodMiniType<T>): Promise<T | null> => {
  try { const p = schema.safeParse((await browser.storage.local.get(key))[key]); return p.success ? p.data : null; } catch { return null; }
};
const onKeyChanged = (key: string, cb: () => void): (() => void) => {
  const listener = (changes: Record<string, unknown>, area: string) => { if (area === "local" && key in changes) cb(); };
  browser.storage.onChanged.addListener(listener);
  return () => { try { browser.storage.onChanged.removeListener(listener); } catch { /* gone */ } };
};
export const readResult = (fanId: number): Promise<ResultRecord | null> => readKey(RESULT(fanId), ResultSchema);
export const onResultChanged = (fanId: number, cb: () => void): (() => void) => onKeyChanged(RESULT(fanId), cb);
/** 2026-11-17: one list per seed, newest first, so each tab keeps its own; a single record from before reads as one list. */
export const LIKE_LISTS = 10;
/** A list's seed: its key, or an artist's or label's band id (their key is null). */
export const seedId = (s: LikeRecord["seed"]): string => s.key ?? `${s.kind}:${s.bandId}`;
export const LikeListsSchema = z.array(LikeRecordSchema).check(z.maxLength(LIKE_LISTS));
export async function readLikes(fanId: number): Promise<LikeRecord[]> {
  return (await readKey(LIKE(fanId), LikeListsSchema)) ?? ((r) => (r ? [r] : []))(await readKey(LIKE(fanId), LikeRecordSchema));
}
export const onLikeChanged = (fanId: number, cb: () => void): (() => void) => onKeyChanged(LIKE(fanId), cb);
/** Reset on the Like tab (019 AC-3): only that seed's list. */
export async function clearLike(fanId: number, id: string): Promise<void> {
  const rest = (await readLikes(fanId)).filter((r) => seedId(r.seed) !== id);
  if (rest.length) await browser.storage.local.set({ [LIKE(fanId)]: rest }); else await browser.storage.local.remove(LIKE(fanId));
}

// ---- rate-limit events ----
const EventSchema = z.object({ at: z.number(), kind: z.union([z.literal("429"), z.literal("network"), z.literal("changed")]), runsInHour: Id, intervalMs: Id, pass: z.union([z.literal("recommend"), z.literal("following"), /* 013 */ z.literal("collection")]) });
const RateSchema = z.object({ events: z.array(EventSchema).check(z.maxLength(20)), dismissedAt: z.optional(z.number()) });
const RATE = "ratelimit";
export async function recordRateLimit(ev: RateLimitEvent): Promise<void> {
  const cur = await readRaw();
  await browser.storage.local.set({ [RATE]: { events: [ev, ...cur.events].slice(0, 20), ...(cur.dismissedAt !== undefined ? { dismissedAt: cur.dismissedAt } : {}) } });
}
async function readRaw(): Promise<z.infer<typeof RateSchema>> {
  try { const p = RateSchema.safeParse((await browser.storage.local.get(RATE))[RATE]); return p.success ? p.data : { events: [] }; } catch { return { events: [] }; }
}
/** The events newest first, and the newest one not yet dismissed (the popup's line, AC-13). */
export async function readRateLimits(): Promise<{ events: RateLimitEvent[]; undismissed: RateLimitEvent | null }> {
  const r = await readRaw();
  const newest = r.events[0] ?? null;
  return { events: r.events, undismissed: newest && (r.dismissedAt === undefined || newest.at > r.dismissedAt) ? newest : null };
}
export async function dismissRateLimit(at: number): Promise<void> {
  const r = await readRaw();
  await browser.storage.local.set({ [RATE]: { events: r.events, dismissedAt: at } });
}

// ---- the driver's state (2026-09-10 evening): running, or waiting and why, so a resting pass is never invisible ----
const DriverSchema = z.object({ state: z.union([z.literal("running"), z.literal("waiting")]), reason: z.optional(z.string().check(z.maxLength(20))), until: z.optional(z.number()), at: z.number() });
export type DriverState = z.infer<typeof DriverSchema>;
const DRIVER = "recommend:driver";
export async function writeDriverState(d: DriverState | null): Promise<void> {
  try { if (d) await browser.storage.local.set({ [DRIVER]: d }); else await browser.storage.local.remove(DRIVER); } catch { /* gone */ }
}
export async function readDriverState(now = Date.now()): Promise<DriverState | null> {
  try { const p = DriverSchema.safeParse((await browser.storage.local.get(DRIVER))[DRIVER]); if (!p.success) return null; if (p.data.state === "running" && now - p.data.at > 2 * DEAD_MS) return null; return p.data; } catch { return null; }
}
/** One line for the pass at rest: why it waits and when it looks again. */
export function describeWaiting(d: DriverState | null): string | null {
  if (!d || d.state !== "waiting") return null;
  const at = d.until !== undefined ? new Date(d.until) : null;
  const when = at ? ` · resumes at ${String(at.getHours()).padStart(2, "0")}:${String(at.getMinutes()).padStart(2, "0")}` : "";
  switch (d.reason) {
    case "budget": return `collecting paused, the hour's budget is spent${when}`;
    case "rate-limited": return `collecting paused, Bandcamp asked us to slow down${when}`;
    case "network": return `collecting paused, the connection was lost${when}`;
    case "other-tab": return "collecting in another tab";
    case "off": return `waiting for your collection to load${when}`;
    case "done": return `everything is fresh${when}`;
    case "changed": return "collecting stopped: Bandcamp changed";
    default: return `collecting paused${when}`;
  }
}

// ---- the cross-tab pass record ----
const ProgressSchema = z.object({ phase: z.string().check(z.maxLength(20)), calls: Id, fans: Id, buyers: z.optional(z.object({ done: Id, of: Id })) });
const PassSchema = z.object({ holder: z.string(), heartbeatAt: z.number(), startedAt: z.number(), fanId: Id, kind: z.union([z.literal("recommend"), z.literal("following")]), /** The pass's own progress, for the popup's line (counts only). */ progress: z.optional(ProgressSchema) });
const PASS = "pass";
const DEAD_MS = 45_000;
export async function claimPass(p: { holder: string; fanId: number; kind: "recommend" | "following" }, now = Date.now()): Promise<"ok" | "other-tab"> {
  try {
    const cur = PassSchema.safeParse((await browser.storage.local.get(PASS))[PASS]);
    if (cur.success && cur.data.holder !== p.holder && now - cur.data.heartbeatAt < DEAD_MS) {
      // A person-pressed pass (008's Look up) pre-empts this one; a background pass never pre-empts.
      if (!(p.kind === "following" && cur.data.kind === "recommend")) return "other-tab";
    }
    await browser.storage.local.set({ [PASS]: { holder: p.holder, heartbeatAt: now, startedAt: cur.success && cur.data.holder === p.holder ? cur.data.startedAt : now, fanId: p.fanId, kind: p.kind } });
    // Compare-and-set over storage, as the scheduler's lease: re-read to see who actually won.
    const won = PassSchema.safeParse((await browser.storage.local.get(PASS))[PASS]);
    return won.success && won.data.holder === p.holder ? "ok" : "other-tab";
  } catch { return "other-tab"; }
}
/** True while this holder still owns the record; false when another tab took it over (host-page review 2026-09-10 night: the walk stops rather than run beside it). */
export async function heartbeatPass(holder: string, now = Date.now(), progress?: { phase: string; calls: number; fans: number; buyers?: { done: number; of: number } }): Promise<boolean> {
  try { const cur = PassSchema.safeParse((await browser.storage.local.get(PASS))[PASS]); if (!cur.success || cur.data.holder !== holder) return false; await browser.storage.local.set({ [PASS]: { ...cur.data, heartbeatAt: now, ...(progress ? { progress } : {}) } }); return true; } catch { return true; }
}
/** The running pass's progress, if a pass is alive (the popup's line). */
export async function readPassProgress(now = Date.now()): Promise<{ phase: string; calls: number; fans: number; buyers?: { done: number; of: number } } | null> {
  try { const cur = PassSchema.safeParse((await browser.storage.local.get(PASS))[PASS]); return cur.success && cur.data.progress && now - cur.data.heartbeatAt < DEAD_MS ? cur.data.progress : null; } catch { return null; }
}
export async function releasePass(holder: string): Promise<void> {
  try { const cur = PassSchema.safeParse((await browser.storage.local.get(PASS))[PASS]); if (cur.success && cur.data.holder === holder) await browser.storage.local.remove(PASS); } catch { /* gone */ }
}

/** One line for what the pass is doing, for the rail and the popup (counts only). */
export function describeProgress(p: { phase: string; calls: number; fans: number; buyers?: { done: number; of: number }; bands?: { done: number; capped: boolean } } | null): string | null {
  if (!p) return null;
  const n = (x: number) => x.toLocaleString();
  switch (p.phase) {
    case "bands": return p.bands?.capped ? "asking discographies · daily limit reached" : `asking discographies · ${n(p.bands?.done ?? 0)} of ${n(SCHEDULER.bandDailyCap)}`;
    case "buyers": return p.buyers ? `collecting buyer lists · ${n(p.buyers.done)} of ${n(p.buyers.of)}` : "collecting buyer lists";
    case "fans": return `collecting fan pages · ${n(p.fans)} so far`;
    case "followed": return `collecting followed fans · ${n(p.fans)} pages`;
    case "refresh": return `refreshing fan pages · ${n(p.fans)}`;
    default: return `collecting · ${n(p.calls)} calls`;
  }
}

/** The model pipeline's last stage marker (2026-09-14): written before each step so a crash of the extension process leaves the stage it reached in storage; the popup shows it. */
const DIAG = "diag:model";
export interface Diag { stage: string; note?: string; at: number }
export async function writeDiag(stage: string, note?: string, now = Date.now()): Promise<void> {
  try { await browser.storage.local.set({ [DIAG]: { stage, ...(note ? { note } : {}), at: now } }); } catch { /* gone */ }
}
export async function readDiag(): Promise<Diag | null> {
  try { const v = (await browser.storage.local.get(DIAG))[DIAG] as Diag | undefined; return v && typeof v.stage === "string" && typeof v.at === "number" ? v : null; } catch { return null; }
}
