// The two trivial algorithms (009 AC-7, AC-8, AC-9, AC-20): a three-step walk with a popularity
// penalty for releases, a two-step walk with a size discount for fans, on a synthetic graph.
import { describe, expect, it } from "vitest";
import { build, generate, rankStories, type Snapshot } from "./model";

const NOW = Date.UTC(2026, 8, 10);
const item = (key: string, supporters: number) => ({ key, type: "a" as const, id: Number(key.slice(1)), bandId: 1, artId: 1, title: key, artist: "x", supporters });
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
const base = { what: "both" as const, taste: 0 as const, seed: "all" as const };

describe("releases: the three-step walk (AC-7)", () => {
  it("scores the worked example: X first from two neighbours who own two of yours, Y and Z tied, f4's items unreachable", () => {
    const r = generate(graph(), base, { now: NOW, seed: 1 });
    expect(r.releases.map((x) => x.key).slice(0, 3)).toEqual(["aX", "aY", "aZ"]);
    expect(r.releases[0]).toMatchObject({ key: "aX", neighbours: 2, shared: 2 });
    expect(r.releases[0]!.score).toBeCloseTo(0.25, 6);
    expect(r.releases[1]!.score).toBeCloseTo(0.125, 6);
    expect(r.releases[2]!.score).toBeCloseTo(0.125, 6);
    expect(r.releases.map((x) => x.key)).not.toContain("aQ");
    expect(r.releases.map((x) => x.key)).not.toContain("aA");
  });
  it("Taste: the mean supporters count of the list is non-increasing from Familiar to Adventurous, and a hit falls behind rare records at Adventurous", () => {
    const g = graph({ items: { ...graph().items, aX: item("aX", 4_495) } });
    const means = [0, 1, 2].map((taste) => { const r = generate(g, { ...base, taste: taste as 0 | 1 | 2 }, { now: NOW, seed: 1 }); return r.releases.reduce((a, x) => a + g.items[x.key]!.supporters, 0) / r.releases.length; });
    expect(means[0]).toBeGreaterThanOrEqual(means[1]!);
    expect(means[1]).toBeGreaterThanOrEqual(means[2]!);
    expect(generate(g, base, { now: NOW, seed: 1 }).releases[0]!.key).toBe("aX");
    expect(generate(g, { ...base, taste: 2 }, { now: NOW, seed: 1 }).releases[0]!.key).not.toBe("aX");
  });
  it("excludes owned, wished and Not for me; Seed 90d keeps only recent purchases as seeds and only what neighbours bought in that window; 30d narrows both", () => {
    expect(generate(graph({ wished: ["aX"] }), base, { now: NOW, seed: 1 }).releases.map((x) => x.key)).not.toContain("aX");
    expect(generate(graph({ negatives: { items: ["aX"], fans: [] } }), base, { now: NOW, seed: 1 }).releases.map((x) => x.key)).not.toContain("aX");
    // Seed 90d: only A is recent, so only A's buyers (f1, f2) walk; and Y (bought by f2 in May) is outside the window, so X alone remains.
    expect(generate(graph(), { ...base, seed: "90d" }, { now: NOW, seed: 1 }).releases.map((x) => x.key)).toEqual(["aX"]);
    // Seed 30d: still A alone (10 days old); X was bought by f1 this month, so it stays.
    expect(generate(graph(), { ...base, seed: "30d" }, { now: NOW, seed: 1 }).releases.map((x) => x.key)).toEqual(["aX"]);
  });
  it("the wishlist seeds the walk at half weight (the person's call, 2026-09-10): with B only wished, Z falls behind Y", () => {
    const r = generate(graph({ owned: ["aA"], wished: ["aB"] }), base, { now: NOW, seed: 1 });
    expect(r.releases.map((x) => x.key)).toEqual(["aX", "aY", "aZ"]);
    expect(r.releases[0]!.score).toBeCloseTo(1 / 3 / 2 + 0.5 / 4, 6);
    expect(r.releases[1]!.score).toBeGreaterThan(r.releases[2]!.score);
    expect(r.releases[0]).toMatchObject({ neighbours: 2, shared: 2 });
    expect(r.fans[0]).toMatchObject({ fanId: 2, shared: 2 });
  });
  it("caps the lists at two hundred releases and a hundred fans, and a fan carries its page items", () => {
    const r = generate(graph(), base, { now: NOW, seed: 1 });
    expect(r.releases.length).toBeLessThanOrEqual(200);
    expect(r.fans.length).toBeLessThanOrEqual(100);
    expect(r.fans[0]!.items).toEqual(["aX", "aY"]);
  });
});

describe("fans: the two-step walk with a size discount (AC-8)", () => {
  it("ranks f2 first (shares both), f1 and f3 tied, f4 unreachable, and reports shared and unowned counts", () => {
    const r = generate(graph(), base, { now: NOW, seed: 1 });
    expect(r.fans.map((f) => f.fanId)).toEqual([2, 1, 3]);
    expect(r.fans[0]).toMatchObject({ fanId: 2, slug: "two", shared: 2, unowned: 2 });
    expect(r.fans[0]!.score).toBeCloseTo(0.25, 6);
    expect(r.fans[1]!.score).toBeCloseTo(0.25 / Math.SQRT2, 6);
  });
  it("two large collections with few shared items rank below two small ones with the same overlap", () => {
    const big = graph({ fans: [...graph().fans.filter((f) => f.fanId !== 2), { fanId: 2, slug: "two", items: Array.from({ length: 398 }, (_, i) => ({ key: `aBig${i}`, month: 202601 })).concat([{ key: "aX", month: 202606 }, { key: "aY", month: 202605 }]) }] });
    expect(generate(big, base, { now: NOW, seed: 1 }).fans.map((f) => f.fanId)).toEqual([1, 3, 2]);
  });
  it("excludes fans already followed, Not for me and yourself", () => {
    expect(generate(graph({ followed: [2] }), base, { now: NOW, seed: 1 }).fans.map((f) => f.fanId)).toEqual([1, 3]);
    expect(generate(graph({ negatives: { items: [], fans: [1] } }), base, { now: NOW, seed: 1 }).fans.map((f) => f.fanId)).toEqual([2, 3]);
    expect(generate(graph({ fanId: 2 }), base, { now: NOW, seed: 1 }).fans.map((f) => f.fanId)).toEqual([1, 3]);
  });
});

describe("the held-out score (AC-9)", () => {
  it("is deterministic for a seed, reports the sample and k, never names the held-out items, and is null under two seeds", () => {
    const owned = Array.from({ length: 50 }, (_, i) => `aS${i}`);
    const fans = Array.from({ length: 30 }, (_, f) => ({ fanId: 100 + f, slug: `f${f}`, items: owned.filter((_, i) => (i + f) % 3 === 0).map((key) => ({ key, month: 202608 })) }));
    const buyers: Record<string, number[]> = {}; for (const f of fans) for (const it of f.items) (buyers[it.key] ??= []).push(f.fanId);
    const items = Object.fromEntries(owned.map((k) => [k, item(k, 5)]));
    const g = graph({ owned, purchasedAt: {}, fans, buyers, items });
    const a = generate(g, base, { now: NOW, seed: 7 }), b = generate(g, base, { now: NOW, seed: 7 });
    expect(a.score).toEqual(b.score);
    expect(a.score).toMatchObject({ heldOut: 5, k: 100 });
    expect(a.score!.recovered).toBeGreaterThan(0);
    expect(JSON.stringify(a.score)).not.toMatch(/aS/);
    expect(generate(graph({ owned: ["aA"] }), base, { now: NOW, seed: 1 }).score).toBeNull();
  });
});

describe("slice 0: ranking loaded stories (AC-20)", () => {
  it("orders story keys by the walk's score with unknown keys last in their given order, and carries the reason", () => {
    const r = rankStories(["aQ", "aZ", "aX", "aNew"], graph());
    expect(r.order).toEqual(["aX", "aZ", "aQ", "aNew"]);
    expect(r.reasons.get("aX")).toEqual({ neighbours: 2, shared: 2 });
    expect(r.reasons.has("aNew")).toBe(false);
  });
});

describe("the graph summary", () => {
  it("counts fans and items", () => {
    expect(generate(graph(), base, { now: NOW, seed: 1 }).graph).toEqual({ fans: 4, items: 13 });  // 13 items known, the two buyer-list keys among them
  });
  it("the graph keeps only fans who can carry mass: those with a page, or seen in two or more buyer lists; a buyer of one item alone is not allocated (2026-09-14: 300 000 such fans crashed the extension process)", () => {
    const items: Record<string, { key: string; type: "a"; id: number; bandId: number; artId: number; title: string; artist: string; supporters: number }> = {};
    for (const k of ["a1", "a2", "a3"]) items[k] = { key: k, type: "a", id: 1, bandId: 1, artId: 1, title: "t", artist: "a", supporters: 5 };
    const s = { fanId: 9, owned: ["a1", "a2"], purchasedAt: {}, wished: [], followed: [], negatives: { items: [], fans: [] },
      buyers: { a1: [101, 102, 103], a2: [102, 104] }, fans: [{ fanId: 104, items: [{ key: "a3", month: null }] }], items };
    const g = build(s as never);
    expect([...g.fanIndex.keys()].sort()).toEqual([102, 104]);
    // The walk still normalises by the list's full length, so the dropped buyers keep their share of the mass out of the reached ones.
    const r = generate(s as never, { what: "releases", taste: 0, seed: "all" }, { now: 0, seed: 1 });
    expect(r.releases.map((x) => x.key)).toEqual(["a3"]);
  });
  it("popularity reads a filtered list's full count from buyerCounts, so the taste discount is unchanged by the trimming (2026-09-14)", () => {
    const items: Record<string, { key: string; type: "a"; id: number; bandId: number; artId: number; title: string; artist: string; supporters: number }> = {};
    for (const k of ["a1", "a2", "a3"]) items[k] = { key: k, type: "a", id: 1, bandId: 1, artId: 1, title: "t", artist: "a", supporters: 0 };
    const base = { fanId: 9, owned: ["a1"], purchasedAt: {}, wished: [], followed: [], negatives: { items: [], fans: [] }, items,
      fans: [{ fanId: 102, items: [{ key: "a2", month: null }, { key: "a3", month: null }] }] };
    // Both candidates reached through fan 102 with the same mass; a3 is far more popular by its full count, so under taste 2 it ranks below a2.
    const s = { ...base, buyers: { a1: [102], a2: [102], a3: [102] }, buyerCounts: { a2: 1000 } };
    const r = generate(s as never, { what: "releases", taste: 2, seed: "all" }, { now: 0, seed: 1 });
    expect(r.releases.map((x) => x.key)).toEqual(["a3", "a2"]);
    const flat = generate({ ...base, buyers: { a1: [102], a2: [102], a3: [102] } } as never, { what: "releases", taste: 2, seed: "all" }, { now: 0, seed: 1 });
    expect(flat.releases.map((x) => x.score)[0]).toBe(flat.releases.map((x) => x.score)[1]);
  });
});
