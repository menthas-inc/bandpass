// What is still ranked in the browser (027 task 0.4: both must outlive the walk's removal): the variety rule the server's
// Like list is cut by, and slice 0's order by 009's walk, on synthetic graphs.
import { describe, expect, it } from "vitest";
import { build, fuse, rankStories, variety, type Snapshot } from "./model";

const NOW = Date.UTC(2026, 8, 10);
// 010: every item on its own band, so the band model sees the same neighbourhood the walk did.
const item = (key: string, supporters: number) => ({ key, type: "a" as const, id: Number(key.slice(1)), bandId: key.charCodeAt(1) * 100 + (key.charCodeAt(2) || 0), artId: 1, title: key, artist: "x", supporters });
/** You own A and B. f1: A, X. f2: A, B, X, Y. f3: B, Z. f4: ten items, none of yours. */
function graph(over: Partial<Snapshot> = {}): Snapshot {
  const f4items = ["aY", "aZ", "aQ", "aR", "aT", "aV", "aW", "aK", "aL", "aM"].map((k) => ({ key: k, month: 202609 }));
  return {
    fanId: 9, owned: ["aA", "aB"], purchasedAt: { aA: NOW - 10 * 86_400_000, aB: NOW - 200 * 86_400_000 }, wished: [], followed: [], negatives: { items: [], fans: [] },
    buyers: { aA: [1, 2], aB: [2, 3] },
    fans: [
      { fanId: 1, slug: "one", items: [{ key: "aX", month: 202609 }] },
      { fanId: 2, slug: "two", items: [{ key: "aX", month: 202606 }, { key: "aY", month: 202605 }] },
      { fanId: 3, slug: "three", items: [{ key: "aZ", month: 202608 }] },
      { fanId: 4, slug: "four", items: f4items },
    ],
    items: Object.fromEntries([["aA", item("aA", 2)], ["aB", item("aB", 2)], ["aX", item("aX", 2)], ["aY", item("aY", 2)], ["aZ", item("aZ", 2)], ...f4items.slice(2).map((i) => [i.key, item(i.key, 1)])]),
    ...over,
  };
}


describe("slice 0: ranking loaded stories (AC-20)", () => {
  it("orders story keys by the walk's score with unknown keys last in their given order, and carries the reason", () => {
    const r = rankStories(["aQ", "aZ", "aX", "aNew"], graph());
    expect(r.order).toEqual(["aX", "aZ", "aQ", "aNew"]);
    expect(r.reasons.get("aX")).toEqual({ neighbours: 2, shared: 2 });
    expect(r.reasons.has("aNew")).toBe(false);
  });
});

describe("the graph summary", () => {
  it("the graph keeps only fans who can carry mass: those with a page, or seen in two or more buyer lists; a buyer of one item alone is not allocated (2026-09-14: 300 000 such fans crashed the extension process)", () => {
    const items: Record<string, { key: string; type: "a"; id: number; bandId: number; artId: number; title: string; artist: string; supporters: number }> = {};
    for (const k of ["a1", "a2", "a3"]) items[k] = { key: k, type: "a", id: 1, bandId: 1, artId: 1, title: "t", artist: "a", supporters: 5 };
    const s = { fanId: 9, owned: ["a1", "a2"], purchasedAt: {}, wished: [], followed: [], negatives: { items: [], fans: [] },
      buyers: { a1: [101, 102, 103], a2: [102, 104] }, fans: [{ fanId: 104, items: [{ key: "a3", month: null }] }], items };
    const g = build(s as never);
    expect([...g.fanIndex.keys()].sort()).toEqual([102, 104]);
  });
});

// 010: the band model on a named synthetic graph. Bands: 10 (yours, a1 a2), 20 (yours, a3), 30 (fans 1 and 2 buy from it),
// 40 (every fan buys from it), 50 (fan 3 alone). Fans: 1 close (owns a1, a2), 2 close (owns a1), 3 distant (nothing of yours).

describe("variety (010, 012)", () => {

  it("variety: no band or label over three in a page of twenty while others remain; what a page turns away leads the next", () => {
    const one = Array.from({ length: 30 }, (_, i) => ({ key: `a${i}`, score: 100 - i, band: 1, label: 0 }));
    const rest = Array.from({ length: 30 }, (_, i) => ({ key: `b${i}`, score: 50 - i, band: 10 + (i % 10), label: i % 2 ? 77 : 0 }));
    const out = variety([...one, ...rest], 40);
    const first = out.slice(0, 20);
    expect(first.filter((x) => x.band === 1).length).toBe(3);
    expect(first.filter((x) => x.label === 77).length).toBe(3);
    expect(out[20]!.band).toBe(1);
  });
});

describe("fuse (027 B1, AC-14): Blended, two orders fused by rank", () => {
  it("sums 1 / (60 + rank) over the two orders, rank from 1; an item the second order lacks gets nothing from it; ties keep the first order", () => {
    // d: 1/64 + 1/61, c: 1/63 + 1/62, a: 1/61, b: 1/62.
    expect(fuse(["a", "b", "c", "d"], ["d", "c"])).toEqual(["d", "c", "a", "b"]);
    // a and b trade places: the sums are equal, and the first order (the engine's) stands.
    expect(fuse(["a", "b"], ["b", "a"])).toEqual(["a", "b"]);
    expect(fuse(["a", "b", "c"], [])).toEqual(["a", "b", "c"]);
    // The list is the first order's: what only the second names is not added.
    expect(fuse(["a"], ["z", "a"])).toEqual(["a"]);
    // The constant is the research's: with 0 in its place the second order's first would beat the first order's second by more.
    expect(fuse(["a", "b", "c"], ["c"])).toEqual(["c", "a", "b"]);
  });
});
