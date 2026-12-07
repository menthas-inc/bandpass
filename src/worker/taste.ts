// The worker's taste relay (spec 026): a page sorting a list by the fan's taste hands over the list's item keys, and gets back the
// Bandpass server's score for each one that has one. The worker asks, never the page (AC-11), in runs of 2,000 keys one at a time
// across every tab, and holds what it learned in memory for the night it is from: a key held is answered at once and not asked
// again, a new night empties the map, and a restarted worker asks again. Nothing here reaches storage, and the scores are numbers
// that are never drawn (AC-10). 027's Like this orders read the same map through `request`.
import { MARK_KEY, MAX_TASTE_KEYS } from "../sync/client";
import type { SceneName, Tasted, TasteWhy } from "../sync/lists";

export const PORT_TASTE = "bandpass/taste" as const;
/** 033: the same relay for where keys sit in the fan's own scenes (the "score" a key's cut node id, 0 for none). */
export const PORT_SCENES = "bandpass/scenes" as const;
/** 033: how long the fan's own scenes are held before they are read again (the file changes once a night). */
const MINE_MS = 10 * 60_000;
/** What one page may ask to have scored in one request: a 20,000-item collection is ten runs. */
export const MAX_REQUEST_KEYS = 20_000;

interface PortLike { name: string; sender?: { id?: string; url?: string }; postMessage(m: unknown): void; disconnect?(): void; onMessage: { addListener(cb: (m: unknown) => void): void }; onDisconnect: { addListener(cb: () => void): void } }
export interface TasteDeps { ownId: string; /** The fan the sync is connected as, or null (also in a build with no server). */ fan(): Promise<number | null>; /** One run of at most 2,000 keys, asked of the server. */ taste(keys: string[]): Promise<Tasted>; /** A token that stopped working: the sync writes that standing, and nothing is asked again until it clears (023 AC-11). */ refused(): Promise<void>;
  /** 033: the message type this relay answers; absent, taste. */ kind?: "taste" | "scenes"; /** 033, kind scenes: the fan's own scenes, said before each request's runs. */ mine?(): Promise<SceneName[]>; now?(): number;
  /** 033: at most this many server asks in any minute, across every port (the asks share the fan's 60 writes a minute with the sync); absent, unpaced. */ perMinute?: number; sleep?(ms: number): Promise<void> }
/** One run's scores as they land (`done` on the last), or why there are none. */
export type TasteRun = { scores: Array<[string, number]>; builtAt: number; done: boolean } | { why: TasteWhy };
/** A whole request's scores, one night's, or why there are none: what the hub's Like this orders read (027). */
export type TasteScores = { ok: true; scores: Map<string, number> } | { ok: false; why: TasteWhy };

export class TasteRelay {
  /** One fan's, one night's: a key maps to its score, or to null when the server had no vector for it. */
  private held: { fanId: number; builtAt: number; scores: Map<string, number | null> } | null = null;
  private chain: Promise<unknown> = Promise.resolve();
  private runs: number[] = [];
  private mineHeld: { fanId: number; at: number; mine: SceneName[] } | null = null;
  constructor(private d: TasteDeps) {}
  /** Tests await it. */
  idle(): Promise<void> { return this.chain.then(() => undefined, () => undefined); }

  accept(port: PortLike): void {
    // Fan pages and the feed are on the apex, band pages on a subdomain: either, of this extension, nothing else.
    if (port.sender?.id !== this.d.ownId || !/^https:\/\/([a-z0-9-]+\.)?bandcamp\.com\//.test(port.sender?.url ?? "")) { port.disconnect?.(); return; }
    port.onMessage.addListener((m) => {
      const { type, id, keys } = (m ?? {}) as { type?: unknown; id?: unknown; keys?: unknown };
      const kind = this.d.kind ?? "taste";
      if (type !== kind || !Number.isSafeInteger(id) || !Array.isArray(keys) || keys.length < 1 || keys.length > MAX_REQUEST_KEYS || !keys.every((k) => typeof k === "string" && MARK_KEY.test(k))) return;
      const post = (m: object) => { try { port.postMessage({ type: kind, id, ...m }); } catch { /* the tab went away */ } };
      void this.request(keys as string[], post, this.d.mine ? async () => { const mine = await this.mineFor(); if (mine) post({ mine }); } : undefined);
    });
  }

  /** The scores for these keys, to `say`, a run at a time. Requests wait their turn: two tabs asking at once are one after the other, and the second is answered from the map where it can be. */
  request(keys: string[], say: (run: TasteRun) => void, first?: () => Promise<void>): Promise<void> {
    const job = () => (first ? first().catch(() => undefined) : Promise.resolve()).then(() => this.serve([...new Set(keys)], say)).catch(() => { say({ why: "away" }); });
    this.chain = this.chain.then(job, job);
    return this.idle();
  }

  /** 027 AC-14: the same ask for the worker's own use (a Like this list's order): this map, this rule for a new night, and the whole answer at once. */
  scores(keys: string[]): Promise<TasteScores> {
    if (!keys.length) return Promise.resolve({ ok: true, scores: new Map() });
    return new Promise((resolve) => {
      const scores = new Map<string, number>(); let night: number | null = null;
      void this.request(keys, (run) => {
        if ("why" in run) { resolve({ ok: false, why: run.why }); return; }
        if (night !== null && night !== run.builtAt) scores.clear();
        night = run.builtAt;
        for (const [k, v] of run.scores) scores.set(k, v);
        if (run.done) resolve({ ok: true, scores });
      }).then(() => resolve({ ok: false, why: "away" }));   // a request that ended without its last run: no answer
    });
  }

  /** 033: waits until an ask keeps this relay inside `perMinute` asks a minute. */
  private async pace(): Promise<void> {
    const cap = this.d.perMinute; if (!cap) return;
    const now = (this.d.now ?? Date.now)();
    this.runs = this.runs.filter((t) => now - t < 60_000);
    if (this.runs.length >= cap) await (this.d.sleep ?? ((ms) => new Promise<void>((r) => setTimeout(r, ms))))(this.runs[0]! + 60_000 - now);
    this.runs.push((this.d.now ?? Date.now)());
  }

  /** 033: the connected fan's own scenes, held ten minutes; null with nobody connected. */
  private async mineFor(): Promise<SceneName[] | null> {
    const fanId = await this.d.fan(); const now = (this.d.now ?? Date.now)();
    if (fanId === null || !this.d.mine) return null;
    if (this.mineHeld?.fanId === fanId && now - this.mineHeld.at < MINE_MS) return this.mineHeld.mine;
    const mine = await this.d.mine();
    this.mineHeld = { fanId, at: now, mine };
    return mine;
  }

  private async serve(keys: string[], say: (run: TasteRun) => void): Promise<void> {
    const fanId = await this.d.fan();
    if (fanId === null) { say({ why: "not-connected" }); return; }
    if (this.held && this.held.fanId !== fanId) this.held = null;
    // Twice at most: a night that changed under the request empties the map and the request starts again, once, so one sort never mixes two nights.
    for (let pass = 0; pass < 2; pass++) {
      const held = this.held;
      const scored = (ks: string[]): Array<[string, number]> => ks.flatMap((k) => { const s = this.held?.scores.get(k); return typeof s === "number" ? [[k, s] as [string, number]] : []; });
      const have = held ? keys.filter((k) => held.scores.has(k)) : [];
      const rest = held ? keys.filter((k) => !held.scores.has(k)) : keys;
      if (held && !rest.length) { say({ scores: scored(have), builtAt: held.builtAt, done: true }); return; }
      if (held && have.length) say({ scores: scored(have), builtAt: held.builtAt, done: false });
      let again = false;
      for (let i = 0; i < rest.length; i += MAX_TASTE_KEYS) {
        const run = rest.slice(i, i + MAX_TASTE_KEYS);
        await this.pace();
        const r = await this.d.taste(run);
        // The fan changed while the run was out (a disconnect, another account): nothing of it is filed under the first fan, and a 401 that was the old
        // token's is not handed to the sync. The request ends as the server not answering; the next ask is the new fan's, from an empty map.
        if ((await this.d.fan()) !== fanId) { if (this.held?.fanId === fanId) this.held = null; say({ why: "away" }); return; }
        // A token that stopped working is the sync's to mark, as Like this hands it one (src/sync/lists.ts likeSource).
        if (!r.ok) { if (r.why === "not-connected") await this.d.refused().catch(() => undefined); say({ why: r.why }); return; }
        const fresh = this.held !== null && this.held.builtAt !== r.builtAt;
        if (fresh && pass) { say({ why: "away" }); return; }
        if (!this.held || fresh) this.held = { fanId, builtAt: r.builtAt, scores: new Map() };
        const got = new Map(r.scores);
        for (const k of run) this.held.scores.set(k, got.get(k) ?? null);
        // The new night's first answer after anything of the old one went out: what the page has is another night's, so the whole request is asked again.
        again = fresh && (i > 0 || have.length > 0);
        if (again) break;   // this run is held, and goes out with the second pass, as the new night's
        say({ scores: r.scores, builtAt: r.builtAt, done: i + MAX_TASTE_KEYS >= rest.length });
      }
      if (!again) return;
    }
  }
}
