// 006 slice B: the heard record on every device (AC-15 to AC-17). The record only grows, so the merge is a union and no
// clock decides anything between devices. Local first (BP-7): marks are written by the pages and the player as before;
// this pushes what was marked here since the last push and pulls what other devices marked, and a failure is a line on
// the options page, never an error on a Bandcamp page. No timer of its own and no alarm (BP-8): it runs at the worker's
// start, five seconds after a mark made here, and on a page load when the last sync is more than a minute old.
import { browser } from "wxt/browser";
import { addSynced, readHeard } from "../feed/heardStore";
import { MAX_MARKS, SYNC_STATE, SYNC_TOKEN, SyncClient, SyncStateSchema, type Mark, type SyncState } from "./client";
import { clearLists } from "./lists";

export type Outcome = "none" | "quiet" | "other-account" | "ok" | "refused" | "unreachable";
export interface SyncDeps { server: string | null; fetch?: typeof fetch; now?: () => number }
const TOKEN_SHAPE = /^bp_[A-Za-z0-9_-]{20,100}$/;
const HELLO_MS = 60_000;
const MARK_MS = 5_000;
const HEARD_KEY = /^heard:(\d{1,16})$/;
const MAX_ROUNDS = 100;
const DAY_MS = 86_400_000;

export class Sync {
  private running: Promise<Outcome> | null = null;
  private pending: Promise<unknown> = Promise.resolve();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private lastTry = 0;
  /** Goes up with every connect and disconnect: a sync that started under an older token saves nothing when it ends. */
  private gen = 0;
  constructor(private d: SyncDeps) {}
  private now(): number { return (this.d.now ?? Date.now)(); }
  private async save(s: SyncState, gen = this.gen): Promise<void> { if (gen === this.gen) await browser.storage.local.set({ [SYNC_STATE]: s }); }
  /** The stores are kept per fan: a token for another account pushes and pulls nothing, and the options page says so (AC-11). */
  private async otherAccount(pageFanId: number): Promise<boolean> {
    const st = SyncStateSchema.safeParse((await browser.storage.local.get(SYNC_STATE))[SYNC_STATE]);
    if (!st.success || st.data.fanId === pageFanId) return false;
    await this.save({ ...st.data, error: "other-account" });
    return true;
  }
  /** For tests: everything started so far has finished. */
  async idle(): Promise<void> { await this.pending; await this.running; }

  /** The pasted token (AC-9): checked with the server, kept only if it answers, then the first sync. */
  async connect(token: string): Promise<{ ok: true; fanId: number } | { ok: false; why: "refused" | "unreachable" }> {
    if (!this.d.server) return { ok: false, why: "unreachable" };
    if (typeof token !== "string" || !TOKEN_SHAPE.test(token)) return { ok: false, why: "refused" };
    const me = await new SyncClient(this.d.server, token, this.d.fetch).me();
    if (!me.ok) return me;
    this.gen++;
    await this.running?.catch(() => undefined);   // a sync under the old token ends first, and saves nothing
    await browser.storage.local.set({ [SYNC_TOKEN]: token, [SYNC_STATE]: { fanId: me.data.fanId, heardSeq: 0, pushedAt: 0, syncedAt: 0 } satisfies SyncState });
    await this.run();
    return { ok: true, fanId: me.data.fanId };
  }

  /** Disconnect this device (AC-19): the token and the cursor go, every mark stays. */
  async disconnect(): Promise<void> {
    this.gen++;
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    await this.running?.catch(() => undefined);
    await browser.storage.local.remove([SYNC_TOKEN, SYNC_STATE]);
    await clearLists();   // the list and scene scores kept from the server were this token's
  }

  /** One sync, never two at once. `pageFanId`: the fan logged in on the page that asked, when a page did. */
  run(pageFanId?: number): Promise<Outcome> {
    // A page that asks while a sync is in flight gets no second sync, but its account is still checked once that one ends.
    if (this.running) return pageFanId === undefined ? this.running : this.running.then(async (o) => ((await this.otherAccount(pageFanId).catch(() => false)) ? "other-account" : o));
    const running = this.once(pageFanId).catch((): Outcome => "unreachable").finally(() => { if (this.running === running) this.running = null; });
    this.running = running;
    return running;
  }

  /** A bandcamp.com page loaded for this fan. */
  hello(fanId: number): void {
    if (!this.d.server) return;
    this.pending = this.pending.then(async () => {
      const st = SyncStateSchema.safeParse((await browser.storage.local.get(SYNC_STATE))[SYNC_STATE]);
      if (!st.success) return;
      const last = Math.max(this.lastTry, st.data.error ? 0 : st.data.syncedAt);
      if (st.data.fanId === fanId && this.now() - last < HELLO_MS) return;
      await this.run(fanId);
    }).catch(() => undefined);
  }

  /** A heard record changed. A mark that came by sync starts nothing; a burst of marks made here is one sync. */
  heardChanged(fanId: number, fromSync: boolean): void {
    if (fromSync || !this.d.server) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => { this.timer = null; void this.run(fanId); }, MARK_MS);
  }

  /** The worker's start: one sync, then listen for marks. Returns the stop. */
  start(): () => void {
    if (!this.d.server) return () => undefined;
    void this.run();
    const listener = (changes: Record<string, { newValue?: unknown }>, area: string) => {
      if (area !== "local") return;
      for (const [k, c] of Object.entries(changes)) {
        const m = HEARD_KEY.exec(k);
        if (m) this.heardChanged(Number(m[1]), (c.newValue as { from?: unknown } | undefined)?.from === "sync");
      }
    };
    try { browser.storage.onChanged.addListener(listener); } catch { return () => undefined; }
    return () => { try { browser.storage.onChanged.removeListener(listener); } catch { /* gone */ } if (this.timer) clearTimeout(this.timer); };
  }

  private async once(pageFanId?: number): Promise<Outcome> {
    const server = this.d.server; const gen = this.gen;
    if (!server) return "none";
    const got = await browser.storage.local.get([SYNC_TOKEN, SYNC_STATE, "session"]);
    const token: unknown = got[SYNC_TOKEN]; const parsed = SyncStateSchema.safeParse(got[SYNC_STATE]);
    if (typeof token !== "string" || !parsed.success) return "none";
    const state = parsed.data;
    const session = String((got.session as { id?: unknown } | undefined)?.id ?? "-").slice(0, 80);
    // A refused token is not tried again before the next browser start (AC-10).
    if (state.refusedIn !== undefined && state.refusedIn === session) return "quiet";
    if (pageFanId !== undefined && pageFanId !== state.fanId) { await this.save({ ...state, error: "other-account" }, gen); return "other-account"; }
    this.lastTry = this.now();
    const startedAt = this.now();
    // A mark is stamped with the second it was written in, so "since the last push" is a time on this device's own clock; the
    // second of overlap covers that rounding, and sending a mark twice is harmless (the server keeps the first).
    // shortcut: a clock set backwards between two pushes can leave a mark unsent until the item is marked again; keep a pending list if that is ever seen.
    const mine: Mark[] = Object.entries(await readHeard(state.fanId)).filter(([, at]) => at * 1000 > state.pushedAt - 1000).map(([k, at]) => [k, at * 1000]);
    const client = new SyncClient(server, token, this.d.fetch);
    let seq = state.heardSeq; const pulled: Array<[string, number]> = [];
    for (let i = 0, round = 0; ; i += MAX_MARKS, round++) {
      const r = await client.heard(seq, mine.slice(i, i + MAX_MARKS));
      // A time more than a day ahead is an answer of another shape: written, it would outrank every real mark under the cap.
      const sound = r.ok && round < MAX_ROUNDS && r.data.add.every(([, ms]) => ms <= startedAt + DAY_MS);
      if (!sound) {
        const why = !r.ok ? r.why : "unreachable";
        await this.save(why === "refused" ? { ...state, error: "refused", refusedIn: session } : { ...state, error: "unreachable" }, gen);
        return why;
      }
      for (const [k, ms] of r.data.add) pulled.push([k, Math.max(1, Math.floor(ms / 1000))]);
      seq = r.data.seq;
      if (i + MAX_MARKS >= mine.length && !r.data.more) break;
    }
    // Written only now, with every mark of this device's sent: a pull can push old marks out under the record's cap, and one
    // written before a later request failed could have pushed out a mark that had not gone up yet.
    if (gen !== this.gen) return "none";
    if (pulled.length) await addSynced(state.fanId, pulled);
    await this.save({ fanId: state.fanId, heardSeq: seq, pushedAt: startedAt, syncedAt: this.now() }, gen);
    return "ok";
  }
}
