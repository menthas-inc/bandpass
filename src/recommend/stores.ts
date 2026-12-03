// The feature's small `chrome.storage.local` stores (009): the tab and its filters, the negatives, the result
// (validated on read, AC-10), Like this's kept lists and the rate-limit events (counts and times only, AC-13).
// All under the never-sync registry; Forget removes every `recommend:` key and `ratelimit`. 027: the pass's
// cursor, driver and cross-tab record left with the pass.
import * as z from "zod/mini";
import { browser } from "wxt/browser";
import { GenerateSettingsSchema, LikeSeedSchema, Origin, StoryKey as Key, ReasonSchema } from "../messages";

const Id = z.number().check(z.int(), z.minimum(0));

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
const ReleaseEntry = z.object({ key: Key, score: z.number(), neighbours: Id, shared: Id, /** 010 */ bandId: z.optional(Id), reason: z.optional(ReasonSchema), /** The item's catalogue fields from the graph, so a card draws without a call (AC-6); absent when the item store had none. */ item: z.optional(z.object({ type: z.union([z.literal("a"), z.literal("t")]), id: Id, bandId: Id, artId: Id, title: z.string().check(z.maxLength(400)), artist: z.string().check(z.maxLength(400)), supporters: Id, /** 010: from a band's discography, no release call yet: buyability unknown. */ source: z.optional(z.literal("band")), /** 010: a future date gets no buyer list. */ releasedAt: z.optional(z.number()) })) });
export const ResultSchema = z.object({
  // 023: the For you list, the server's. `settings` names it: a v3 record a removed source built (Albums, Labels, Fans) fails here and reads as absent.
  // What a record from before 023 also held (the graph's counts, the model's score, New to me's own list), and the person cards an older one listed (027), is dropped on read.
  v: z.literal(3), generatedAt: z.number(), settings: GenerateSettingsSchema,
  /** 006: the list's own standing, for the rail's build line: "Last built 12 Nov", and whether the server answered. */
  note: z.optional(z.string().check(z.maxLength(80))),
  releases: z.array(ReleaseEntry).check(z.maxLength(200)),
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
/** One refusal or failure of a Bandcamp call, for the popup's line: a time, a kind and counts, never content (AC-13). `pass` names who asked; "recommend" is Like this's read since the pass left (027). */
export interface RateLimitEvent { at: number; kind: "429" | "network" | "changed"; runsInHour: number; intervalMs: number; pass: "recommend" | "following" | "collection" }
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
