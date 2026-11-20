// 006 slice B: the heard record on every device (AC-15 to AC-17). The record only grows, so the merge is a union and no
// clock decides anything between devices. Local first (BP-7): marks are written by the pages and the player as before;
// this pushes what was marked here since the last push and pulls what other devices marked, and a failure is a line on
// the options page, never an error on a Bandcamp page. No timer of its own and no alarm (BP-8): it runs at the worker's
// start, five seconds after a mark made here, and on a page load when the last sync is more than a minute old.
import { browser } from "wxt/browser";
import { addSynced, readHeard } from "../feed/heardStore";
import { readNegativesStrict, writeNegatives } from "../recommend/stores";
import { LISTEN_V, MARK_KEY, MAX_MARKS, ORIGIN, SYNC_NEGATIVES, SYNC_STATE, SYNC_TOKEN, SyncClient, SyncStateSchema, type ActionRow, type Hidden, type Mark, type Play, type SyncState } from "./client";
import { readMetrics } from "../recommend/metrics";
import { clearLists } from "./lists";

export type Outcome = "none" | "quiet" | "other-account" | "ok" | "refused" | "unreachable";
/** A play as the graph store keeps it (src/recommend/graphStore.ts ListenRow). */
export interface Listened { key: string; at: number; seconds: number; outcome: string; origin?: string; track?: number; album?: number; duration?: number }
export interface SyncDeps { server: string | null; fetch?: typeof fetch; now?: () => number; /** Slice D: the plays at or after a time, from the listen log. Absent, no play is sent. */ listens?: (since: number) => Promise<Listened[]> }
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
    await browser.storage.local.remove([SYNC_TOKEN, SYNC_STATE, SYNC_NEGATIVES]);
    await clearLists();   // the list and scene scores kept from the server were this token's
  }

  /** 020: another caller of the server (Like this) met a refused token. The standing is written here and nowhere else: quiet for this browser session, every cursor as it was (AC-10). */
  async refused(): Promise<void> {
    const got = await browser.storage.local.get([SYNC_STATE, "session"]);
    const st = SyncStateSchema.safeParse(got[SYNC_STATE]);
    const session = String((got.session as { id?: unknown } | undefined)?.id ?? "-").slice(0, 80);
    if (st.success && !(st.data.error === "refused" && st.data.refusedIn === session)) await this.save({ ...st.data, error: "refused", refusedIn: session });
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
    const { error: _was, refusedIn: _in, ...kept } = state; void _was; void _in;
    let next: SyncState = { ...kept, heardSeq: seq, pushedAt: startedAt, syncedAt: this.now() };
    await this.save(next, gen);
    // Slice D, after the heard record and apart from it: a failure here costs none of what is already saved.
    const more = await this.negatives(client, next).then(async (n) => {
      if (!n) return null;
      const p = await this.plays(client, { ...next, ...n }); if (!p) return null;
      const a = await this.actions(client, { ...next, ...n }); return a ? { ...n, ...p, ...a } : null;
    }).catch(() => null);
    if (gen !== this.gen) return "none";
    if (!more) { await this.save({ ...next, error: "unreachable" }, gen); return "unreachable"; }
    next = { ...next, ...more };
    await this.save(next, gen);
    return "ok";
  }

  /**
   * Not for me (AC-29): what this device hid or un-hid since the list it last synced goes up, and the whole list comes back.
   * A Clear is the removal of everything it last saw, so what another device hid meanwhile stays. Null: the server did not answer.
   */
  private async negatives(client: SyncClient, state: SyncState): Promise<{ negSeq: number } | null> {
    const fanId = state.fanId;
    // A list that is there and cannot be read is left alone, here and on the server: read as empty it would be a Clear for every device.
    const mine = await readNegativesStrict(fanId);
    if (!mine) return { negSeq: state.negSeq ?? 0 };
    const raw = (await browser.storage.local.get(SYNC_NEGATIVES))[SYNC_NEGATIVES] as { fanId?: unknown; items?: unknown; fans?: unknown } | undefined;
    const last = raw && raw.fanId === fanId && Array.isArray(raw.items) && Array.isArray(raw.fans) ? { items: raw.items as string[], fans: raw.fans as number[] } : { items: [], fans: [] };
    const entries = (n: { items: string[]; fans: number[] }): Hidden[] => [...n.items.filter((k) => MARK_KEY.test(k)).map((k): Hidden => ["item", k]), ...n.fans.filter((f) => Number.isInteger(f) && f > 0).map((f): Hidden => ["fan", String(f)])];
    const key = (e: Hidden) => `${e[0]}:${e[1]}`;
    const had = new Set(entries(last).map(key)); const have = new Set(entries(mine).map(key));
    const add = entries(mine).filter((e) => !had.has(key(e))); const remove = entries(last).filter((e) => !have.has(key(e)));
    const r = await client.negatives(state.negSeq, add.slice(0, MAX_MARKS), remove.slice(0, MAX_MARKS - Math.min(add.length, MAX_MARKS)));
    if (!r.ok) return null;
    if (!r.data.set) return { negSeq: r.data.seq };
    const merged = { items: r.data.set.filter((e) => e[0] === "item" && MARK_KEY.test(e[1])).map((e) => e[1]), fans: r.data.set.filter((e) => e[0] === "fan").map((e) => Number(e[1])).filter((f) => Number.isInteger(f) && f > 0) };
    // What the person hid or un-hid while the request was out is theirs: it stays, and goes up next time.
    const now = (await readNegativesStrict(fanId)) ?? mine;
    const local = {
      items: [...merged.items.filter((k) => now.items.includes(k) || !mine.items.includes(k)), ...now.items.filter((k) => !mine.items.includes(k) && !merged.items.includes(k))],
      fans: [...merged.fans.filter((f) => now.fans.includes(f) || !mine.fans.includes(f)), ...now.fans.filter((f) => !mine.fans.includes(f) && !merged.fans.includes(f))],
    };
    await writeNegatives(fanId, local, this.now());
    await browser.storage.local.set({ [SYNC_NEGATIVES]: { fanId, items: merged.items, fans: merged.fans } });
    return { negSeq: r.data.seq };
  }

  /**
   * The listen log (AC-30): sent, never fetched. Every play of the last day is sent again with a new one, since a play is
   * written when it ends and can be older than the newest one sent; the server keeps a play once. With nothing new, no request.
   */
  private async plays(client: SyncClient, state: SyncState): Promise<{ listenAt?: number; listenV?: number } | null> {
    if (!this.d.listens) return {};
    // A device that sent rows of an older version sends its whole log once: the server fills the fields those rows lack.
    const full = (state.listenV ?? 0) < LISTEN_V;
    const since = full ? 0 : state.listenAt ?? 0;
    // A play dated ahead of now is left out: the server refuses a body that holds one, and every later sync would fail on it.
    const rows = (await this.d.listens(Math.max(0, since - DAY_MS))).filter((p) => MARK_KEY.test(p.key) && Number.isFinite(p.at) && p.at > 0 && p.at <= this.now() + 60_000 && (p.outcome === "ended" || p.outcome === "skipped"));
    if (!rows.some((p) => full || p.at > since)) return full ? { listenV: LISTEN_V } : {};
    const whole = (n: number | undefined) => (n !== undefined && Number.isInteger(n) && n > 0 ? n : null);
    // The track that sounded is the play's key; a row from before 2026-11-20 keeps the card's key it was first sent under.
    const out: Play[] = rows.map((p) => {
      const track = whole(p.track); const album = whole(p.album); const duration = whole(p.duration);
      return [track ? `t${track}` : p.key, Math.round(p.at), Math.min(86_400, Math.max(0, Math.round(p.seconds) || 0)), p.outcome as "ended" | "skipped", p.origin && ORIGIN.test(p.origin) ? p.origin : null,
        "web", album ? `a${album}` : p.key.startsWith("a") ? p.key : null, duration !== null && duration <= 86_400 ? duration : null];
    });
    for (let i = 0; i < out.length; i += MAX_MARKS) if (!(await client.listens(out.slice(i, i + MAX_MARKS))).ok) return null;
    return { listenAt: Math.round(Math.max(...rows.map((p) => p.at))), listenV: LISTEN_V };
  }

  /** Wishlist and cart adds from the metrics log: the research's outcomes. Sent, never fetched; every add of the last day again, as plays. */
  private async actions(client: SyncClient, state: SyncState): Promise<{ actionAt?: number } | null> {
    const since = state.actionAt ?? 0;
    const rows = (await readMetrics(state.fanId)).actions.filter(([key, , at]) => MARK_KEY.test(key) && Number.isSafeInteger(at) && at > 0 && at <= this.now() + 60_000 && at >= since - DAY_MS);
    if (!rows.some(([, , at]) => at > since)) return {};
    const out: ActionRow[] = rows.map(([key, kind, at]) => [key, kind, at, "web"]);
    for (let i = 0; i < out.length; i += MAX_MARKS) if (!(await client.actions(out.slice(i, i + MAX_MARKS))).ok) return null;
    return { actionAt: Math.max(...rows.map(([, , at]) => at)) };
  }

}
