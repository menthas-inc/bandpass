// 006 slice C (AC-22 to AC-24): what the server's nightly built for this fan, the recommendation list and the scene
// scores, read with the sync's token and kept on the device. The kept copy is what a worker restart and a server that is
// away fall back on (BP-8, BP-7); it lives in IndexedDB, not chrome.storage, because the scene scores are megabytes and a
// storage write is handed to every listener in every tab. The worker reads a copy only when a page asks for it.
import * as z from "zod/mini";
import { browser } from "wxt/browser";
import { MARK_KEY, MAX_TASTE_KEYS, SYNC_STATE, SYNC_TOKEN, SyncStateSchema, likeBody, tasteBody, type LikeEngine, type SeedId } from "./client";
import { LikeSeedWordsSchema } from "../messages";

/** 020: why the server gave no list, as codes; the page owns the sentences, and the server's own words are never shown. */
/** 027 slice C: `near-none`, Nearby albums has no index this night (or the server does not know the word). */
export type LikeWhy = "server-away" | "not-connected" | "too-many" | "no-data" | "busy" | "near-none";
const Whole = z.number().check(z.int(), z.minimum(0)); const Pos = z.number().check(z.int(), z.positive());
const Text = z.string().check(z.maxLength(300));
/** One release of the server's answer. `k` and `score` are absent on a set walk. */
const LikeItemSchema = z.object({ type: z.union([z.literal("a"), z.literal("t")]), id: Pos, title: Text.check(z.minLength(1)), artist: z.optional(Text), band: z.optional(Pos), label: z.optional(Pos), art: z.optional(Pos), released: z.optional(z.number().check(z.int())), /** The lead track: an album's featured one, a single itself (the phone starts a row on it). */ track: z.optional(Pos), fans: Whole, /** Absent, with `k`, on a set walk. */ score: z.optional(z.number()), k: z.optional(Pos) });
/** The server's answer, checked before any of it is used (020 AC-13). Its items are checked one by one (below), 500 at most. */
const LikeAnswerSchema = z.object({
  built_at: Whole.check(z.maximum(4_102_444_800)), version: z.string().check(z.regex(/^like@[0-9.]{1,12}$/)), known: Whole, looked: Whole, thin: z.boolean(),
  items: z.array(z.unknown()).check(z.maxLength(500)),
  /** 027 A1: one seed's own words from the index; absent for a set. A word past 300 characters refuses the answer whole. */
  seed: z.optional(LikeSeedWordsSchema),
  /** 027 slice C: the engine that answered; absent from the walk. */
  engine: z.optional(z.enum(["walk", "near"])),
});
export type LikeAnswer = Omit<z.infer<typeof LikeAnswerSchema>, "items"> & { items: Array<z.infer<typeof LikeItemSchema>> };
export type Liked = { ok: true; data: LikeAnswer } | { ok: false; why: LikeWhy };
const LIKE_STATUS: Record<number, LikeWhy> = { 401: "not-connected", 404: "no-data", 409: "busy", 429: "too-many" };

/** 026: why the server gave no scores, as codes; the page owns the sentences. `none`: no vectors taken yet, or none for this fan. */
export type TasteWhy = "not-connected" | "none" | "away" | "too-many";
export type Tasted = { ok: true; builtAt: number; scores: Array<[string, number]> } | { ok: false; why: TasteWhy };
/** The server's scores, checked whole before any is used (026 AC-10): the night they are from, and a whole number 0 to 1000 a key. Numbers only: nothing of this is ever drawn as text. */
const TasteAnswerSchema = z.object({ built_at: Whole.check(z.maximum(4_102_444_800)), scores: z.array(z.tuple([z.string().check(z.regex(MARK_KEY)), Whole.check(z.maximum(1_000))])).check(z.maxLength(MAX_TASTE_KEYS)) });
const TASTE_STATUS: Record<number, TasteWhy> = { 401: "not-connected", 404: "none", 429: "too-many" };
/** 033: where each asked key sits in the fan's own scenes (031's POST /scenes/album), checked whole: every key one asked, a cut a whole node id. */
// The atlas's built_at is in milliseconds (ml/jobs/scenes2.py), and its node ids start at 0.
const SceneAnswerSchema = z.object({ built_at: Whole.check(z.maximum(4_102_444_800_000)), keys: z.array(z.object({ key: z.string().check(z.regex(MARK_KEY)), status: z.enum(["placed", "unplaced", "unknown"]), leaf: z.optional(Whole), cut: z.optional(Pos) })).check(z.maxLength(MAX_TASTE_KEYS)) });
/** 033: one of the fan's own scenes, by its node id and name; the name is drawn as text, never markup. */
export interface SceneName { id: number; name: string }
const MAX_MINE = 50;
/** GET /scenes, version 2: a node of another shape (a name past 120 characters) is left out; a file of another shape, or of more than 50 nodes, is none. */
const MineSchema = z.object({ v: z.literal(2), built_at: Whole, nodes: z.array(z.unknown()).check(z.maxLength(MAX_MINE)) });
const MineNodeSchema = z.object({ id: Pos, name: z.string().check(z.minLength(1), z.maxLength(120)) });

export type ListKind = "recs" | /** 033: the fan's own scenes. */ "scenes";
export type Listed = { ok: true; data: unknown; /** The server did not answer: this is the copy kept from before. */ fromCache: boolean } | { ok: false; why: "none" | "unreachable" | /** 023: the token stands refused; nothing was asked. */ "refused" };
/** A line for the person in place of a list, as it is to be shown. */
export class LocalNote extends Error {}
/** 023: For you has no list in a build with no server, or while the sync is not connected as this fan. */
export const NOT_CONNECTED = "This browser is not connected. Check Sync on the options page.";

const STORE = "lists";
const MAX_CHARS = 32 * 1024 * 1024;
interface Kept { etag: string; text: string }
const req = <T>(r: IDBRequest<T>): Promise<T> => new Promise((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
function open(): Promise<IDBDatabase> {
  const r = indexedDB.open("bandpass-server", 1);
  r.onupgradeneeded = () => { r.result.createObjectStore(STORE); };
  return req(r);
}
const parse = (text: string): unknown => { try { return JSON.parse(text) as unknown; } catch { return undefined; } };

export class ServerLists {
  constructor(private d: { server: string; fetch?: typeof fetch; /** 020: how long Like this waits for its answer; five seconds. */ likeMs?: number }) {}
  /**
   * 020: music like a seed, asked of the server. A POST with every id in the body; never asked with no token or while the
   * token stands refused (the sync writes that standing, this only reads it). Nothing is kept: the worker cuts the answer to a list.
   */
  async like(seeds: SeedId[], buyers?: number[], engine: LikeEngine = "walk"): Promise<Liked> {
    const got = await browser.storage.local.get([SYNC_TOKEN, SYNC_STATE]);
    const token: unknown = got[SYNC_TOKEN]; const st = SyncStateSchema.safeParse(got[SYNC_STATE]);
    if (typeof token !== "string" || !st.success || st.data.error === "refused") return { ok: false, why: "not-connected" };
    try {
      const r = await (this.d.fetch ?? globalThis.fetch.bind(globalThis))(`${this.d.server}/like`, { method: "POST", credentials: "omit", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(this.d.likeMs ?? 5_000),
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: likeBody(seeds, buyers, engine) });
      if (r.status === 404 && engine === "near") return { ok: false, why: "near-none" };
      if (r.status !== 200) return { ok: false, why: LIKE_STATUS[r.status] ?? "server-away" };
      const p = LikeAnswerSchema.safeParse(await r.json());
      // An item of another shape is left out and the rest stands (the person, 2026-11-19): one bad row must not cost the list.
      // An answer of another shape, or a list with no sound item at all, is no answer. What is said holds counts, never an id or a word (BP-6).
      const items = p.success ? p.data.items.flatMap((i) => { const one = LikeItemSchema.safeParse(i); return one.success ? [one.data] : []; }) : [];
      const sound = p.success && (items.length > 0 || p.data.items.length === 0);
      // An answer is the engine asked for: a walk's that says near is no answer; a Nearby ask answered as a walk is a server that does not know the word yet.
      if (sound && (p.data.engine === "near") !== (engine === "near")) return engine === "near" && p.data.engine === undefined ? { ok: false, why: "near-none" } : { ok: false, why: "server-away" };
      if (import.meta.env.DEV && (!sound || items.length < p.data.items.length)) console.debug(`[bandpass] like: ${p.success ? `${p.data.items.length - items.length} of ${p.data.items.length} items left out` : `the server's answer was refused, ${p.error.issues.length} issues`}`);
      return sound ? { ok: true, data: { ...p.data, items } } : { ok: false, why: "server-away" };
    } catch { return { ok: false, why: "server-away" }; }
  }
  /**
   * 026: the connected fan's score for each key, asked of the server. A POST with the keys in the body and the sync's token; never
   * asked with no token or while the token stands refused. An answer of another shape, or one that scores a key that was not asked,
   * is no answer. Nothing is kept here: the worker's relay holds the scores in memory for their night.
   */
  async taste(keys: string[]): Promise<Tasted> {
    const got = await browser.storage.local.get([SYNC_TOKEN, SYNC_STATE]);
    const token: unknown = got[SYNC_TOKEN]; const st = SyncStateSchema.safeParse(got[SYNC_STATE]);
    if (typeof token !== "string" || !st.success || st.data.error === "refused") return { ok: false, why: "not-connected" };
    try {
      const r = await (this.d.fetch ?? globalThis.fetch.bind(globalThis))(`${this.d.server}/taste`, { method: "POST", credentials: "omit", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(this.d.likeMs ?? 5_000),
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: tasteBody(keys) });
      if (r.status !== 200) return { ok: false, why: TASTE_STATUS[r.status] ?? "away" };
      const p = TasteAnswerSchema.safeParse(await r.json());
      const asked = new Set(keys);
      if (!p.success || !p.data.scores.every(([k]) => asked.has(k))) { if (import.meta.env.DEV) console.debug(`[bandpass] taste: the server's answer was refused${p.success ? "" : `, ${p.error.issues.length} issues`}`); return { ok: false, why: "away" }; }
      return { ok: true, builtAt: p.data.built_at, scores: p.data.scores };
    } catch { return { ok: false, why: "away" }; }
  }
  /**
   * 033: where each key sits in the connected fan's own scenes: every key answered, by its cut node id, or 0 when it falls under none (not
   * placed, not known, or placed outside the fan's scenes). The keys go sorted, with nothing else of the list. As `taste` otherwise.
   */
  async scenes(keys: string[]): Promise<Tasted> {
    const got = await browser.storage.local.get([SYNC_TOKEN, SYNC_STATE]);
    const token: unknown = got[SYNC_TOKEN]; const st = SyncStateSchema.safeParse(got[SYNC_STATE]);
    if (typeof token !== "string" || !st.success || st.data.error === "refused") return { ok: false, why: "not-connected" };
    try {
      const r = await (this.d.fetch ?? globalThis.fetch.bind(globalThis))(`${this.d.server}/scenes/album`, { method: "POST", credentials: "omit", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(this.d.likeMs ?? 5_000),
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: tasteBody([...keys].sort()) });
      if (r.status !== 200) return { ok: false, why: TASTE_STATUS[r.status] ?? "away" };
      const p = SceneAnswerSchema.safeParse(await r.json());
      const asked = new Set(keys);
      if (!p.success || !p.data.keys.every((k) => asked.has(k.key))) { if (import.meta.env.DEV) console.debug(`[bandpass] scenes: the server's answer was refused${p.success ? "" : `, ${p.error.issues.length} issues`}`); return { ok: false, why: "away" }; }
      return { ok: true, builtAt: p.data.built_at, scores: p.data.keys.map((k) => [k.key, k.cut ?? 0]) };
    } catch { return { ok: false, why: "away" }; }
  }
  private async kept(key: string): Promise<Kept | undefined> {
    try { const db = await open(); try { return await req(db.transaction(STORE).objectStore(STORE).get(key) as IDBRequest<Kept | undefined>); } finally { db.close(); } } catch { return undefined; }
  }
  private async keep(key: string, v: Kept): Promise<void> {
    try { const db = await open(); try { await req(db.transaction(STORE, "readwrite").objectStore(STORE).put(v, key)); } finally { db.close(); } } catch { /* the next read asks the server again */ }
  }
  /** The fan the sync is connected as, or null. */
  async fan(): Promise<number | null> {
    const got = await browser.storage.local.get([SYNC_TOKEN, SYNC_STATE]);
    const st = SyncStateSchema.safeParse(got[SYNC_STATE]);
    return typeof got[SYNC_TOKEN] === "string" && st.success ? st.data.fanId : null;
  }

  /** The connected fan's own file. The answer is data, checked by whoever uses it (LocalRecsSchema), never run. */
  async get(kind: ListKind): Promise<Listed> {
    const got = await browser.storage.local.get([SYNC_TOKEN, SYNC_STATE]);
    const token: unknown = got[SYNC_TOKEN]; const st = SyncStateSchema.safeParse(got[SYNC_STATE]);
    if (typeof token !== "string" || !st.success) return { ok: false, why: "unreachable" };
    // 023: a token the server refused is not sent again (as `like` above); the sync alone clears that standing.
    if (st.data.error === "refused") return { ok: false, why: "refused" };
    const key = `${kind}:${st.data.fanId}`;
    const kept = await this.kept(key);
    const fromKept = (fromCache: boolean): Listed => { const data = kept ? parse(kept.text) : undefined; return data === undefined ? { ok: false, why: "unreachable" } : { ok: true, data, fromCache }; };
    try {
      const r = await (this.d.fetch ?? globalThis.fetch.bind(globalThis))(`${this.d.server}/${kind}`, { credentials: "omit", cache: "no-store", redirect: "error",
        headers: { Authorization: `Bearer ${token}`, ...(kept?.etag ? { "If-None-Match": kept.etag } : {}) } });
      if (r.status === 304) return fromKept(false);
      if (r.status === 404) return { ok: false, why: "none" };
      if (r.status !== 200) return fromKept(true);
      if (Number(r.headers.get("content-length") ?? 0) > MAX_CHARS) return { ok: false, why: "unreachable" };   // not read at all
      const text = await r.text();
      const data = text.length <= MAX_CHARS ? parse(text) : undefined;
      if (data === undefined) return { ok: false, why: "unreachable" };
      await this.keep(key, { etag: r.headers.get("etag") ?? "", text });
      return { ok: true, data, fromCache: false };
    } catch { return fromKept(true); }
  }
}

/**
 * Where the For you list comes from (023; 015, 006 AC-23): the server, for the fan the sync is connected as. A build with no
 * server, another fan or a refused token has no list and asks nobody. A list kept because the server did not answer says so.
 */
export function recsSource(lists: ServerLists | null): (fanId: number) => Promise<unknown> {
  return async (fanId) => {
    if (!lists || (await lists.fan()) !== fanId) throw new LocalNote(NOT_CONNECTED);
    const r = await lists.get("recs");
    if (!r.ok) throw new LocalNote(r.why === "none" ? "No list yet. The server builds one each night." : r.why === "refused" ? NOT_CONNECTED : "The server did not answer");
    // `from_server` and `from_cache` are ours, set after the server's own fields so its body cannot set them; with `built_at` they only ever choose between fixed lines of ours (listNote).
    return r.data && typeof r.data === "object" ? { ...r.data, from_server: true, from_cache: r.fromCache } : r.data;
  };
}

/**
 * 020 AC-12: where Like this asks. The server for the fan the sync is connected as; `null` leaves it to the browser's own
 * walk (019), untouched. A refused token is handed to the sync, which alone writes its standing; an answer that lands
 * after a disconnect is dropped.
 */
export function likeSource(lists: ServerLists | null, refused: () => Promise<void>): (fanId: number, seeds: SeedId[], buyers?: number[], engine?: LikeEngine) => Promise<Liked | null> {
  return async (fanId, seeds, buyers, engine = "walk") => {
    if (!lists || (await lists.fan()) !== fanId) return null;
    const r = await lists.like(seeds, buyers, engine);
    if ((await lists.fan()) !== fanId) return { ok: false, why: "not-connected" };
    if (!r.ok && r.why === "not-connected") await refused().catch(() => undefined);
    return r;
  };
}

/**
 * 026: where the taste relay asks: the server, for the fan the sync is connected as. A build with no server has no fan and asks nobody.
 * `refused` is the sync's, which alone writes a token's standing; the relay calls it when the server says 401. A 409 (two asks of this fan's already
 * running: the phone asking at the same moment) and every status with no code of its own are the server away, which the surfaces draw with Try again.
 */
export function tasteSource(lists: ServerLists | null, refused: () => Promise<void>, ask: "taste" | "scenes" = "taste"): { fan(): Promise<number | null>; taste(keys: string[]): Promise<Tasted>; refused(): Promise<void> } {
  return {
    fan: async () => (lists ? lists.fan() : null),
    taste: async (keys) => {
      if (!lists) return { ok: false, why: "not-connected" };
      const fan = await lists.fan();
      const r = await lists[ask](keys);
      // As `likeSource`: what lands after a disconnect, or once another fan is connected, was the old connection's and is dropped, so the relay never
      // files one fan's scores under another. It reads as the server not answering, never as "not-connected": that word from here is a 401, which the
      // relay hands to the sync, and the old token's 401 must not mark the new fan's token refused.
      if ((await lists.fan()) !== fan) return { ok: false, why: "away" };
      return r;
    },
    refused,
  };
}

/** 033: the scene relay's source: `tasteSource` asking where keys sit, and the fan's own scenes (none when there is no file, or one of another shape). */
export function sceneSource(lists: ServerLists | null, refused: () => Promise<void>): ReturnType<typeof tasteSource> & { mine(): Promise<SceneName[]> } {
  return {
    ...tasteSource(lists, refused, "scenes"),
    mine: async () => {
      const r = lists ? await lists.get("scenes") : null;
      const p = r?.ok ? MineSchema.safeParse(r.data) : null;
      return p?.success ? p.data.nodes.flatMap((n) => { const one = MineNodeSchema.safeParse(n); return one.success ? [{ id: one.data.id, name: one.data.name }] : []; }) : [];
    },
  };
}

/** Disconnect and Forget: the copies kept from the server go with them. */
export function clearLists(): Promise<void> {
  return new Promise((resolve) => { try { const r = indexedDB.deleteDatabase("bandpass-server"); r.onsuccess = () => resolve(); r.onerror = () => resolve(); r.onblocked = () => resolve(); } catch { resolve(); } });
}

export { listNote } from "./note";
