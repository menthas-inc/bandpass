// 006 slice C (AC-22 to AC-24): what the server's nightly built for this fan, the recommendation list and the scene
// scores, read with the sync's token and kept on the device. The kept copy is what a worker restart and a server that is
// away fall back on (BP-8, BP-7); it lives in IndexedDB, not chrome.storage, because the scene scores are megabytes and a
// storage write is handed to every listener in every tab. The worker reads a copy only when a page asks for it.
import * as z from "zod/mini";
import { browser } from "wxt/browser";
import { SYNC_STATE, SYNC_TOKEN, SyncStateSchema, likeBody, type SeedId } from "./client";

/** 020: why the server gave no list, as codes; the page owns the sentences, and the server's own words are never shown. */
export type LikeWhy = "server-away" | "not-connected" | "too-many" | "no-data" | "busy";
const Whole = z.number().check(z.int(), z.minimum(0)); const Pos = z.number().check(z.int(), z.positive());
const Text = z.string().check(z.maxLength(300));
/** The server's answer, checked before any of it is used (020 AC-13). `k` is absent on a list walked from supplied buyers. */
const LikeAnswerSchema = z.object({
  built_at: Whole, version: z.string().check(z.regex(/^like@[0-9.]{1,12}$/)), known: Whole, looked: Whole, thin: z.boolean(),
  items: z.array(z.object({ type: z.union([z.literal("a"), z.literal("t")]), id: Pos, title: Text.check(z.minLength(1)), artist: z.optional(Text), band: z.optional(Pos), label: z.optional(Pos), art: z.optional(Pos), released: z.optional(z.number().check(z.int())), fans: Whole, score: z.number(), k: z.optional(Pos) })).check(z.maxLength(500)),
});
export type LikeAnswer = z.infer<typeof LikeAnswerSchema>;
export type Liked = { ok: true; data: LikeAnswer } | { ok: false; why: LikeWhy };
const LIKE_STATUS: Record<number, LikeWhy> = { 401: "not-connected", 404: "no-data", 409: "busy", 429: "too-many" };

export type ListKind = "recs" | "scenes";
export type Listed = { ok: true; data: unknown; /** The server did not answer: this is the copy kept from before. */ fromCache: boolean } | { ok: false; why: "none" | "unreachable" };
/** A line for the person in place of a list, as it is to be shown. */
export class LocalNote extends Error {}

const STORE = "lists";
const MAX_CHARS = 32 * 1024 * 1024;
const DAY_MS = 86_400_000;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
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
  async like(seeds: SeedId[], buyers?: number[]): Promise<Liked> {
    const got = await browser.storage.local.get([SYNC_TOKEN, SYNC_STATE]);
    const token: unknown = got[SYNC_TOKEN]; const st = SyncStateSchema.safeParse(got[SYNC_STATE]);
    if (typeof token !== "string" || !st.success || st.data.error === "refused") return { ok: false, why: "not-connected" };
    try {
      const r = await (this.d.fetch ?? globalThis.fetch.bind(globalThis))(`${this.d.server}/like`, { method: "POST", credentials: "omit", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(this.d.likeMs ?? 5_000),
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: likeBody(seeds, buyers) });
      if (r.status !== 200) return { ok: false, why: LIKE_STATUS[r.status] ?? "server-away" };
      const p = LikeAnswerSchema.safeParse(await r.json());
      return p.success ? { ok: true, data: p.data } : { ok: false, why: "server-away" };
    } catch { return { ok: false, why: "server-away" }; }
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

  /** The connected fan's own file. The answer is data, checked by whoever uses it (LocalRecsSchema, validScenes), never run. */
  async get(kind: ListKind): Promise<Listed> {
    const got = await browser.storage.local.get([SYNC_TOKEN, SYNC_STATE]);
    const token: unknown = got[SYNC_TOKEN]; const st = SyncStateSchema.safeParse(got[SYNC_STATE]);
    if (typeof token !== "string" || !st.success) return { ok: false, why: "unreachable" };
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
 * Where Local's list comes from (015, 006 AC-23): the server for the fan the sync is connected as, never the laptop then;
 * the laptop's own service otherwise, as before. A list kept because the server did not answer says so (`from_cache`).
 */
export function recsSource(lists: ServerLists | null, laptop: () => Promise<unknown>): (fanId: number) => Promise<unknown> {
  return async (fanId) => {
    if (!lists || (await lists.fan()) !== fanId) return laptop();
    const r = await lists.get("recs");
    if (!r.ok) throw new LocalNote(r.why === "none" ? "No list yet." : "Local: the server did not answer");
    // `from_server`, `from_cache` and `built_at` only ever choose between fixed lines of ours (listNote); a server cannot put words on the rail.
    return r.data && typeof r.data === "object" ? { ...r.data, from_server: true, ...(r.fromCache ? { from_cache: true } : {}) } : r.data;
  };
}

/**
 * Where Your scenes' scores come from: the server's for a connected fan; "none" when it has built none yet (a steady state,
 * remembered for the hour) and "down" when it did not answer (asked again next time); `undefined` to leave it to the laptop.
 */
export function scenesSource(lists: ServerLists | null): () => Promise<unknown> {
  return async () => {
    if (!lists || (await lists.fan()) === null) return undefined;
    const r = await lists.get("scenes");
    return r.ok ? r.data : r.why === "none" ? "none" : "down";
  };
}

/**
 * 020 AC-12: where Like this asks. The server for the fan the sync is connected as; `null` leaves it to the browser's own
 * walk (019), untouched. A refused token is handed to the sync, which alone writes its standing; an answer that lands
 * after a disconnect is dropped.
 */
export function likeSource(lists: ServerLists | null, refused: () => Promise<void>): (fanId: number, seeds: SeedId[], buyers?: number[]) => Promise<Liked | null> {
  return async (fanId, seeds, buyers) => {
    if (!lists || (await lists.fan()) !== fanId) return null;
    const r = await lists.like(seeds, buyers);
    if ((await lists.fan()) !== fanId) return { ok: false, why: "not-connected" };
    if (!r.ok && r.why === "not-connected") await refused().catch(() => undefined);
    return r;
  };
}

/** Disconnect and Forget: the copies kept from the server go with them. */
export function clearLists(): Promise<void> {
  return new Promise((resolve) => { try { const r = indexedDB.deleteDatabase("bandpass-server"); r.onsuccess = () => resolve(); r.onerror = () => resolve(); r.onblocked = () => resolve(); } catch { resolve(); } });
}

/**
 * AC-24, for the rail's build line. The server's list says where and when it was built ("Built on the server, 19 Nov":
 * the live pass of 2026-11-19 read "Built just now", the time of the fetch, and could not tell the server from the browser);
 * "Last built 12 Nov" when it is over three days old; that, and why, when it is a kept copy. The laptop's own list (no
 * server) says nothing while fresh, as before.
 */
export function listNote(raw: unknown, now: number): string | null {
  const o = raw as { built_at?: unknown; from_cache?: unknown; from_server?: unknown } | null;
  const at = o && typeof o.built_at === "number" && o.built_at > 0 ? o.built_at : null;
  const kept = Boolean(o && o.from_cache === true);
  if (at === null) return kept ? "The server did not answer" : null;
  const d = new Date(at);   // the person's own day; month names fixed here, since the platform's short names vary ("Sept")
  const said = `Last built ${d.getDate()} ${MONTHS[d.getMonth()]}`;
  if (kept) return `${said}, the server did not answer`;
  if (now - at > 3 * DAY_MS) return said;
  return o?.from_server === true ? `Built on the server, ${d.getDate()} ${MONTHS[d.getMonth()]}` : null;
}
