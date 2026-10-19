// 012: the learned models. The fold, the split by fan, the leakage guard, the features, the training,
// the score and the serving, on small hand-built graphs and one planted world.
import { describe, expect, it } from "vitest";
import type { Snapshot } from "./model";
import { buildGraph, fuse, learn, metrics, scratchFor, splitCases, walkFrom } from "./learned";

const NOW = 1_792_000_000_000;
const DAY = 86_400_000;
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

describe("L2: the split by fan and the leakage guard", () => {
  const many = empty({ fans: Array.from({ length: 500 }, (_, i) => fan(1000 + i, Array.from({ length: 10 }, (_, k) => `a${(i * 7 + k) % 300 + 1}`))) });
  it("a fixed hash puts about a fifth of the fans in test, the same fifth every time; targets are the newest fifth of the page, history the older rest; the person always trains", () => {
    const s = { ...many, owned: Array.from({ length: 20 }, (_, i) => `a${i + 1}`), purchasedAt: Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`a${i + 1}`, NOW - (i < 5 ? 10 : 200) * DAY])) };
    const g = buildGraph(s, "albums");
    const a = splitCases(g, "albums", NOW), b = splitCases(g, "albums", NOW);
    expect(a.test.map((c) => c.fan)).toEqual(b.test.map((c) => c.fan));
    expect(a.test.length).toBeGreaterThan(70); expect(a.test.length).toBeLessThan(130);
    const c = a.train.find((x) => x.fan !== g.self)!;
    const page = g.fanEnts[c.fan]!.slice(0, g.pageLen[c.fan]);
    expect(c.targets).toEqual(page.slice(0, 2));
    expect(c.history).toEqual(page.slice(2));
    const me = a.train.find((x) => x.fan === g.self)!;
    expect(me.targets.map((e) => g.ents[e]).sort()).toEqual(["a1", "a2", "a3", "a4", "a5"]);
    expect(a.test.some((x) => x.fan === g.self)).toBe(false);
  });
  it("a fan never reaches its own targets through itself: an album only it bought is unreachable from its history", () => {
    const s = empty({ fans: [fan(2, ["aT", "aH"]), fan(3, ["aH", "aX"])] });
    const g = buildGraph(s, "albums");
    const u = g.fanIndex.get(2)!;
    const w = walkFrom(g, [g.entIndex.get("aH")!], null, u, true);
    expect(w.p3[g.entIndex.get("aT")!]).toBe(0);
    expect(w.p3[g.entIndex.get("aX")!]).toBeGreaterThan(0);
  });
  it("on a world with no structure the test fans score at chance: nothing leaks a target into its own ranking", () => {
    let seed = 11; const rnd = () => { seed = (seed * 1103515245 + 12345) >>> 0; return seed / 4294967296; };
    const items = Object.fromEntries(Array.from({ length: 300 }, (_, i) => [`a${i + 1}`, item(`a${i + 1}`, { bandId: 1 + i, supporters: 10 })]));
    const fans = Array.from({ length: 400 }, (_, i) => { const keys = new Set<string>(); while (keys.size < 12) keys.add(`a${1 + Math.floor(rnd() * 300)}`); return fan(10_000 + i, [...keys]); });
    // Every fan also sits in the buyer lists of what they bought, targets included: the lists must not hand the targets back.
    const buyers: Record<string, number[]> = {}; for (const f of fans) for (const it of f.items) (buyers[it.key] ??= []).push(f.fanId);
    const r = learn(empty({ items, fans, buyers }), "albums", { now: NOW, taste: 1, seed: "all" });
    // About 290 candidates: chance at 20 is about 0.07.
    expect(r.score!.test.recall20).toBeLessThan(0.15);
  });
});

describe("L5: the score", () => {
  it("recall at 20 and 100 and nDCG at 20 over the full ranking; a target never reached is missed", () => {
    const ranking = ["x", "a", ...Array.from({ length: 47 }, (_, i) => `y${i}`), "b"];
    const m = metrics([{ ranked: ranking, targets: ["a", "b", "z"] }]);
    expect(m.recall20).toBeCloseTo(1 / 3);
    expect(m.recall100).toBeCloseTo(2 / 3);
    expect(m.reached).toBeCloseTo(2 / 3);
    const idcg = 1 + 1 / Math.log2(3) + 1 / Math.log2(4);
    expect(m.ndcg20).toBeCloseTo((1 / Math.log2(3)) / idcg);
    expect(m.cases).toBe(1);
  });
});

/** A planted world: four genres, ten bands each, five albums per band; a fan buys from one genre and mostly from three of its bands. */
function planted(): Snapshot {
  let seed = 7; const rnd = () => { seed = (seed * 1103515245 + 12345) >>> 0; return seed / 4294967296; };
  const items: Snapshot["items"] = {};
  for (let g = 0; g < 4; g++) for (let b = 0; b < 10; b++) for (let a = 0; a < 5; a++) { const id = 1 + g * 100 + b * 10 + a; items[`a${id}`] = item(`a${id}`, { bandId: 1000 + g * 10 + b, labelId: 5000 + g * 10 + b, genreId: g + 1, supporters: 5 + Math.floor(rnd() * 50) }); }
  const pick = (g: number, bands: number[]) => { const b = rnd() < 0.8 ? bands[Math.floor(rnd() * bands.length)]! : Math.floor(rnd() * 10); return `a${1 + g * 100 + b * 10 + Math.floor(rnd() * 5)}`; };
  const fans = Array.from({ length: 600 }, (_, i) => {
    const g = i % 4; const bands = [Math.floor(rnd() * 10), Math.floor(rnd() * 10), Math.floor(rnd() * 10)];
    const keys = new Set<string>(); while (keys.size < 12) keys.add(pick(g, bands));
    return fan(10_000 + i, [...keys]);
  });
  const owned = new Set<string>(); while (owned.size < 15) owned.add(pick(0, [1, 2, 3]));
  return empty({ fanId: 1, items, fans, owned: [...owned], purchasedAt: Object.fromEntries([...owned].map((k, i) => [k, NOW - (i < 4 ? 10 : 300) * DAY])) });
}

describe("L3: training on the planted world", () => {
  it("learns positive weights for the planted band and genre signals, lowers its loss, and scores the test fans well above chance", () => {
    const s = planted();
    const r = learn(s, "albums", { now: NOW, taste: 1, seed: "all" });
    expect(r.losses[r.losses.length - 1]!).toBeLessThan(r.losses[0]!);
    const w = Object.fromEntries(r.score!.weights.map((x) => [x.name, x.w]));
    expect(w.ownBand!).toBeGreaterThan(0);
    expect(r.score!.test.cases).toBeGreaterThan(50);
    // 200 albums, a few already owned: chance at 20 is about a tenth.
    expect(r.score!.test.recall20).toBeGreaterThan(0.3);
    expect(r.score!.person).not.toBeNull();
    // Serving: the person's genre first, nothing owned.
    const top = r.ranked.slice(0, 20).map((x) => x.key);
    expect(top.filter((k) => s.items[k]!.genreId === 1).length).toBeGreaterThanOrEqual(15);
    expect(top.some((k) => s.owned.includes(k))).toBe(false);
  });
  it("is deterministic: the same snapshot gives the same weights and the same order", () => {
    const s = planted();
    const a = learn(s, "albums", { now: NOW, taste: 1, seed: "all" }), b = learn(s, "albums", { now: NOW, taste: 1, seed: "all" });
    expect(a.score!.weights).toEqual(b.score!.weights);
    expect(a.ranked.slice(0, 50).map((x) => x.key)).toEqual(b.ranked.slice(0, 50).map((x) => x.key));
  });
  it("Taste moves the list's popularity at serving only: Adventurous's mean supporters no higher than Familiar's, the score unchanged", () => {
    const s = planted();
    const mean = (taste: 0 | 1 | 2) => { const r = learn(s, "albums", { now: NOW, taste, seed: "all" }); const top = r.ranked.slice(0, 30); return { pop: top.reduce((n, x) => n + s.items[x.key]!.supporters, 0) / top.length, score: r.score }; };
    const familiar = mean(0), adventurous = mean(2);
    expect(adventurous.pop).toBeLessThanOrEqual(familiar.pop);
    expect(adventurous.score).toEqual(familiar.score);
  });
});

describe("L4: the labels model", () => {
  it("ranks labels on the same split, the person's genre's labels first", () => {
    const s = planted();
    const r = learn(s, "labels", { now: NOW, taste: 1, seed: "all" });
    expect(r.score!.model).toBe("labels");
    expect(r.score!.test.cases).toBeGreaterThan(50);
    expect(r.ranked.slice(0, 5).every((x) => /^l500\d$/.test(x.key))).toBe(true);
  });
});

describe("L6: training rows come only from the candidate cut", () => {
  /** The planted world with `n` albums only one fan bought put at the newest end of every fan's page: targets no walk reaches. */
  const withPrivate = (n: number, over: Partial<Snapshot> = {}): Snapshot => {
    const s = planted();
    const items = { ...s.items };
    const fans = s.fans.map((f) => {
      const mine = Array.from({ length: n }, (_, k) => `a${900_000 + f.fanId * 10 + k}`);
      for (const key of mine) items[key] = item(key, { bandId: 900_000 + f.fanId * 10 + mine.indexOf(key), supporters: 5 });
      return { ...f, items: [...mine.map((key) => ({ key, month: 202609 })), ...f.items] };
    });
    return { ...s, items, fans, ...over };
  };
  it("targets the walk cannot reach do not teach the model that a low walk score marks a target: the walk weight stays positive", () => {
    const r = learn(withPrivate(2), "albums", { now: NOW, taste: 1, seed: "all" });
    const w = Object.fromEntries(r.score!.weights.map((x) => [x.name, x.w]));
    expect(w.walk!).toBeGreaterThan(0);
  });
  it("when every target is outside the cut no case has a positive, so the weights stay at the prior", () => {
    const r = learn(withPrivate(3, { owned: [], purchasedAt: {} }), "albums", { now: NOW, taste: 1, seed: "all" });
    expect(Object.fromEntries(r.score!.weights.map((x) => [x.name, x.w]))).toEqual({ walk: 1, pop: -0.2, social: 0.3, ownBand: 0.5, nbBand: 0.5, ownLabel: 0.3, nbLabel: 0.3, ownGenre: 0.2, nbGenre: 0.2 });
  });
});

describe("014: the walk lists and the fused order", () => {
  const r = (ent: number, why: "a" | "b") => ({ key: `a${ent}`, ent, score: 0, member: `a${ent}`, band: 0, label: 0, why: { form: "walk" as const, fans: why === "a" ? 1 : 2 }, fans: 0 });
  it("fuse: 1/(10 + rank) from 012's order and 0.5/(10 + rank) from the walk's, one term for an album only one ranked; 012's reason wins where both have it", () => {
    const out = fuse([r(0, "a"), r(1, "a")], [r(2, "b"), r(1, "b")]);
    expect(out.map((x) => x.ent)).toEqual([1, 0, 2]);
    expect(out[0]!.score).toBeCloseTo(1 / 11 + 0.5 / 11, 12);
    expect(out[1]!.score).toBeCloseTo(1 / 10, 12);
    expect(out[2]!.score).toBeCloseTo(0.5 / 10, 12);
    expect(out[0]!.why).toEqual({ form: "walk", fans: 1 });
  });
  it("walkFrom at alpha 0.5 divides each step by the square root of the degree (RP3, the research's walk)", () => {
    const s = empty({ owned: ["a10"], fans: [fan(2, ["a10", "a11"]), fan(3, ["a10", "a12", "a13", "a14"])] });
    const g = buildGraph(s, "albums");
    const w = walkFrom(g, [g.entIndex.get("a10")!], null, g.self, true, scratchFor(g), 0.5);
    expect(w.p3[g.entIndex.get("a11")!]).toBeCloseTo(0.5, 12);
    expect(w.p3[g.entIndex.get("a12")!]).toBeCloseTo(1 / (2 * Math.SQRT2), 12);
    expect(w.p3[g.entIndex.get("a10")!]).toBe(0);
  });
  it("serving: the walk's list (penalty 0.25) and New to me (penalty 0.2, no album of a band the person has bought or wished), owned, wished and hidden albums never in either", () => {
    // Two albums of one of the person's bands left unowned, so the walk reaches them and New to me must drop them.
    const s0 = planted(); const s = { ...s0, owned: s0.owned.filter((k) => k !== "a12" && k !== "a13") };
    const out = learn({ ...s, negatives: { items: [s.fans[0]!.items[0]!.key], fans: [] } }, "albums", { now: NOW, taste: 1, seed: "all" });
    const g = out.graph;
    const mine = new Set([...s.owned, ...s.wished, s.fans[0]!.items[0]!.key]);
    const myBands = new Set([...g.selfTime.keys()].map((e) => g.band[e]!).filter(Boolean));
    expect(out.walkRanked.length).toBeGreaterThan(20);
    expect(out.newToMe.length).toBeGreaterThan(0);
    for (const x of [...out.walkRanked, ...out.newToMe]) expect(mine.has(x.key)).toBe(false);
    expect(out.newToMe.some((x) => myBands.has(x.band))).toBe(false);
    expect(out.walkRanked.some((x) => myBands.has(x.band))).toBe(true);
    // Each in its walk score's order, and the score is the walk's divided by the graph degree to the penalty.
    const desc = (xs: Array<{ score: number }>) => xs.every((x, i) => i === 0 || xs[i - 1]!.score >= x.score);
    expect(desc(out.walkRanked) && desc(out.newToMe)).toBe(true);
    const hist = [...g.selfTime.keys()];
    const w = walkFrom(g, hist, [...g.selfTime.values()].map((t) => (t === null ? 0.5 : 1)), g.self, true, scratchFor(g), 0.5);
    const top = out.newToMe[0]!;
    expect(top.score).toBeCloseTo(w.p3[top.ent]! / g.entFans[top.ent]!.length ** 0.2, 12);
    expect(out.newToMe.every((x) => x.why.form === "walk")).toBe(true);
  });
  it("Seed's Recent window bounds both walk lists: only what reached fans bought inside it", () => {
    const s0 = planted();
    // Every purchase dated a year back except band 1004's albums.
    const fans = s0.fans.map((f) => ({ ...f, items: f.items.map((i) => ({ ...i, month: s0.items[i.key]!.bandId === 1004 ? 202610 : 202510 })) }));
    const out = learn({ ...s0, fans }, "albums", { now: NOW, taste: 1, seed: "30d" });
    expect(out.walkRanked.length).toBeGreaterThan(0);
    expect(out.walkRanked.every((x) => x.band === 1004)).toBe(true);
    expect(out.newToMe.every((x) => x.band === 1004)).toBe(true);
  });
  it("labels: no walk lists", () => {
    const out = learn(planted(), "labels", { now: NOW, taste: 1, seed: "all" });
    expect(out.walkRanked).toEqual([]);
    expect(out.newToMe).toEqual([]);
  });
});
