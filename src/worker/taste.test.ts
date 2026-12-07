// 026 A6: the worker's taste relay. Scores for the keys of a list a page is sorting, asked of the Bandpass server in runs and
// held in the worker's memory for the night they are from; nothing reaches storage.
import "fake-indexeddb/auto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { PORT_TASTE, TasteRelay, type TasteDeps } from "./taste";
import type { Tasted } from "../sync/lists";

const OWN = "ext-own-id"; const B = 1_796_000_000;
class FakePort {
  name = PORT_TASTE; sent: Array<Record<string, unknown>> = []; closed = false; private cbs: Array<(m: unknown) => void> = [];
  constructor(public sender: { id?: string; url?: string } = { id: OWN, url: "https://bandcamp.com/fan" }) {}
  postMessage(m: unknown) { this.sent.push(m as Record<string, unknown>); }
  disconnect() { this.closed = true; }
  onMessage = { addListener: (cb: (m: unknown) => void) => { this.cbs.push(cb); } };
  onDisconnect = { addListener: () => undefined };
  receive(m: unknown) { for (const cb of this.cbs) cb(m); }
}
const keys = (n: number, from = 1) => Array.from({ length: n }, (_, i) => `a${from + i}`);
/** The server: every even album has a score (its id mod 1001); odd ones have no vector. */
const scoreOf = (k: string) => (Number(k.slice(1)) % 2 === 0 ? Number(k.slice(1)) % 1001 : null);

describe("TasteRelay", () => {
  let asked: string[][]; let night: number; let fan: number | null; let reply: ((ks: string[]) => Tasted | Promise<Tasted>) | null; let refused: number; let relay: TasteRelay;
  const deps = (): TasteDeps => ({ ownId: OWN, fan: async () => fan, refused: async () => { refused++; },
    taste: async (ks) => { asked.push(ks); return reply ? reply(ks) : { ok: true, builtAt: night, scores: ks.flatMap((k) => { const s = scoreOf(k); return s === null ? [] : [[k, s] as [string, number]]; }) }; } });
  beforeEach(() => { fakeBrowser.reset(); asked = []; night = B; fan = 9; reply = null; refused = 0; relay = new TasteRelay(deps()); });
  const open = (sender?: { id?: string; url?: string }) => { const p = new FakePort(sender); relay.accept(p as never); return p; };
  const ask = async (p: FakePort, ks: string[], id = 1) => { p.receive({ type: "taste", id, keys: ks }); await relay.idle(); };

  it("a port from another extension or another site is closed and never answered; a fan page and a band's subdomain are taken", async () => {
    for (const sender of [{ id: "someone-else", url: "https://bandcamp.com/fan" }, { id: OWN, url: "https://evil.example/bandcamp.com/" }, { id: OWN, url: "https://bandcamp.com.evil.example/" }, { id: OWN }, {}]) {
      const p = open(sender); await ask(p, ["a2"]);
      expect(p.closed, JSON.stringify(sender)).toBe(true); expect(p.sent).toEqual([]);
    }
    expect(asked).toEqual([]);
    for (const url of ["https://bandcamp.com/fan/feed", "https://label.bandcamp.com/music"]) { const p = open({ id: OWN, url }); await ask(p, ["a2"]); expect(p.closed).toBe(false); expect(p.sent.length).toBe(1); }
  });
  it("5,000 keys are asked in three runs of 2,000 at most, one at a time, and answered a run, the last with done", async () => {
    const p = open(); let inFlight = 0; let most = 0;
    reply = async (ks) => { most = Math.max(most, ++inFlight); await new Promise((r) => setTimeout(r, 1)); inFlight--; return { ok: true, builtAt: B, scores: ks.filter((k) => scoreOf(k) !== null).map((k) => [k, scoreOf(k)!]) }; };
    await ask(p, keys(5_000), 7);
    expect(asked.map((a) => a.length)).toEqual([2_000, 2_000, 1_000]); expect(most).toBe(1);
    expect(p.sent.map((m) => [m.type, m.id, (m.scores as unknown[]).length, m.builtAt, m.done])).toEqual([["taste", 7, 1_000, B, false], ["taste", 7, 1_000, B, false], ["taste", 7, 500, B, true]]);
    expect((p.sent[0]!.scores as Array<[string, number]>)[0]).toEqual(["a2", 2]);
  });
  it("keys held are answered at once and not asked again, the ones the server had no score for among them; two tabs share the one map", async () => {
    const p = open(); await ask(p, keys(10));
    expect(asked).toEqual([keys(10)]);
    const q = open(); await ask(q, [...keys(10), "a12", "a13"], 2);
    expect(asked[1]).toEqual(["a12", "a13"]);                                          // a1, a3… had no vector and are not asked again either
    expect(q.sent).toEqual([{ type: "taste", id: 2, scores: [["a2", 2], ["a4", 4], ["a6", 6], ["a8", 8], ["a10", 10]], builtAt: B, done: false }, { type: "taste", id: 2, scores: [["a12", 12]], builtAt: B, done: true }]);
    await ask(q, keys(10), 3);
    expect(asked.length).toBe(2);
    expect(q.sent.at(-1)).toEqual({ type: "taste", id: 3, scores: [["a2", 2], ["a4", 4], ["a6", 6], ["a8", 8], ["a10", 10]], builtAt: B, done: true });
  });
  it("a changed built_at empties the map and starts the request again, once, so one sort never mixes two nights", async () => {
    const p = open(); await ask(p, keys(4));
    night = B + 86_400;                                                                // the next night's file is in service
    await ask(p, keys(8), 2);
    // What was held went out first, as the old night's; the first answer of the new night empties it and the whole request is asked again.
    expect(asked.slice(1)).toEqual([["a5", "a6", "a7", "a8"], ["a1", "a2", "a3", "a4"]]);
    const mine = p.sent.filter((m) => m.id === 2);
    expect(mine.map((m) => [m.builtAt, m.done])).toEqual([[B, false], [B + 86_400, false], [B + 86_400, true]]);
    expect(mine.slice(1).flatMap((m) => m.scores as unknown[])).toEqual([["a6", 6], ["a8", 8], ["a2", 2], ["a4", 4]]);
    await ask(p, keys(8), 3);                                                          // and now it is all held, as the new night's
    expect(asked.length).toBe(3); expect(p.sent.at(-1)).toMatchObject({ id: 3, builtAt: B + 86_400, done: true });
    // A night that changes again inside the second pass is not chased: the server did not answer.
    let n = 0; reply = (ks) => ({ ok: true, builtAt: B + 200_000 + n++, scores: ks.map((k) => [k, 1]) });
    await ask(p, keys(4_100, 100), 4);
    expect(p.sent.at(-1)).toEqual({ type: "taste", id: 4, why: "away" });
  });
  it("each failure is a code, and a 401 is handed to the sync; not connected asks nobody; another fan's scores are never answered from this one's", async () => {
    const p = open();
    for (const why of ["none", "away", "too-many"] as const) { reply = () => ({ ok: false, why }); await ask(p, ["a2"], 5); expect(p.sent.at(-1)).toEqual({ type: "taste", id: 5, why }); }
    expect(refused).toBe(0);
    reply = () => ({ ok: false, why: "not-connected" }); await ask(p, ["a2"], 6);
    expect(p.sent.at(-1)).toEqual({ type: "taste", id: 6, why: "not-connected" }); expect(refused).toBe(1);
    reply = null; fan = null; asked = [];
    await ask(p, ["a2"], 7);
    expect(p.sent.at(-1)).toEqual({ type: "taste", id: 7, why: "not-connected" }); expect(asked).toEqual([]);
    fan = 9; await ask(p, ["a2"], 8); expect(asked).toEqual([["a2"]]);
    fan = 8; await ask(p, ["a2"], 9); expect(asked).toEqual([["a2"], ["a2"]]);            // another fan connected since: the map was the first one's
    // The server stops mid-list: what was scored has gone out, then the code.
    fan = 9; let calls = 0; reply = (ks) => (calls++ ? { ok: false, why: "away" } : { ok: true, builtAt: B, scores: ks.filter((k) => scoreOf(k) !== null).map((k) => [k, 1]) });
    const q = open(); await ask(q, keys(3_000, 5_000), 10);
    expect(q.sent.map((m) => m.why ?? m.done)).toEqual([false, "away"]);
  });
  it("a fan who changes while a run is out (a disconnect, another account) gets nothing of it: the run is not filed under the first fan, the request ends as the server not answering, and the next ask of the new fan is asked afresh", async () => {
    const p = open();
    reply = (ks) => { fan = 8; return { ok: true, builtAt: B, scores: ks.map((k) => [k, 7] as [string, number]) }; };
    await ask(p, ["a2", "a4"], 1);
    expect(p.sent).toEqual([{ type: "taste", id: 1, why: "away" }]);
    expect(refused).toBe(0);
    reply = null; asked = [];
    await ask(p, ["a2", "a4"], 2);
    expect(asked).toEqual([["a2", "a4"]]);                                           // nothing of the first fan's run was held
    expect(p.sent.at(-1)).toEqual({ type: "taste", id: 2, scores: [["a2", 2], ["a4", 4]], builtAt: B, done: true });
    // A disconnect mid-run: the same.
    reply = (ks) => { fan = null; return { ok: true, builtAt: B, scores: ks.map((k) => [k, 7] as [string, number]) }; };
    await ask(p, ["a6"], 3);
    expect(p.sent.at(-1)).toEqual({ type: "taste", id: 3, why: "away" });
  });
  it("a message of another shape is dropped: no keys, 20,001 keys, a key that is not one, an id that is not a whole number", async () => {
    const p = open();
    for (const m of [{ type: "taste", id: 1 }, { type: "taste", id: 1, keys: [] }, { type: "taste", id: 1, keys: keys(20_001) }, { type: "taste", id: 1, keys: ["a1", "Untrue"] }, { type: "taste", id: "1", keys: ["a2"] }, { type: "taste", id: 1.5, keys: ["a2"] }, { type: "other" }, null, "taste"]) { p.receive(m); await relay.idle(); }
    expect(p.sent).toEqual([]); expect(asked).toEqual([]);
    await ask(p, keys(20_000));
    expect(asked.length).toBe(10);
  });
  it("nothing is written to storage: the scores are the worker's memory, and a new worker asks again", async () => {
    const dbs = vi.spyOn(indexedDB, "open");
    const p = open(); await ask(p, keys(50));
    expect(await fakeBrowser.storage.local.get(null)).toEqual({}); expect(await fakeBrowser.storage.session.get(null)).toEqual({});
    expect(dbs).not.toHaveBeenCalled();
    relay = new TasteRelay(deps()); const q = open(); await ask(q, keys(50));
    expect(asked.length).toBe(2);
  });
  it("the hub's own way in (027 B2): request answers from the same map and the same asks, with no port", async () => {
    const p = open(); await ask(p, keys(6));
    const got: unknown[] = [];
    await relay.request(["a2", "a4", "a20"], (m) => { got.push(m); });
    expect(asked).toEqual([keys(6), ["a20"]]);
    expect(got).toEqual([{ scores: [["a2", 2], ["a4", 4]], builtAt: B, done: false }, { scores: [["a20", 20]], builtAt: B, done: true }]);
  });
  it("027 B2: scores gives a whole request's answer at once, from the same map: one server ask an answer, none for a repeat; a new night's scores are never mixed with the old; each failure is its code; no keys asks nobody", async () => {
    expect(await relay.scores(["a1", "a2", "a4"])).toEqual({ ok: true, scores: new Map([["a2", 2], ["a4", 4]]) });
    expect(asked).toEqual([["a1", "a2", "a4"]]);
    expect(await relay.scores(["a4", "a2"])).toEqual({ ok: true, scores: new Map([["a4", 4], ["a2", 2]]) });
    expect(asked.length).toBe(1);                                                      // a re-cut of the same list asks the server nothing
    // The next night scores a2 no longer: what went out as the old night's is dropped, not carried into the new night's answer.
    night = B + 86_400; reply = (ks) => ({ ok: true, builtAt: night, scores: ks.filter((k) => k !== "a2" && scoreOf(k) !== null).map((k) => [k, 7] as [string, number]) });
    expect(await relay.scores(["a2", "a4", "a6"])).toEqual({ ok: true, scores: new Map([["a6", 7], ["a4", 7]]) });
    reply = () => ({ ok: false, why: "none" });
    expect(await relay.scores(["a100"])).toEqual({ ok: false, why: "none" });
    const n = asked.length;
    expect(await relay.scores([])).toEqual({ ok: true, scores: new Map() });
    expect(asked.length).toBe(n);
    fan = null;
    expect(await relay.scores(["a100"])).toEqual({ ok: false, why: "not-connected" });
  });
});

// 033 W2: the same relay, for where keys sit in the fan's own scenes. Its own message type; each request says the fan's own scenes first.
describe("TasteRelay, kind scenes", () => {
  it("answers type scenes only, says the fan's scenes first, then the runs; a held key is not asked again; a taste message is not its", async () => {
    const asked: string[][] = []; let mines = 0;
    const relay = new TasteRelay({ ownId: OWN, fan: async () => 9, refused: async () => undefined, kind: "scenes",
      mine: async () => { mines++; return [{ id: 11724, name: "Hypnotic groove techno" }]; },
      taste: async (ks) => { asked.push(ks); return { ok: true, builtAt: B, scores: ks.map((k) => [k, k === "a2" ? 11724 : 0] as [string, number]) }; } });
    const p = new FakePort(); relay.accept(p as never);
    p.receive({ type: "taste", id: 1, keys: ["a2"] }); await relay.idle();
    expect(p.sent).toEqual([]); expect(asked).toEqual([]);
    p.receive({ type: "scenes", id: 2, keys: ["a2", "a3"] }); await relay.idle();
    expect(p.sent).toEqual([{ type: "scenes", id: 2, mine: [{ id: 11724, name: "Hypnotic groove techno" }] }, { type: "scenes", id: 2, scores: [["a2", 11724], ["a3", 0]], builtAt: B, done: true }]);
    p.receive({ type: "scenes", id: 3, keys: ["a3"] }); await relay.idle();
    expect(asked).toEqual([["a2", "a3"]]);   // a3 held at 0, not asked again
    expect(p.sent.at(-1)).toEqual({ type: "scenes", id: 3, scores: [["a3", 0]], builtAt: B, done: true });
    expect(mines).toBe(1);   // held ten minutes
  });
});

describe("TasteRelay, paced (033)", () => {
  it("asks the server at most perMinute times in any minute, across every port, waiting out the rest", async () => {
    let t = 0; const slept: number[] = []; const at: number[] = [];
    const relay = new TasteRelay({ ownId: OWN, fan: async () => 9, refused: async () => undefined, kind: "scenes", perMinute: 2, now: () => t,
      sleep: async (ms) => { slept.push(ms); t += ms; },
      taste: async (ks) => { at.push(t); t += 100; return { ok: true, builtAt: B, scores: ks.map((k) => [k, 0] as [string, number]) }; } });
    const p = new FakePort(); relay.accept(p as never);
    p.receive({ type: "scenes", id: 1, keys: ["a1"] }); p.receive({ type: "scenes", id: 2, keys: ["a2"] }); p.receive({ type: "scenes", id: 3, keys: ["a3"] });
    await relay.idle();
    expect(at).toEqual([0, 100, 60_000]); expect(slept).toEqual([59_800]);
  });
});
