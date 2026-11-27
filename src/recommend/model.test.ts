// The sources (012): Albums and Labels from the learned models, Fans by 010's closeness, slice 0 by 009's walk,
// on synthetic graphs. The learned models' own tests are in learned.test.ts.
import { describe, expect, it } from "vitest";
import { build, rankStories, similar, trackBuyers, variety, type Snapshot } from "./model";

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

describe("014: the served lists", () => {
  it("trackBuyers: per album, its tracks with the fans in the graph who bought them on their own, most first, the person never counted, five at most", () => {
    const s: Snapshot = {
      fanId: 9, owned: ["t3"], purchasedAt: {}, wished: [], followed: [], negatives: { items: [], fans: [] },
      items: { t1: { key: "t1", type: "t", id: 1, bandId: 5, artId: 1, supporters: 0, albumId: 50 }, t2: { key: "t2", type: "t", id: 2, bandId: 5, artId: 1, supporters: 0, albumId: 50 }, t3: { key: "t3", type: "t", id: 3, bandId: 5, artId: 1, supporters: 0, albumId: 50 } },
      buyers: { t2: [11, 12, 9] },
      fans: [{ fanId: 11, items: [{ key: "t2", month: 202609 }, { key: "t1", month: 202609 }] }, { fanId: 13, items: [{ key: "t1", month: 202609 }, { key: "t3", month: 202609 }] }, { fanId: 9, items: [{ key: "t3", month: 202609 }] }],
    };
    expect(trackBuyers(s, ["a50", "a60"])).toEqual(new Map([["a50", [[1, 2], [2, 2], [3, 1]]]]));
  });
});

describe("019 Like this: the walk from one seed", () => {
  // Seed aS (band 50, label 70). f1: aS, aX. f2: aS, aX, t901 (a track of a89). f3: aS, aO, aZ (aZ: band 50). f4 to f6: aP, popular. f1 also aP.
  const it_ = (key: string, bandId: number, extra: Record<string, number> = {}) => ({ key, type: key[0] as "a" | "t", id: Number(key.slice(2)) || key.charCodeAt(1), bandId, artId: 1, supporters: 1, ...extra });
  const items = { aS: it_("aS", 50, { labelId: 70 }), aX: it_("aX", 51, { labelId: 70 }), a89: { ...it_("a89", 52), id: 89 }, t901: { ...it_("t901", 52), id: 901, albumId: 89 }, aZ: it_("aZ", 50), aO: it_("aO", 53), aP: it_("aP", 54) };
  const page = (...keys: string[]) => keys.map((key) => ({ key, month: 202609 }));
  const snap = (over: Partial<Snapshot> = {}): Snapshot => ({
    fanId: 9, owned: ["aO"], purchasedAt: { aO: NOW }, wished: ["aX"], followed: [], negatives: { items: [], fans: [] }, buyers: {},
    fans: [{ fanId: 1, items: page("aS", "aX", "aP") }, { fanId: 2, items: page("aS", "aX", "t901") }, { fanId: 3, items: page("aS", "aO", "aZ") }, ...[4, 5, 6].map((fanId) => ({ fanId, items: page("aP") }))],
    items, ...over,
  });
  const release = { kind: "release" as const, key: "aS", bandId: 50, title: "S", artist: "B" };

  it("a release seed: its co-buyers' albums by the walk, the seed and owned out, wishlisted kept, the seed's own band kept, reached fans counted", () => {
    const r = similar(snap(), release);
    const keys = r.releases.map((x) => x.key);
    expect(keys[0]).toBe("aX");
    expect(keys).toEqual(expect.arrayContaining(["aX", "a89", "aZ", "aP"]));
    expect(keys).not.toContain("aS"); expect(keys).not.toContain("aO");
    expect(r.releases[0]).toMatchObject({ key: "aX", fans: 2, bandId: 51 });
    expect(r.graph.fans).toBeGreaterThan(0);
  });
  it("divides by popularity: aP, bought by four fans, ranks below aZ, reached by the same one fan", () => {
    const keys = similar(snap(), release).releases.map((x) => x.key);
    expect(keys.indexOf("aZ")).toBeLessThan(keys.indexOf("aP"));
  });
  it("a track of an album folds into the album, and carries the album's tracks by their own buyers for the lead track", () => {
    const y = similar(snap(), release).releases.find((x) => x.key === "a89");
    expect(y?.trackBuyers).toEqual([[901, 1]]);
    expect(similar(snap(), { ...release, key: "t901" }).releases.map((x) => x.key)).toContain("aS");
  });
  it("leaves out Not for me", () => {
    expect(similar(snap({ negatives: { items: ["a89"], fans: [] } }), release).releases.map((x) => x.key)).not.toContain("a89");
  });
  it("an artist seed starts from its albums and leaves the band out; a label seed leaves the label out", () => {
    const band = similar(snap(), { kind: "band", key: null, bandId: 50, title: "B", artist: "B" }).releases.map((x) => x.key);
    expect(band).not.toContain("aS"); expect(band).not.toContain("aZ"); expect(band).toContain("aX");
    const label = similar(snap(), { kind: "label", key: null, bandId: 70, title: "L", artist: "L" }).releases.map((x) => x.key);
    expect(label).not.toContain("aS"); expect(label).not.toContain("aX"); expect(label).toContain("a89");
  });
  it("a seed the graph does not hold, or one nobody else bought, answers an empty list", () => {
    expect(similar(snap(), { ...release, key: "a999" }).releases).toEqual([]);
    expect(similar(snap({ fans: [{ fanId: 1, items: page("aS") }] }), release).releases).toEqual([]);
  });
});
