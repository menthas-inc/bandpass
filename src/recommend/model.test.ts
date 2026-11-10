// The sources (012): Albums and Labels from the learned models, Fans by 010's closeness, slice 0 by 009's walk,
// on synthetic graphs. The learned models' own tests are in learned.test.ts.
import { describe, expect, it } from "vitest";
import { build, coinSlots, generate, rankStories, rng, similar, trackBuyers, variety, type Snapshot } from "./model";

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
const base = { what: "fans" as const, taste: 0 as const, seed: "all" as const };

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
  it("M6: fans rank by bag overlap discounted by collection size, with the labels and bands shared; a fan with neither is not a candidate", () => {
    const r = generate(bands({ labels: { a1: 700, a31: 700 } }), base, { now: NOW, seed: 1 });
    expect(r.fans.map((f) => f.fanId)).toEqual([1, 2]);
    expect(r.fans[0]).toMatchObject({ fanId: 1, bands: 1, labels: 1 });
    expect(r.fans[1]).toMatchObject({ fanId: 2, bands: 1, labels: 1 }); // a1 is on label 700 too
  });
});

const DAY = 86_400_000;
// 012: Albums, Labels and Fans as three sources. A small planted world: two genres, six bands each, four albums per band,
// one label per two bands; each fan buys from one genre, mostly from two of its bands.
function world(): Snapshot {
  let seed = 5; const rnd = () => { seed = (seed * 1103515245 + 12345) >>> 0; return seed / 4294967296; };
  const items: Snapshot["items"] = {};
  for (let g = 0; g < 2; g++) for (let b = 0; b < 6; b++) for (let a = 0; a < 4; a++) { const id = 100 + g * 100 + b * 10 + a; items[`a${id}`] = { key: `a${id}`, type: "a", id, bandId: 1000 + g * 10 + b, artId: id, supporters: 1 + Math.floor(rnd() * 40), labelId: 7000 + g * 10 + b, genreId: g + 1 }; }
  const pick = (g: number, bands: number[]) => `a${100 + g * 100 + (rnd() < 0.8 ? bands[Math.floor(rnd() * 2)]! : Math.floor(rnd() * 6)) * 10 + Math.floor(rnd() * 4)}`;
  const fans = Array.from({ length: 300 }, (_, i) => { const g = i % 2; const bands = [Math.floor(rnd() * 6), Math.floor(rnd() * 6)]; const keys = new Set<string>(); while (keys.size < 12) keys.add(pick(g, bands)); return { fanId: 5_000 + i, items: [...keys].map((key) => ({ key, month: 202609 })) }; });
  const owned = ["a100", "a101", "a110", "a111", "a102", "a112"];
  return { fanId: 9, owned, purchasedAt: Object.fromEntries(owned.map((k, i) => [k, NOW - (i < 3 ? 5 : 200) * DAY])), wished: [], followed: [], negatives: { items: [], fans: [] }, buyers: {}, fans, items };
}
describe("012: three sources", () => {

  it("Albums: the learned order with a reason on every card, nothing owned, the score of the test fans; no fans", () => {
    const s = world();
    const r = generate(s, { what: "albums", taste: 1, seed: "all" }, { now: NOW, seed: 1 });
    expect(r.fans).toEqual([]);
    // Fans buy within one genre, so the walk reaches the person's genre: its 24 albums less the six owned.
    expect(r.releases.length).toBe(18);
    expect(r.releases.some((x) => s.owned.includes(x.key))).toBe(false);
    expect(r.releases.every((x) => x.reason)).toBe(true);
    expect(r.score).toMatchObject({ model: "albums" });
    expect(r.score!.test.cases).toBeGreaterThan(20);
    // The person's genre first.
    expect(r.releases.slice(0, 10).filter((x) => s.items[x.key]!.genreId === 1).length).toBeGreaterThanOrEqual(8);
  });
  it("variety: no band or label over three in a page of twenty while others remain; what a page turns away leads the next", () => {
    const one = Array.from({ length: 30 }, (_, i) => ({ key: `a${i}`, score: 100 - i, band: 1, label: 0 }));
    const rest = Array.from({ length: 30 }, (_, i) => ({ key: `b${i}`, score: 50 - i, band: 10 + (i % 10), label: i % 2 ? 77 : 0 }));
    const out = variety([...one, ...rest], 40);
    const first = out.slice(0, 20);
    expect(first.filter((x) => x.band === 1).length).toBe(3);
    expect(first.filter((x) => x.label === 77).length).toBe(3);
    expect(out[20]!.band).toBe(1);
  });
  it("Labels: the learned label order, three of each label's albums you do not own at most, each reading \"on <label>\"; the labels model's score", () => {
    const s = world();
    const r = generate(s, { what: "labels", taste: 1, seed: "all" }, { now: NOW, seed: 1 });
    expect(r.score).toMatchObject({ model: "labels" });
    expect(r.releases.every((x) => x.reason?.form === "label")).toBe(true);
    const per = new Map<number, number>(); for (const x of r.releases) { const l = s.items[x.key]!.labelId!; per.set(l, (per.get(l) ?? 0) + 1); }
    expect(Math.max(...per.values())).toBeLessThanOrEqual(3);
    expect(r.releases.some((x) => s.owned.includes(x.key))).toBe(false);
    expect(s.items[r.releases[0]!.key]!.genreId).toBe(1);
  });
  it("Fans: the fans list alone, no releases and no score", () => {
    const r = generate(world(), { what: "fans", taste: 1, seed: "all" }, { now: NOW, seed: 1 });
    expect(r.releases).toEqual([]);
    expect(r.score).toBeNull();
  });
  it("a track and its album are one card: the album's key, drawn by the track when the album itself was never seen", () => {
    const s = world();
    // Every fan who bought a131 bought it as a track of album 131 never seen as an item.
    for (const f of s.fans) f.items = f.items.map((i) => (i.key === "a131" ? { ...i, key: "t9131" } : i));
    s.items.t9131 = { ...s.items.a131!, key: "t9131", type: "t", id: 9131, albumId: 131 };
    delete s.items.a131;
    const r = generate(s, { what: "albums", taste: 1, seed: "all" }, { now: NOW, seed: 1 });
    const card = r.releases.find((x) => x.key === "a131");
    expect(r.releases.some((x) => x.key === "t9131")).toBe(false);
    if (card) expect(card.via).toBe("t9131");
  });
});

describe("014: the served lists", () => {
  const x = (key: string) => ({ key, score: 0, band: 0, label: 0 });
  it("coinSlots: one position a page where 012 and the fused order disagree, a fair coin between the two albums there; none where they agree or 012's album is already listed", () => {
    const fused = Array.from({ length: 45 }, (_, i) => x(`a${i}`));
    // Page 1: 012 differs at 3 and 7 (a100, a101); page 2: differs only where its album is already listed; page 3: agrees.
    const own = fused.map((f, i) => (i === 3 ? x("a100") : i === 7 ? x("a101") : i === 25 ? x("a2") : f));
    const seen = { shown012: 0, shownFused: 0 };
    for (let seed = 1; seed <= 400; seed++) {
      const { list, slots } = coinSlots(fused, own, rng(seed));
      expect(slots.length).toBe(1);
      const s = slots[0]!;
      expect([3, 7]).toContain(s.pos);
      expect(list[s.pos]!.key).toBe(s.shown);
      expect(new Set([s.shown, s.other])).toEqual(new Set([fused[s.pos]!.key, own[s.pos]!.key]));
      expect(s.coin === 1 ? s.shown : s.other).toBe(own[s.pos]!.key);
      expect(list.filter((y, i) => i !== s.pos && y.key !== fused[i]!.key)).toEqual([]);
      if (s.coin === 1) seen.shown012++; else seen.shownFused++;
    }
    expect(seen.shown012).toBeGreaterThan(150);
    expect(seen.shownFused).toBeGreaterThan(150);
    expect(coinSlots(fused, own, rng(7))).toEqual(coinSlots(fused, own, rng(7)));
  });
  it("trackBuyers: per album, its tracks with the fans in the graph who bought them on their own, most first, the person never counted, five at most", () => {
    const s: Snapshot = {
      fanId: 9, owned: ["t3"], purchasedAt: {}, wished: [], followed: [], negatives: { items: [], fans: [] },
      items: { t1: { key: "t1", type: "t", id: 1, bandId: 5, artId: 1, supporters: 0, albumId: 50 }, t2: { key: "t2", type: "t", id: 2, bandId: 5, artId: 1, supporters: 0, albumId: 50 }, t3: { key: "t3", type: "t", id: 3, bandId: 5, artId: 1, supporters: 0, albumId: 50 } },
      buyers: { t2: [11, 12, 9] },
      fans: [{ fanId: 11, items: [{ key: "t2", month: 202609 }, { key: "t1", month: 202609 }] }, { fanId: 13, items: [{ key: "t1", month: 202609 }, { key: "t3", month: 202609 }] }, { fanId: 9, items: [{ key: "t3", month: 202609 }] }],
    };
    expect(trackBuyers(s, ["a50", "a60"])).toEqual(new Map([["a50", [[1, 2], [2, 2], [3, 1]]]]));
  });
  it("Albums: the fused order with its coin slots, a New to me list with no album of the person's bands, and each card's track buyers", () => {
    const s = world();
    const r = generate(s, { what: "albums", taste: 1, seed: "all" }, { now: NOW, seed: 1 });
    expect(r.releases.length).toBeGreaterThan(0);
    expect(r.slots).toBeDefined();
    const myBands = new Set(s.owned.map((k) => s.items[k]!.bandId));
    expect(r.newToMe!.length).toBeGreaterThan(0);
    expect(r.newToMe!.some((x) => myBands.has(s.items[x.key]!.bandId))).toBe(false);
    expect(r.newToMe!.every((x) => x.reason?.form === "walk")).toBe(true);
    for (const sl of r.slots!) expect(r.releases[sl.pos]!.key).toBe(sl.shown);
    const again = generate(s, { what: "albums", taste: 1, seed: "all" }, { now: NOW, seed: 1 });
    expect(again.releases.map((x) => x.key)).toEqual(r.releases.map((x) => x.key));
  });
  it("Labels: no New to me list and no slots", () => {
    const r = generate(world(), { what: "labels", taste: 1, seed: "all" }, { now: NOW, seed: 1 });
    expect(r.newToMe).toBeUndefined();
    expect(r.slots).toBeUndefined();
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
