// 012: the learned models. The fold, the split by fan, the leakage guard, the features, the training,
// the score and the serving, on small hand-built graphs and one planted world.
import { describe, expect, it } from "vitest";
import type { Snapshot } from "./model";
import { buildGraph, scratchFor, walkFrom } from "./learned";

const empty = (over: Partial<Snapshot> = {}): Snapshot => ({ fanId: 1, owned: [], purchasedAt: {}, wished: [], followed: [], negatives: { items: [], fans: [] }, buyers: {}, fans: [], items: {}, ...over });
const item = (key: string, over: Partial<Snapshot["items"][string]> = {}): Snapshot["items"][string] => ({ key, type: key[0] as "a" | "t", id: Number(key.slice(1)) || 1, bandId: 1, artId: 0, supporters: 1, ...over });
const fan = (fanId: number, keys: string[]) => ({ fanId, items: keys.map((key) => ({ key, month: 202609 })) });

describe("L1: tracks fold into albums", () => {
  it("a track joins its album by id, else by band and art, a single stays itself; buyers are the union and popularity the sum of the known totals", () => {
    const s = empty({
      items: { t1: item("t1", { albumId: 100, supporters: 10 }), a100: item("a100", { supporters: 0 }), t2: item("t2", { bandId: 5, artId: 7 }), a7: item("a7", { bandId: 5, artId: 7 }), t3: item("t3", { bandId: 5, artId: 8 }) },
      buyers: { t1: [2, 3], a100: [3, 4] }, buyerCounts: { a100: 20 },
      fans: [fan(2, ["t1"]), fan(3, ["a100"]), fan(4, ["t2", "t3"])],
    });
    const g = buildGraph(s, "albums");
    const fansOf = (key: string) => g.entFans[g.entIndex.get(key)!]!.map((f) => g.fanIds[f]).sort();
    expect(g.entIndex.has("t1")).toBe(false);
    expect(fansOf("a100")).toEqual([2, 3, 4]);
    expect(fansOf("a7")).toEqual([4]);
    expect(fansOf("t3")).toEqual([4]);
    expect(g.pop[g.entIndex.get("a100")!]).toBe(10 + 20);
  });
  it("labels: an item's label, else its album's; an item with neither has no label entity", () => {
    const s = empty({ items: { t1: item("t1", { albumId: 100 }), a100: item("a100", { labelId: 77 }), a9: item("a9") }, fans: [fan(2, ["t1", "a9"])] });
    const g = buildGraph(s, "labels");
    expect(g.ents).toEqual(["l77"]);
    expect(g.entFans[0]!.map((f) => g.fanIds[f])).toEqual([2]);
  });
});

describe("L2: the leakage guard", () => {
  it("a fan never reaches its own targets through itself: an album only it bought is unreachable from its history", () => {
    const s = empty({ fans: [fan(2, ["aT", "aH"]), fan(3, ["aH", "aX"])] });
    const g = buildGraph(s, "albums");
    const u = g.fanIndex.get(2)!;
    const w = walkFrom(g, [g.entIndex.get("aH")!], null, u, true);
    expect(w.p3[g.entIndex.get("aT")!]).toBe(0);
    expect(w.p3[g.entIndex.get("aX")!]).toBeGreaterThan(0);
  });
});


describe("014: the walk", () => {
  it("walkFrom at alpha 0.5 divides each step by the square root of the degree (RP3, the research's walk)", () => {
    const s = empty({ owned: ["a10"], fans: [fan(2, ["a10", "a11"]), fan(3, ["a10", "a12", "a13", "a14"])] });
    const g = buildGraph(s, "albums");
    const w = walkFrom(g, [g.entIndex.get("a10")!], null, g.self, true, scratchFor(g), 0.5);
    expect(w.p3[g.entIndex.get("a11")!]).toBeCloseTo(0.5, 12);
    expect(w.p3[g.entIndex.get("a12")!]).toBeCloseTo(1 / (2 * Math.SQRT2), 12);
    expect(w.p3[g.entIndex.get("a10")!]).toBe(0);
  });
});
