// The two trivial algorithms (009 AC-7, AC-8, AC-9, AC-20): a three-step walk with a popularity
// penalty for releases, a two-step walk with a size discount for fans, on a synthetic graph.
import { describe, expect, it } from "vitest";
import { build, generate, rankStories, type Snapshot } from "./model";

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
const base = { what: "both" as const, taste: 0 as const, seed: "all" as const };

describe("releases: the three-step walk (AC-7)", () => {
  it("scores the worked example: X first from two neighbours who own two of yours, Y and Z tied, f4's items unreachable", () => {
    const r = generate(graph(), base, { now: NOW, seed: 1 });
    expect(r.releases.map((x) => x.key).slice(0, 3)).toEqual(["aX", "aY", "aZ"]);
    expect(r.releases[0]).toMatchObject({ key: "aX", neighbours: 2, shared: 2 });
    // 010: the scores are the band model's (closeness sums plus the walk's bonus); the order the walk gave holds, X above the tie.
    expect(r.releases[0]!.score).toBeGreaterThan(r.releases[1]!.score);
    expect(r.releases[1]!.score).toBeGreaterThan(r.releases[2]!.score); // the walk tied Y and Z; closeness ranks f2, who shares both bands, above f3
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
    expect(r.releases[1]!.score).toBeGreaterThan(r.releases[2]!.score); // 010: Z behind Y still, the wished B at half weight in the profile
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
    expect(r.fans[0]!.score).toBeGreaterThan(r.fans[1]!.score); // 010: closeness, f2 shares both bands
    expect(r.fans[1]!.score).toBeCloseTo(r.fans[2]!.score, 6);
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

// 010: the band model on a named synthetic graph. Bands: 10 (yours, a1 a2), 20 (yours, a3), 30 (fans 1 and 2 buy from it),
// 40 (every fan buys from it), 50 (fan 3 alone). Fans: 1 close (owns a1, a2), 2 close (owns a1), 3 distant (nothing of yours).
describe("010: the band model", () => {
  const bitem = (key: string, bandId: number, supporters = 1) => ({ key, type: "a" as const, id: Number(key.slice(1)), bandId, artId: 1, title: key, artist: `Band ${bandId}`, supporters });
  const band = (id: number, keys: string[], name = `Band ${id}`, kind: "artist" | "label" = "artist") => ({ id, name, kind, releases: keys.map((key, i) => ({ key, releasedAt: NOW - i * 86_400_000 })) });
  function bands(over: Partial<Snapshot> = {}): Snapshot {
    return {
      fanId: 9, owned: ["a1", "a2", "a3"], purchasedAt: { a1: NOW, a2: NOW, a3: NOW }, wished: [], followed: [], negatives: { items: [], fans: [] },
      buyers: { a1: [1, 2], a2: [1], a3: [] },
      fans: [
        { fanId: 1, slug: "one", items: [{ key: "a1", month: 202609 }, { key: "a2", month: 202609 }, { key: "a31", month: 202609 }, { key: "a41", month: 202609 }], total: 10 },
        { fanId: 2, slug: "two", items: [{ key: "a1", month: 202609 }, { key: "a32", month: 202609 }, { key: "a42", month: 202609 }], total: 10 },
        { fanId: 3, slug: "three", items: [{ key: "a51", month: 202609 }, { key: "a43", month: 202609 }], total: 10 },
      ],
      items: Object.fromEntries([["a1", bitem("a1", 10)], ["a2", bitem("a2", 10)], ["a3", bitem("a3", 20)], ["a31", bitem("a31", 30)], ["a32", bitem("a32", 30)], ["a41", bitem("a41", 40, 50)], ["a42", bitem("a42", 40, 50)], ["a43", bitem("a43", 40, 50)], ["a51", bitem("a51", 50)], ["a11", bitem("a11", 10)], ["a33", bitem("a33", 30)], ["a34", bitem("a34", 30)], ["a35", bitem("a35", 30)], ["a36", bitem("a36", 30)]]),
      bandIds: { a1: 10, a2: 10, a3: 20 }, labels: {}, tags: {}, bands: { 10: band(10, ["a11", "a1", "a2"]), 30: band(30, ["a33", "a34", "a35", "a36", "a31", "a32"]) }, followedBands: [],
      ...over,
    };
  }
  it("M2: a band bought by close fans outranks one bought by a distant fan, and a band everyone buys from is discounted by that count; Taste strengthens the discount", () => {
    const { neighbourBands } = generate(bands(), base, { now: NOW, seed: 1 });
    expect(neighbourBands.length).toBeLessThanOrEqual(200); // bounded for the message
    const order = neighbourBands.map((b) => b.bandId);
    expect(order.indexOf(30)).toBeLessThan(order.indexOf(50));
    expect(order.indexOf(30)).toBeLessThan(order.indexOf(40));
    const balanced = generate(bands(), { ...base, taste: 1 }, { now: NOW, seed: 1 }).neighbourBands;
    const w = (list: typeof balanced, id: number) => list.find((b) => b.bandId === id)!.weight;
    expect(w(balanced, 40) / w(balanced, 30)).toBeLessThan(w(neighbourBands, 40) / w(neighbourBands, 30));
  });
  it("M3: candidates come from fan pages and cached discographies, owned and negatives excluded, scored by band then label and tags, the walk as a bonus only where item neighbours exist, ties by key", () => {
    const r = generate(bands({ negatives: { items: ["a36"], fans: [] } }), base, { now: NOW, seed: 1 });
    const keys = r.releases.map((x) => x.key);
    expect(keys).not.toContain("a1"); expect(keys).not.toContain("a36");
    expect(keys).toContain("a11"); // from band 10's discography, your own band
    expect(keys).toContain("a33"); // from band 30's discography, a neighbour
    // a31 and a32 are on band 30 and were bought by close fans: the walk bonus lifts them above a33 (discography only)
    expect(keys.indexOf("a31")).toBeLessThan(keys.indexOf("a33"));
    // ties among band 30's discography-only releases break by key
    const disc = ["a33", "a34", "a35"].map((k) => keys.indexOf(k));
    expect(disc).toEqual([...disc].sort((a, b) => a - b));
  });
  it("2026-09-15: a band the person owns many records from counts by the log of that count, not the count, so its back catalogue cannot flood the page", () => {
    // Band 10: sixteen owned records; band 20: one. Linear weights would put them 16:1 apart; the log keeps it near 4:1.
    const owned = [...Array.from({ length: 16 }, (_, i) => `a1${i}0`), "a3"];
    const s = bands({ owned, purchasedAt: {}, bandIds: Object.fromEntries(owned.map((k) => [k, k === "a3" ? 20 : 10])), buyers: {}, fans: [] });
    for (const k of owned) s.items[k] = bitem(k, k === "a3" ? 20 : 10);
    const w = (id: number) => generate(s, base, { now: NOW, seed: 1 }).neighbourBands.find((b) => b.bandId === id)!.weight;
    expect(w(10) / w(20)).toBeCloseTo(Math.log2(17), 3);
  });
  it("2026-09-15: the per-band cap holds on every page of twenty, not only the first", () => {
    const extra: Record<string, ReturnType<typeof band>> = { 30: band(30, Array.from({ length: 20 }, (_, i) => `a3${i + 3}`)), 50: band(50, Array.from({ length: 20 }, (_, i) => `a5${i + 2}`)) };
    // Eight neighbour bands with six releases each beside band 30's twenty: enough depth for three full pages under the caps.
    for (let b = 60; b < 68; b++) extra[b] = band(b, [1, 2, 3, 4, 5, 6].map((n) => `a${b}${n}`));
    const many = bands({ bands: extra, fans: [...bands().fans, { fanId: 4, slug: "four", items: Array.from({ length: 4 }, (_, i) => ({ key: `a${60 + i}1`, month: 202609 })), total: 10 }, { fanId: 5, slug: "five", items: Array.from({ length: 4 }, (_, i) => ({ key: `a${64 + i}1`, month: 202609 })), total: 10 }], buyers: { a1: [1, 2, 4, 5], a2: [1], a3: [] } });
    for (let i = 3; i < 23; i++) many.items[`a3${i}`] = bitem(`a3${i}`, 30);
    for (let b = 60; b < 68; b++) for (const n of [1, 2, 3, 4, 5, 6]) many.items[`a${b}${n}`] = bitem(`a${b}${n}`, b);
    const r = generate(many, base, { now: NOW, seed: 1 });
    // Two full pages with other bands still in supply; the third has run out of them and fills by score, as the rule says.
    for (const page of [0, 1]) {
      const perBand = new Map<number, number>();
      for (const x of r.releases.slice(page * 20, page * 20 + 20)) perBand.set(x.bandId!, (perBand.get(x.bandId!) ?? 0) + 1);
      expect(Math.max(...perBand.values()), `page ${page + 1}`).toBeLessThanOrEqual(3);
    }
    expect(r.releases.length).toBeGreaterThan(40);
  });
  it("2026-09-15: a release from a label's discography carries that label for the cap and the label term, so one label cannot own a page through twenty artists", () => {
    const keys = Array.from({ length: 20 }, (_, i) => `a7${i}`);
    // Beside it, band 30 with twenty releases of its own: two deep sources, so the page must share between them.
    const thirty = Array.from({ length: 20 }, (_, i) => `a3${i + 3}`);
    const s = bands({ bands: { 700: { id: 700, name: "Big Label", kind: "label", releases: keys.map((key, i) => ({ key, releasedAt: NOW - i })) }, 30: band(30, thirty) } });
    keys.forEach((k, i) => { s.items[k] = bitem(k, 1000 + i); });
    for (const k of thirty) s.items[k] = bitem(k, 30);
    // Fans 1 and 2 (close) own one release of the label each: the label is a neighbour, and its twenty releases are candidates.
    s.fans[0]!.items.push({ key: "a70", month: 202609 }); s.fans[1]!.items.push({ key: "a71", month: 202609 });
    const r = generate(s, base, { now: NOW, seed: 1 });
    const top = r.releases.slice(0, 20);
    // Three under the cap, then the fill shares the page between the two sources: never more than half of it for one label.
    expect(top.filter((x) => keys.includes(x.key)).length).toBeLessThanOrEqual(10);
    expect(top.filter((x) => keys.includes(x.key)).length).toBeGreaterThanOrEqual(3);
    expect(r.releases.find((x) => x.key === "a75")!.reason).toMatchObject({ form: "label", name: "Big Label" });
  });
  it("M4: no band, label or fan page over three in the top twenty when others exist; the fill is deterministic", () => {
    // Band 30 has twelve releases in the cache, bands 60 to 67 two each: enough candidates for the cap to bite.
    const extra: Record<string, ReturnType<typeof band>> = { 30: band(30, Array.from({ length: 12 }, (_, i) => `a3${i + 3}`)) };
    for (let b = 60; b < 68; b++) extra[b] = band(b, [`a${b}1`, `a${b}2`, `a${b}3`]);
    // Two close fans hold one release from each of the eight bands (four each, so the per-fan cap does not decide alone).
    const many = bands({ bands: extra, fans: [...bands().fans, { fanId: 4, slug: "four", items: Array.from({ length: 4 }, (_, i) => ({ key: `a${60 + i}1`, month: 202609 })), total: 10 }, { fanId: 5, slug: "five", items: Array.from({ length: 4 }, (_, i) => ({ key: `a${64 + i}1`, month: 202609 })), total: 10 }], buyers: { a1: [1, 2, 4, 5], a2: [1], a3: [] } });
    for (let i = 3; i < 15; i++) many.items[`a3${i}`] = bitem(`a3${i}`, 30);
    for (let b = 60; b < 68; b++) for (const n of [1, 2, 3]) many.items[`a${b}${n}`] = bitem(`a${b}${n}`, b);
    const r = generate(many, base, { now: NOW, seed: 1 });
    const top = r.releases.slice(0, 20);
    const perBand = new Map<number, number>();
    for (const x of top) perBand.set(x.bandId!, (perBand.get(x.bandId!) ?? 0) + 1);
    expect(Math.max(...perBand.values())).toBeLessThanOrEqual(3);
    expect(generate(many, base, { now: NOW, seed: 1 }).releases.map((x) => x.key)).toEqual(r.releases.map((x) => x.key));
  });
  it("M5: the reason names the source in order: the band with its fans, the label, the walk, the tags; a name bounded at 120", () => {
    const s = bands({ labels: { a51: 700, a1: 700 }, tags: { a43: ["dub"], a1: ["dub"] }, bands: { 30: band(30, ["a33"]), 700: band(700, ["a71"], "L".repeat(200), "label") } });
    s.items.a71 = bitem("a71", 88); s.labels!.a71 = 700;
    const r = generate(s, base, { now: NOW, seed: 1 });
    const by = (k: string) => r.releases.find((x) => x.key === k)!.reason!;
    const nameOf = (k: string) => (by(k) as { name: string }).name;
    expect(by("a33")).toEqual({ form: "band", name: "Band 30", fans: 2 });
    expect(by("a71")).toMatchObject({ form: "label", fans: 3 }); // fans 1 and 2 own a1 on label 700; fan 3's a51 is on it too, which makes them close
    expect(nameOf("a71").length).toBe(120);
    expect(by("a43")).toMatchObject({ form: "tags", items: 1 });
    // No band record and not your own band: nothing to name, so the walk form with the fans who bought that release.
    const walkOnly = generate(bands({ bands: {} }), base, { now: NOW, seed: 1 }).releases.find((x) => x.key === "a31")!.reason;
    expect(walkOnly).toEqual({ form: "walk", fans: 1 });
  });
  it("M6: fans rank by bag overlap discounted by collection size, with the labels and bands shared; a fan with neither is not a candidate", () => {
    const r = generate(bands({ labels: { a1: 700, a31: 700 } }), base, { now: NOW, seed: 1 });
    expect(r.fans.map((f) => f.fanId)).toEqual([1, 2]);
    expect(r.fans[0]).toMatchObject({ fanId: 1, bands: 1, labels: 1 });
    expect(r.fans[1]).toMatchObject({ fanId: 2, bands: 1, labels: 1 }); // a1 is on label 700 too
  });
  it("M7: the hold-out leaves a whole band out: every item of the held purchase's band and label leaves the profile for the score pass, for both models on one sample; the sample is not in the result", () => {
    const owned = Array.from({ length: 10 }, (_, i) => `a9${i}`);
    const s = bands({ owned, purchasedAt: Object.fromEntries(owned.map((k) => [k, NOW])), bandIds: Object.fromEntries(owned.map((k, i) => [k, 900 + (i % 2)])), buyers: Object.fromEntries(owned.map((k) => [k, [1]])) });
    for (const k of owned) s.items[k] = bitem(k, 900 + (Number(k.slice(2)) % 2));
    const r = generate(s, base, { now: NOW, seed: 1 });
    expect(r.score).toEqual({ heldOut: 1, recovered: 0, k: 100, walk: { heldOut: 1, recovered: expect.any(Number), k: 100 } });
    expect(JSON.stringify(r.score)).not.toMatch(/a9\d/);
    // The label half: two held purchases on different bands but one label take every item of that label out of the profile too.
    const l = bands({ owned, purchasedAt: Object.fromEntries(owned.map((k) => [k, NOW])), bandIds: Object.fromEntries(owned.map((k, i) => [k, 900 + i])), labels: Object.fromEntries(owned.map((k) => [k, 7000])), buyers: Object.fromEntries(owned.map((k) => [k, [1]])) });
    for (const k of owned) l.items[k] = bitem(k, 900 + Number(k.slice(2)));
    expect(generate(l, base, { now: NOW, seed: 1 }).score).toMatchObject({ heldOut: 1, recovered: 0 });
  });
  it("M9: an album and one of its tracks, same band and same art, are one card: the track goes and the album takes the better score (2026-10-07: the same art twice on the page)", () => {
    const s = bands();
    s.fans[0]!.items.push({ key: "t310", month: 202609 }, { key: "a310", month: 202609 });
    s.items.t310 = { ...bitem("t310", 30), type: "t", artId: 7 }; s.items.a310 = { ...bitem("a310", 30), artId: 7 };
    s.items.t320 = { ...bitem("t320", 30), type: "t", artId: 8 }; s.fans[0]!.items.push({ key: "t320", month: 202609 }); // a track with no album in the list stays
    const r = generate(s, base, { now: NOW, seed: 1 });
    const keys = r.releases.map((x) => x.key);
    expect(keys).toContain("a310"); expect(keys).not.toContain("t310"); expect(keys).toContain("t320");
    const track = generate({ ...s, items: { ...s.items, a310: undefined as never } }, base, { now: NOW, seed: 1 }).releases.find((x) => x.key === "t310");
    expect(r.releases.find((x) => x.key === "a310")!.score).toBeGreaterThanOrEqual(track?.score ?? 0);
  });
  it("M8: a sparse collection (ten items, no shared item with any fan, one cached discography) still yields recommendations with reasons", () => {
    const owned = Array.from({ length: 10 }, (_, i) => `a8${i}`);
    const s = bands({ owned, purchasedAt: {}, bandIds: Object.fromEntries(owned.map((k) => [k, 80])), buyers: {}, fans: [], items: Object.fromEntries(owned.map((k) => [k, bitem(k, 80)])), bands: { 80: band(80, Array.from({ length: 20 }, (_, i) => `a8${i + 10}`)) } });
    for (let i = 10; i < 30; i++) s.items[`a8${i}`] = bitem(`a8${i}`, 80);
    const r = generate(s, base, { now: NOW, seed: 1 });
    expect(r.releases.length).toBeGreaterThan(0);
    expect(r.releases.every((x) => x.reason?.form === "band" && (x.reason as { name: string }).name === "Band 80")).toBe(true);
    expect(generate({ ...s, bands: {} }, base, { now: NOW, seed: 1 }).releases.length).toBe(0);
  });
});

