// 033 W4: the scene filter one list holds: what it asks, what it keeps, what it draws and what it says.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NONE, sceneFilter } from "./filter";
import type { SceneName } from "../sync/lists";
import type { TasteEnd } from "../taste/client";

const MINE: SceneName[] = Array.from({ length: 12 }, (_, i) => ({ id: 100 + i, name: `Scene ${i}` }));
/** A fake worker: each key's cut from `cuts` (absent: 0), the fan's scenes first; `end` how the ask ends. */
function fake(cuts: Record<string, number>, o: { mine?: SceneName[]; end?: TasteEnd } = {}) {
  const asks: string[][] = [];
  const load = vi.fn(async (keys: readonly string[], onCuts: (c: ReadonlyMap<string, number>) => void, onMine: (m: SceneName[]) => void): Promise<TasteEnd> => {
    asks.push([...keys]);
    if (o.end && o.end !== "done") return o.end;
    onMine(o.mine ?? MINE);
    onCuts(new Map(keys.map((k) => [k, cuts[k] ?? 0])));
    return "done";
  });
  return { asks, load };
}
const flush = async () => { await vi.runAllTimersAsync(); };

describe("sceneFilter", () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it("asks a list's keys on arrival, at once; what it gains is gathered for a second and asked once; a held key is never asked again", async () => {
    const f = fake({}); const s = sceneFilter({ load: f.load, render: () => undefined });
    s.list(["a1", "a2", "a1"]); await Promise.resolve();
    expect(f.asks).toEqual([["a1", "a2"]]);
    await flush();
    s.list(["a1", "a2", "a3"]); s.list(["a1", "a2", "a3", "a4"]);
    expect(f.asks.length).toBe(1);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(f.asks).toEqual([["a1", "a2"], ["a3", "a4"]]);
    s.list(["a4", "a1"]); await flush();
    expect(f.asks.length).toBe(2);
  });

  it("keeps everything with none on; with several on, an album under any; Not in your scenes keeps albums under none; a track under none and a key not answered are always kept", async () => {
    const f = fake({ a1: 100, a2: 101, a3: 102, t9: 101 }); const s = sceneFilter({ load: f.load, render: () => undefined });
    s.list(["a1", "a2", "a3", "a4", "t8", "t9"]); await flush();
    expect(["a1", "a2", "a3", "a4", "t8", "t9", "a99"].every(s.keeps)).toBe(true);
    s.toggle("s100", true); s.toggle("s101", true);
    expect(["a1", "a2", "a3", "a4", "t8", "t9", "a99"].filter(s.keeps)).toEqual(["a1", "a2", "t8", "t9", "a99"]);
    s.toggle(NONE, true);
    expect(["a1", "a2", "a3", "a4", "t8", "t9"].filter(s.keeps)).toEqual(["a1", "a2", "a4", "t8", "t9"]);
    s.none();
    expect(s.active()).toBe(false);
  });

  it("draws the fan's scenes the list holds, largest first, eight and More, Not in your scenes last; a chosen one past eight is drawn; counts follow the list", async () => {
    const cuts: Record<string, number> = {}; const keys: string[] = [];
    // Scene i holds 12 - i albums; a0..: one key each.
    let n = 0; for (let i = 0; i < 12; i++) for (let j = 0; j < 12 - i; j++) { const k = `a${n++}`; cuts[k] = 100 + i; keys.push(k); }
    keys.push("a900", "a901");   // under none
    const f = fake(cuts); const s = sceneFilter({ load: f.load, render: () => undefined });
    s.list(keys); await flush();
    const g = s.group()!;
    expect(g.rows.map((r) => [r.id, r.count])).toEqual([["s100", 12], ["s101", 11], ["s102", 10], ["s103", 9], ["s104", 8], ["s105", 7], ["s106", 6], ["s107", 5], [NONE, 2]]);
    expect(g.rows.at(-1)!.label).toBe("Not in your scenes");
    expect(g.rows[0]!.label).toBe("Scene 0");
    expect(g.more).toBe(4); expect(g.waiting).toBe(false);
    s.toggle("s111", true);
    expect(s.group()!.rows.map((r) => r.id)).toContain("s111");
    s.expand();
    expect(s.group()!.rows.length).toBe(13); expect(s.group()!.more).toBe(0);
  });

  it("a drawn scene keeps its place as the list grows: a new scene is added after, one that empties stays with zero", async () => {
    const f = fake({ a1: 100, a2: 100, a3: 101, a4: 102, a5: 102, a6: 102 }); const s = sceneFilter({ load: f.load, render: () => undefined });
    s.list(["a1", "a2", "a3"]); await flush();
    expect(s.group()!.rows.map((r) => r.id)).toEqual(["s100", "s101"]);
    s.list(["a3", "a4", "a5", "a6"]); await flush();
    expect(s.group()!.rows.map((r) => [r.id, r.count])).toEqual([["s100", 0], ["s101", 1], ["s102", 3]]);
    s.reset(); s.list(["a4", "a3"]); await flush();
    expect(s.group()!.rows.map((r) => r.id)).toEqual(["s101", "s102"]);   // a new list draws afresh (ties keep the night's order)
  });

  it("draws nothing when every album falls under none, when the fan has no scenes, and for good once the server says not connected or none", async () => {
    const all = fake({}); const a = sceneFilter({ load: all.load, render: () => undefined });
    a.list(["a1", "a2"]); await flush(); expect(a.group()).toBeNull();
    const empty = fake({ a1: 100 }, { mine: [] }); const b = sceneFilter({ load: empty.load, render: () => undefined });
    b.list(["a1"]); await flush(); expect(b.group()).toBeNull();
    for (const end of ["not-connected", "none"] as const) {
      const off = fake({ a1: 100 }, { end }); const c = sceneFilter({ load: off.load, render: () => undefined });
      c.list(["a1"]); await flush(); c.list(["a1", "a2"]); await flush();
      expect(c.group()).toBeNull(); expect(off.asks.length).toBe(1);
    }
  });

  it("while the first answer is out, once the fan's scenes are known, the group waits with its head; the server away keeps every album and asks again on the next growth", async () => {
    let release: (() => void) | null = null;
    const load = vi.fn(async (keys: readonly string[], onCuts: (c: ReadonlyMap<string, number>) => void, onMine: (m: SceneName[]) => void): Promise<TasteEnd> => {
      onMine(MINE); await new Promise<void>((r) => { release = r; }); onCuts(new Map(keys.map((k) => [k, 100]))); return "done";
    });
    const s = sceneFilter({ load, render: () => undefined });
    s.list(["a1"]); await Promise.resolve(); await Promise.resolve();
    expect(s.group()).toEqual(expect.objectContaining({ rows: [], waiting: true }));
    release!(); await flush();
    expect(s.group()!.waiting).toBe(false);

    const away = fake({ a1: 100 }, { end: "away" }); const t = sceneFilter({ load: away.load, render: () => undefined });
    t.list(["a1"]); await flush(); t.toggle("s100", true);
    expect(t.keeps("a1")).toBe(true);
    t.list(["a1", "a2"]); await vi.advanceTimersByTimeAsync(1_000);
    expect(away.asks).toEqual([["a1"], ["a1", "a2"]]);
  });

  it("a failed ask is not repeated for the same keys, however often the surface draws; only a key never asked asks again", async () => {
    const away = fake({ a1: 100 }, { end: "away" }); const s = sceneFilter({ load: away.load, render: () => s.list(["a1"]) });
    s.list(["a1"]); await vi.advanceTimersByTimeAsync(5_000);
    s.list(["a1"]); await vi.advanceTimersByTimeAsync(5_000);
    expect(away.asks).toEqual([["a1"]]);
  });

  it("says what is kept in one clause", async () => {
    const f = fake({ a1: 100, a2: 101 }); const s = sceneFilter({ load: f.load, render: () => undefined });
    s.list(["a1", "a2", "a3"]); await flush();
    expect(s.clause(18, 60)).toBeNull();
    s.toggle("s100", true); expect(s.clause(18, 60)).toBe("18 of 60 in Scene 0");
    s.toggle("s101", true); expect(s.clause(24, 60)).toBe("24 of 60 in 2 scenes");
    s.toggle(NONE, true); expect(s.clause(27, 60)).toBe("27 of 60 in 2 scenes, or none of yours");
    s.none(); s.toggle(NONE, true); expect(s.clause(9, 60)).toBe("9 of 60 not in your scenes");
    s.toggle("s100", true); expect(s.clause(1_200, 4_000)).toBe("1,200 of 4,000 in Scene 0, or none of yours");
  });

  it("calls render on an answer and on every press; stop cancels a pending ask", async () => {
    const render = vi.fn(); const f = fake({ a1: 100 }); const s = sceneFilter({ load: f.load, render });
    s.list(["a1"]); await flush();
    const n = render.mock.calls.length; expect(n).toBeGreaterThan(0);
    s.toggle("s100", true); expect(render.mock.calls.length).toBe(n + 1);
    s.list(["a1", "a2"]); s.stop(); await vi.advanceTimersByTimeAsync(2_000);
    expect(f.asks.length).toBe(1);
  });
});
