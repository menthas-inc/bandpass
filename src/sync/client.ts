// 006 slice B: the one place that knows the Bandpass server. Development build only, and only when the build was given a
// server (WXT_BANDPASS_SERVER); the store build never contacts it (AC-13). The worker is the only caller.
// Nothing that authenticates to Bandcamp is ever sent (BP-3): requests carry no cookie, and a body is built from a named
// list of fields by the builder below, which refuses anything else (AC-14).
import * as z from "zod/mini";
import { browser } from "wxt/browser";
import { syncOrigin } from "./origin";

/** The token, read by the worker alone. Never shown again once pasted, never logged. */
export const SYNC_TOKEN = "sync:token";
/** The cursor and the standing of the sync: what the options page reads. Present exactly while a token is. */
export const SYNC_STATE = "sync:state";
/** Slice D: the Not for me list as it stood at the last sync; the difference from it is what this device changed. */
export const SYNC_NEGATIVES = "sync:negatives";

export type SyncError = "refused" | "other-account" | "unreachable";
const Count = z.number().check(z.int(), z.minimum(0));
export const SyncStateSchema = z.object({
  /** The fan the token belongs to, as the server said. */
  fanId: z.number().check(z.int(), z.positive()),
  /** The server's sequence this device has read through. */
  heardSeq: Count,
  /** When the last push that succeeded started, on this device's clock: marks made since are what the next push sends. */
  pushedAt: Count, syncedAt: Count,
  error: z.optional(z.union([z.literal("refused"), z.literal("other-account"), z.literal("unreachable")])),
  /** Slice D: the version of the Not for me list this device holds, and the newest play it has sent. */
  negSeq: z.optional(Count), listenAt: z.optional(Count),
  /** 2026-11-20: the play row's version this device has sent its whole log at (below LISTEN_V, the next sync sends all of it once), and the newest wishlist or cart add sent. */
  listenV: z.optional(Count), actionAt: z.optional(Count),
  /** The browser session a refusal happened in: quiet until the next one (AC-10). */
  refusedIn: z.optional(z.string().check(z.maxLength(80))),
});
export type SyncState = z.infer<typeof SyncStateSchema>;

/** The server this build syncs with, or null: unset, not https, or not the development build. */
export function serverOrigin(): string | null {
  if (!import.meta.env.DEV) return null;
  return syncOrigin((import.meta.env as Record<string, unknown>).WXT_BANDPASS_SERVER);
}

export const MARK_KEY = /^[at]\d{1,16}$/;
export const MAX_MARKS = 5_000;
export type Mark = [key: string, firstHeardMs: number];
const whole = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n);

/** The heard request's body: `since` and `add`, item keys and times, and nothing else. Throws on anything that is not that. */
export function heardBody(since: number, add: Mark[]): string {
  if (!whole(since) || since < 0) throw new Error("since");
  if (add.length > MAX_MARKS) throw new Error("too many marks");
  for (const m of add) if (m.length !== 2 || !MARK_KEY.test(m[0]) || !whole(m[1]) || m[1] <= 0) throw new Error("mark");
  return JSON.stringify({ since, add: add.map(([k, at]) => [k, at]) });
}

export type Hidden = [kind: "item" | "fan", id: string];
const FAN_ID = /^\d{1,16}$/;
const hiddenOk = (e: Hidden) => e.length === 2 && ((e[0] === "item" && MARK_KEY.test(e[1])) || (e[0] === "fan" && FAN_ID.test(e[1])));
/** The Not for me request's body: what this device added and removed since the set it last saw, by id. */
export function negativesBody(since: number | undefined, add: Hidden[], remove: Hidden[]): string {
  if (since !== undefined && (!whole(since) || since < 0)) throw new Error("since");
  if (add.length + remove.length > MAX_MARKS || ![...add, ...remove].every(hiddenOk)) throw new Error("entry");
  return JSON.stringify({ ...(since === undefined ? {} : { since }), add: add.map(([k, id]) => [k, id]), remove: remove.map(([k, id]) => [k, id]) });
}

/** The list a play came from, as a short code ("feed", "albums@014"); anything else is not sent (AC-31). */
export const ORIGIN = /^[a-z]{1,16}(@[0-9]{1,4}(\.[0-9]{1,3})?)?$/;
/** The play row's version: 2 (2026-11-20) added the device, the album and the track's length. */
export const LISTEN_V = 2;
export type Play = [key: string, atMs: number, seconds: number, outcome: "ended" | "skipped", origin: string | null, device: "web", album: string | null, duration: number | null];
const ALBUM_KEY = /^a\d{1,16}$/;
const secondsOk = (n: unknown) => whole(n) && n >= 0 && n <= 86_400;
/** The listens request's body: rows of item key, time, seconds, ending, list, device, album and length. Sent, never fetched (AC-30). */
export function listensBody(rows: Play[]): string {
  if (rows.length > MAX_MARKS) throw new Error("too many plays");
  for (const r of rows) if (r.length !== 8 || !MARK_KEY.test(r[0]) || !whole(r[1]) || r[1] <= 0 || !secondsOk(r[2]) || (r[3] !== "ended" && r[3] !== "skipped") || !(r[4] === null || ORIGIN.test(r[4]))
    || r[5] !== "web" || !(r[6] === null || ALBUM_KEY.test(r[6])) || !(r[7] === null || secondsOk(r[7]))) throw new Error("play");
  return JSON.stringify({ rows: rows.map((r) => [...r]) });
}
export type ActionRow = [key: string, kind: "wishlist" | "cart", atMs: number, device: "web"];
/** The actions request's body: wishlist and cart adds by item key, time and device. Sent, never fetched. */
export function actionsBody(rows: ActionRow[]): string {
  if (rows.length > MAX_MARKS) throw new Error("too many actions");
  for (const r of rows) if (r.length !== 4 || !MARK_KEY.test(r[0]) || (r[1] !== "wishlist" && r[1] !== "cart") || !whole(r[2]) || r[2] <= 0 || r[3] !== "web") throw new Error("action");
  return JSON.stringify({ rows: rows.map((r) => [...r]) });
}

/** 020: a Like this seed on the wire: an album or a track by its id. */
export type SeedId = [type: "a" | "t", id: number];
export const MAX_LIKE_SEEDS = 20;
export const MAX_LIKE_BUYERS = 200;
const fanOk = (n: unknown) => whole(n) && n > 0;
/** The Like this request's body: the seed's ids and, for a thin seed, fan ids from its public buyer list; nothing else (020 AC-10). */
/** 027 slice C: which engine answers Like this: today's walk, or the albums nearest the seed in the candidate model. */
export type LikeEngine = "walk" | "near";
export function likeBody(seeds: SeedId[], buyers?: number[], engine: LikeEngine = "walk"): string {
  if (engine !== "walk" && engine !== "near") throw new Error("engine");
  if (engine === "near" && buyers !== undefined) throw new Error("buyers");
  if (seeds.length < 1 || seeds.length > MAX_LIKE_SEEDS || !seeds.every((s) => s.length === 2 && (s[0] === "a" || s[0] === "t") && fanOk(s[1]))) throw new Error("seeds");
  if (buyers !== undefined && (buyers.length < 1 || buyers.length > MAX_LIKE_BUYERS || !buyers.every(fanOk))) throw new Error("buyers");
  return JSON.stringify({ seeds: seeds.map(([type, id]) => [type, id]), ...(buyers ? { buyers: buyers.map((b) => b) } : {}), ...(engine === "near" ? { engine } : {}) });
}
/** 026: how many keys one taste ask may carry (server/taste.mjs). */
export const MAX_TASTE_KEYS = 2_000;
/** The taste request's body: the keys of the items on a list the person asked Bandpass to sort, and nothing else (026 AC-10; BP-3 as amended). No fan id, no title, no page. */
export function tasteBody(keys: string[]): string {
  if (keys.length < 1 || keys.length > MAX_TASTE_KEYS || !keys.every((k) => typeof k === "string" && MARK_KEY.test(k))) throw new Error("keys");
  return JSON.stringify({ keys: keys.map((k) => k) });
}

/** 020: whether this build syncs as this fan, for a page to read without touching the token: the state is there exactly while a token is.
    `refused`: the token no longer works, so nothing is asked of the server (or of Bandcamp on its behalf) until one is pasted again. */
export async function connectedAs(fanId: number): Promise<boolean | "refused"> {
  if (!serverOrigin()) return false;
  try { const st = SyncStateSchema.safeParse((await browser.storage.local.get(SYNC_STATE))[SYNC_STATE]); return st.success && st.data.fanId === fanId ? (st.data.error === "refused" ? "refused" : true) : false; } catch { return false; }
}
/** 027 AC-4: `connectedAs`, followed: `cb` with the standing as stored, then again whenever the sync's state changes it. A storage read, never a call. */
export function watchConnected(fanId: number, cb: (c: boolean | "refused") => void): () => void {
  let last: boolean | "refused" | undefined; let stopped = false;
  const read = () => { void connectedAs(fanId).then((c) => { if (stopped || c === last) return; last = c; cb(c); }); };
  const listener = (changes: Record<string, unknown>, area: string) => { if (area === "local" && SYNC_STATE in changes) read(); };
  try { browser.storage.onChanged.addListener(listener); } catch { /* no storage events here: the first read stands */ }
  read();
  return () => { stopped = true; try { browser.storage.onChanged.removeListener(listener); } catch { /* gone */ } };
}

const NegSchema = z.object({ seq: Count, set: z.optional(z.array(z.tuple([z.union([z.literal("item"), z.literal("fan")]), z.string().check(z.maxLength(17))])).check(z.maxLength(20_000))) });
const StoredSchema = z.object({ stored: Count });
const MeSchema = z.object({ fanId: z.number().check(z.int(), z.positive()) });
const HeardSchema = z.object({ seq: Count, add: z.array(z.tuple([z.string().check(z.regex(MARK_KEY)), z.number().check(z.int(), z.positive())])).check(z.maxLength(MAX_MARKS)), more: z.boolean() });
export type Answer<T> = { ok: true; data: T } | { ok: false; why: "refused" | "unreachable" };

export class SyncClient {
  constructor(private server: string, private token: string, private fetchFn: typeof fetch = globalThis.fetch.bind(globalThis)) {}
  /** An answer of another shape is a failure like an unreachable server: nothing of it is used (SEC-1). */
  private async call<T>(path: string, schema: { safeParse(v: unknown): { success: true; data: T } | { success: false } }, body?: string): Promise<Answer<T>> {
    try {
      const r = await this.fetchFn(this.server + path, { method: body === undefined ? "GET" : "POST", credentials: "omit", cache: "no-store", redirect: "error",
        headers: { Authorization: `Bearer ${this.token}`, ...(body === undefined ? {} : { "Content-Type": "application/json" }) }, ...(body === undefined ? {} : { body }) });
      if (r.status === 401) return { ok: false, why: "refused" };
      if (!r.ok) return { ok: false, why: "unreachable" };
      const p = schema.safeParse(await r.json());
      return p.success ? { ok: true, data: p.data } : { ok: false, why: "unreachable" };
    } catch { return { ok: false, why: "unreachable" }; }
  }
  me(): Promise<Answer<{ fanId: number }>> { return this.call("/me", MeSchema); }
  heard(since: number, add: Mark[]): Promise<Answer<{ seq: number; add: Mark[]; more: boolean }>> { return this.call("/sync/heard", HeardSchema, heardBody(since, add)); }
  negatives(since: number | undefined, add: Hidden[], remove: Hidden[]): Promise<Answer<{ seq: number; set?: Hidden[] }>> { return this.call("/sync/negatives", NegSchema, negativesBody(since, add, remove)); }
  listens(rows: Play[]): Promise<Answer<{ stored: number }>> { return this.call("/sync/listens", StoredSchema, listensBody(rows)); }
  actions(rows: ActionRow[]): Promise<Answer<{ stored: number }>> { return this.call("/sync/actions", StoredSchema, actionsBody(rows)); }
}

/** The options page's one line (AC-19). `waiting`: marks made on this device since the last push. */
export function statusLine(state: SyncState | null, waiting: number, now: number): string {
  if (!state) return "Not connected";
  if (state.error === "refused") return "Not connected. That token no longer works.";
  if (state.error === "other-account") return "This token belongs to another Bandcamp account.";
  if (state.error === "unreachable") return `${waiting > 0 ? `${waiting} change${waiting === 1 ? "" : "s"} waiting. ` : ""}Cannot reach the server.`;
  if (!state.syncedAt) return "First sync running";
  const s = Math.max(0, Math.round((now - state.syncedAt) / 1000));
  return s < 60 ? "Synced just now" : s < 3_600 ? `Synced ${Math.round(s / 60)} min ago` : `Synced ${Math.round(s / 3_600)} h ago`;
}
