import { describe, expect, it } from "vitest";
import { DEFAULT_COLL_SELECTION, rankCollection, type CollSelection, type RankItem } from "./rank";

const it_ = (n: number, over: Partial<RankItem> = {}): RankItem => ({ key: `a${n}`, type: "a", albumId: n, supporters: n * 10, purchasable: true, ...over });
// Purchase order: a1 newest … a5 oldest.
const items = [it_(1, { supporters: 30 }), it_(2, { supporters: 50 }), it_(3, { supporters: -1 }), it_(4, { key: "t4", type: "t", albumId: 2, supporters: 50 }), it_(5, { supporters: 10, purchasable: false })];
const ctx = (over: Partial<Parameters<typeof rankCollection>[1]> = {}) => ({ owned: new Set<string>(), heard: new Set<string>(), followedFans: new Set([7, 8, 9]), lists: new Map<string, number[]>(), ...over });
const sel = (over: Partial<CollSelection> = {}, filters: Partial<CollSelection["filters"]> = {}): CollSelection => ({ ...DEFAULT_COLL_SELECTION, ...over, filters: { ...DEFAULT_COLL_SELECTION.filters, ...filters } });
const keys = (r: ReturnType<typeof rankCollection>) => r.ordered.map((i) => i.key);

describe("rankCollection: Random (the person, 2026-11-10)", () => {
  const many = Array.from({ length: 30 }, (_, i) => it_(i + 1));
  const order = (seed: number, list = many) => keys(rankCollection(list, ctx(), sel({ order: "random", seed })));
  it("mixes every item, holds still for a seed, and an item arriving leaves the others where they were", () => {
    const first = order(1);
    expect([...first].sort()).toEqual(many.map((i) => i.key).sort());
    expect(first).not.toEqual(many.map((i) => i.key));
    expect(order(1)).toEqual(first);
    expect(order(2)).not.toEqual(first);
    expect(order(1, [...many, it_(99)]).filter((k) => k !== "a99")).toEqual(first);
  });
});

describe("rankCollection (013 H4)", () => {
  it("purchase order is the read's order; reversed, oldest first", () => {
    expect(keys(rankCollection(items, ctx(), sel()))).toEqual(["a1", "a2", "a3", "t4", "a5"]);
    expect(keys(rankCollection(items, ctx(), sel({ reversed: true })))).toEqual(["a5", "t4", "a3", "a2", "a1"]);
  });
  it("supporters most first, ties in purchase order, the unknown last both ways", () => {
    expect(keys(rankCollection(items, ctx(), sel({ order: "supporters" })))).toEqual(["a2", "t4", "a1", "a5", "a3"]);
    expect(keys(rankCollection(items, ctx(), sel({ order: "supporters", reversed: true })))).toEqual(["a5", "a1", "a2", "t4", "a3"]);
  });
  it("followed buyers most first; a track counts its album's buyers too; an unknown list sorts last and is counted", () => {
    const lists = new Map([["a1", [7]], ["a2", [7, 8, 1]], ["t4", [9]], ["a5", [1, 2]]]);
    const r = rankCollection(items, ctx({ lists }), sel({ order: "following" }));
    // t4: its own 9, plus its album a2's 7 and 8 → 3
    expect(keys(r)).toEqual(["t4", "a2", "a1", "a5", "a3"]);
    expect(r.following.get("t4")).toBe(3);
    expect(r.following.has("a3")).toBe(false);
    expect(r).toMatchObject({ knownLists: 4 });
    expect(keys(rankCollection(items, ctx({ lists }), sel({ order: "following", reversed: true })))).toEqual(["a5", "a1", "a2", "t4", "a3"]);
  });
  it("each filter's solo count; the filters combine as AND; Unheard reads the heard set, a track by its album too (2026-11-20)", () => {
    const lists = new Map([["a1", [7]], ["a2", [1]]]);
    const c = ctx({ owned: new Set(["a1"]), heard: new Set(["a2"]), lists });
    const r = rankCollection(items, c, sel());
    expect(r.counts).toEqual({ notOwned: 4, purchasable: 4, albumsOnly: 4, unheard: 3, following: 4 });   // a2 and its track t4
    // following keeps a1 (a followed buyer) and the unknown a3, t4, a5; drops a2 (known, none followed)
    const both = rankCollection(items, c, sel({}, { notOwned: true, unheard: true, albumsOnly: true }));
    expect(keys(both)).toEqual(["a3", "a5"]);
    expect(both).toMatchObject({ shown: 2, total: 5 });
    expect(keys(rankCollection(items, c, sel({}, { following: true })))).toEqual(["a1", "a3", "t4", "a5"]);
    expect(keys(rankCollection(items, c, sel({}, { purchasable: true })))).not.toContain("a5");
  });
  it("026: Your taste, closest first; a track by its album's score and a stand-alone track by its own; the unscored last both ways, in purchase order", () => {
    const taste = new Map([["a1", 200], ["a2", 900], ["a5", 500]]);
    expect(keys(rankCollection(items, ctx({ taste }), sel({ order: "taste" })))).toEqual(["a2", "t4", "a5", "a1", "a3"]);            // t4 is on album 2
    expect(keys(rankCollection(items, ctx({ taste }), sel({ order: "taste", reversed: true })))).toEqual(["a1", "a5", "a2", "t4", "a3"]);
    expect(keys(rankCollection(items, ctx(), sel({ order: "taste" })))).toEqual(["a1", "a2", "a3", "t4", "a5"]);                        // no scores: purchase order
    const single = [...items, it_(9, { key: "t9", type: "t", albumId: 0 })];
    expect(keys(rankCollection(single, ctx({ taste: new Map([["t9", 700], ["a1", 200], ["t4", 999]]) }), sel({ order: "taste" })))).toEqual(["t9", "a1", "a2", "a3", "t4", "a5"]);   // t4's own key is never looked up: it is its album's
  });
});
