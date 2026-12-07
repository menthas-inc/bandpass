// 026 A7: what every surface that sorts by taste shares: the key an item is asked and looked up by, the ask over the worker's
// port, and the one comparator.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TASTE, loadScenes, loadTaste, tasteKey, tasteOrder } from "./client";

class FakePort {
  sent: Array<{ type: string; id: number; keys: string[] }> = []; closed = false; private cbs: Array<(m: unknown) => void> = [];
  postMessage(m: unknown) { this.sent.push(m as never); }
  disconnect() { this.closed = true; }
  onMessage = { addListener: (cb: (m: unknown) => void) => { this.cbs.push(cb); } };
  receive(m: unknown) { for (const cb of this.cbs) cb(m); }
}
const B = 1_796_000_000;

describe("tasteKey", () => {
  it("an album is a<id>, a track of a named album its album's key, a stand-alone track t<id>", () => {
    expect(tasteKey({ key: "a12" })).toBe("a12");
    expect(tasteKey({ key: "a12", albumId: 12 })).toBe("a12");
    expect(tasteKey({ key: "t7", albumId: 12 })).toBe("a12");
    expect(tasteKey({ key: "t7", albumId: 0 })).toBe("t7");
    expect(tasteKey({ key: "t7", albumId: null })).toBe("t7");
    expect(tasteKey({ key: "t7" })).toBe("t7");
  });
});

describe("loadTaste", () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });
  it("asks once for the list's keys, repeats dropped, and hands over the scores as each run lands; done ends it and closes the port", async () => {
    const port = new FakePort(); const seen: Array<Array<[string, number]>> = [];
    const p = loadTaste(["a1", "a2", "a1", "t3"], (s) => { seen.push([...s]); }, { connect: () => port });
    expect(port.sent).toEqual([{ type: "taste", id: 1, keys: ["a1", "a2", "t3"] }]);
    port.receive({ type: "taste", id: 1, scores: [["a1", 700]], builtAt: B, done: false });
    port.receive({ type: "taste", id: 1, scores: [["t3", 0]], builtAt: B, done: true });
    expect(await p).toBe("done");
    expect(seen).toEqual([[["a1", 700]], [["a1", 700], ["t3", 0]]]);
    expect(port.closed).toBe(true);
  });
  it("twenty seconds with no message is `away`, and each message restarts the wait", async () => {
    const port = new FakePort(); let end: string | null = null;
    void loadTaste(["a1", "a2"], () => undefined, { connect: () => port }).then((e) => { end = e; });
    await vi.advanceTimersByTimeAsync(19_000);
    port.receive({ type: "taste", id: 1, scores: [["a1", 1]], builtAt: B, done: false });
    await vi.advanceTimersByTimeAsync(19_000);
    expect(end).toBeNull();                                                          // 38 s in, but only 19 since the last run
    await vi.advanceTimersByTimeAsync(1_001);
    expect(end).toBe("away"); expect(port.closed).toBe(true);
  });
  it("a failure is its code; a port that cannot be opened is `away`; no keys asks nobody", async () => {
    for (const why of ["not-connected", "none", "away", "too-many"] as const) {
      const port = new FakePort(); const p = loadTaste(["a1"], () => undefined, { connect: () => port });
      port.receive({ type: "taste", id: 1, why });
      expect(await p).toBe(why);
    }
    expect(await loadTaste(["a1"], () => undefined, { connect: () => { throw new Error("no worker"); } })).toBe("away");
    const none = new FakePort(); const seen: unknown[] = [];
    expect(await loadTaste([], (s) => seen.push(s), { connect: () => none })).toBe("done"); expect(none.sent).toEqual([]);
  });
  it("what the worker says is checked: another request's message, a key that was not asked, a score that is not a whole number 0 to 1000 are dropped", async () => {
    const port = new FakePort(); let got: Array<[string, number]> = [];
    const p = loadTaste(["a1", "a2", "a3"], (s) => { got = [...s]; }, { connect: () => port });
    port.receive({ type: "taste", id: 2, scores: [["a1", 5]], builtAt: B, done: true });
    port.receive({ type: "other" }); port.receive(null);
    port.receive({ type: "taste", id: 1, scores: [["a1", 500], ["a9", 500], ["a2", 1001], ["a3", 1.5], ["Untrue", 3], "x", ["a2"]], builtAt: B, done: true });
    expect(await p).toBe("done"); expect(got).toEqual([["a1", 500]]);
  });
  it("a new night under the request starts the scores again: one sort never mixes two nights", async () => {
    const port = new FakePort(); let got: Array<[string, number]> = [];
    const p = loadTaste(["a1", "a2"], (s) => { got = [...s]; }, { connect: () => port });
    port.receive({ type: "taste", id: 1, scores: [["a1", 100]], builtAt: B, done: false });
    port.receive({ type: "taste", id: 1, scores: [["a2", 900]], builtAt: B + 86_400, done: false });
    expect(got).toEqual([["a2", 900]]);
    port.receive({ type: "taste", id: 1, scores: [["a1", 300]], builtAt: B + 86_400, done: true });
    expect(await p).toBe("done"); expect(got).toEqual([["a2", 900], ["a1", 300]]);
  });
  it("a list past 20,000 keys is asked in requests of 20,000, one after the other; cancelled, the port is closed and later messages do nothing", async () => {
    const port = new FakePort(); const keys = Array.from({ length: 25_000 }, (_, i) => `a${i + 1}`);
    const p = loadTaste(keys, () => undefined, { connect: () => port });
    expect(port.sent.map((m) => [m.id, m.keys.length])).toEqual([[1, 20_000]]);
    port.receive({ type: "taste", id: 1, scores: [], builtAt: B, done: true });
    expect(port.sent.map((m) => [m.id, m.keys.length])).toEqual([[1, 20_000], [2, 5_000]]);
    port.receive({ type: "taste", id: 2, scores: [], builtAt: B, done: true });
    expect(await p).toBe("done");
    const ctl = new AbortController(); const q = new FakePort(); let calls = 0;
    const cancelled = loadTaste(["a1"], () => { calls++; }, { connect: () => q, signal: ctl.signal });
    ctl.abort();
    expect(await cancelled).toBe("cancelled"); expect(q.closed).toBe(true);
    q.receive({ type: "taste", id: 1, scores: [["a1", 5]], builtAt: B, done: true });
    expect(calls).toBe(0);
  });
});

describe("tasteOrder", () => {
  const cards = ["a1", "t2", "a3", "a4", "t5", "a6"].map((key) => ({ key }));
  const scores = new Map([["a1", 300], ["a3", 900], ["a4", 300], ["a6", 0]]);
  const keyOf = (c: { key: string }) => c.key;
  it("scored first, closest first, then the unscored in the list's own order; ties keep the list's order", () => {
    expect(tasteOrder(cards, keyOf, scores, false).map(keyOf)).toEqual(["a3", "a1", "a4", "a6", "t2", "t5"]);
  });
  it("reversed, furthest first, and the unscored are still last, in the list's own order (AC-2)", () => {
    expect(tasteOrder(cards, keyOf, scores, true).map(keyOf)).toEqual(["a6", "a1", "a4", "a3", "t2", "t5"]);
  });
  it("with no score at all the list is as it was; the input is not changed", () => {
    expect(tasteOrder(cards, keyOf, new Map(), false)).toEqual(cards);
    expect(cards.map(keyOf)).toEqual(["a1", "t2", "a3", "a4", "t5", "a6"]);
  });
});

describe("the words (AC-1, AC-3, States)", () => {
  it("one name, two directions, and each state's sentence", () => {
    expect(TASTE.label).toBe("Your taste");
    expect([TASTE.direction(false), TASTE.direction(true)]).toEqual(["Closest to your taste first", "Furthest from your taste first"]);
    expect(TASTE.asking).toBe("Sorting by your taste…");
    expect(TASTE.sorted(48, 60)).toBe("Sorted by your taste, 48 of 60 scored");
    expect(TASTE.noneScored).toBe("Nothing here has a score yet.");
    expect([TASTE.failed("away"), TASTE.failed("too-many")]).toEqual(["Your taste: the server did not answer", "Your taste: the server did not answer"]);
    expect(TASTE.failed("none")).toBe("Your taste is built overnight. Nothing to sort by yet.");
    expect(TASTE.failed("not-connected")).toBe("Your taste needs the Bandpass server.");
    expect(TASTE.retry).toBe("Try again");
  });
});

// 033 W3: the same ask for where keys sit in the fan's own scenes: a cut is any whole node id (0 for none), and the fan's scenes come first.
describe("loadScenes", () => {
  it("asks type scenes, takes any whole cut from 0, drops a negative, a fraction or a key not asked, and hands over the fan's scenes checked again", async () => {
    const port = new FakePort(); const cuts: Array<Array<[string, number]>> = []; const mines: unknown[] = [];
    const p = loadScenes(["a2", "a1"], (s) => { cuts.push([...s]); }, (m) => { mines.push(m); }, { connect: () => port });
    expect(port.sent).toEqual([{ type: "scenes", id: 1, keys: ["a2", "a1"] }]);
    port.receive({ type: "scenes", id: 1, mine: [{ id: 11724, name: "Hypnotic groove techno" }, { id: -1, name: "x" }, { id: 5, name: "y".repeat(121) }, { id: 6, name: 7 }] });
    port.receive({ type: "scenes", id: 1, scores: [["a1", 11724], ["a2", 0], ["a9", 3], ["a2", -4], ["a1", 1.5]], builtAt: B, done: true });
    expect(await p).toBe("done");
    expect(mines).toEqual([[{ id: 11724, name: "Hypnotic groove techno" }]]);
    expect(cuts).toEqual([[["a1", 11724], ["a2", 0]]]);
  });
});
