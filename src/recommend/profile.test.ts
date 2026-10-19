// The profile (010 AC-1): the person and each fan as a weighted bag of bands, labels and tags; closeness between bags.
import { describe, expect, it } from "vitest";
import { bagOf, closeness, personBag, tagFrequency, LABEL_WEIGHT, TAG_WEIGHT, WISH } from "./profile";
import type { Snapshot } from "./model";

const NOW = Date.UTC(2026, 8, 14);
const item = (key: string, bandId: number) => ({ key, type: "a" as const, id: Number(key.slice(1)), bandId, artId: 1, title: key, artist: "x", supporters: 1 });
const snap = (over: Partial<Snapshot> = {}): Snapshot => ({
  fanId: 9, owned: ["a1", "a2", "a3"], purchasedAt: { a1: NOW, a2: NOW, a3: NOW }, wished: ["a4", "a2"], followed: [], negatives: { items: [], fans: [] },
  buyers: {}, fans: [{ fanId: 1, items: [{ key: "a5", month: null }, { key: "a6", month: null }], total: 40 }],
  items: Object.fromEntries([["a1", item("a1", 10)], ["a2", item("a2", 10)], ["a3", item("a3", 20)], ["a4", item("a4", 30)], ["a5", item("a5", 10)], ["a6", item("a6", 40)]]),
  bandIds: { a1: 10, a2: 10, a3: 20, a4: 30 }, labels: { a1: 100, a5: 100 }, tags: { a1: ["ambient", "drone"], a3: ["ambient"], a5: ["drone"], a6: ["techno"] }, bands: {}, followedBands: [],
  ...over,
});

describe("profile", () => {
  it("weighs an owned item 1 and a wished one 0.5, once; a band from the collection's map or the item; a label at half where known; a tag at a fifth, less the more items carry it; an uncached key contributes its band alone", () => {
    const s = snap();
    const p = personBag(s, tagFrequency(s));
    expect(p.bands.get(10)).toBe(2); // a1 and a2 owned
    expect(p.bands.get(20)).toBe(1);
    expect(p.bands.get(30)).toBe(WISH); // a4 wished
    expect(p.labels.get(100)).toBe(1 * LABEL_WEIGHT); // a1 only
    // ambient on two cached items of four with tags, drone on two: each tag's weight is 1 / log2(2 + items carrying it)
    expect(p.tags.get("ambient")).toBeCloseTo(TAG_WEIGHT * (1 + 1) / Math.log2(2 + 2), 6);
    expect(p.tags.has("techno")).toBe(false);
    const q = personBag(snap({ bandIds: {}, labels: {}, tags: {} }), tagFrequency(snap({ tags: {} })));
    expect(q.bands.get(10)).toBe(2); // from the items
    expect(q.labels.size).toBe(0); expect(q.tags.size).toBe(0);
  });
  it("a fan's bag comes from their page items, weight 1 each; closeness is the shared weight, discounted by the fan's collection size", () => {
    const s = snap();
    const f = tagFrequency(s);
    const person = personBag(s, f);
    const fan = bagOf(s, s.fans[0]!.items.map((i) => i.key), f);
    expect(fan.bands.get(10)).toBe(1); expect(fan.bands.get(40)).toBe(1); expect(fan.labels.get(100)).toBe(LABEL_WEIGHT);
    const c = closeness(person, fan, 40);
    // shared: band 10 (2), label 100 (0.5 * 0.5), drone (shared tag) at its weight; over sqrt(40)
    const drone = TAG_WEIGHT * 1 / Math.log2(2 + 2);
    expect(c).toBeCloseTo((2 + LABEL_WEIGHT * LABEL_WEIGHT + drone * drone) / Math.sqrt(40), 6);
    expect(closeness(person, bagOf(s, ["a6"], f), 1)).toBe(0);
  });
  it("one band can only add so much (2026-10-19: subscribers to a monthly series shared 13 releases with the person and filled the Fans list)", () => {
    const bag = (bands: Array<[number, number]>) => ({ bands: new Map(bands), labels: new Map<number, number>(), tags: new Map<string, number>() });
    const person = bag([[1, 13], [2, 1], [3, 1], [4, 1], [5, 1], [6, 1], [7, 1]]);
    const subscriber = bag([[1, 13]]);                                   // the series alone
    const broad = bag([[2, 1], [3, 1], [4, 1], [5, 1], [6, 1], [7, 1]]);  // six of the person's bands once each
    expect(closeness(person, broad, 100)).toBeGreaterThan(closeness(person, subscriber, 100));
    expect(closeness(person, subscriber, 100)).toBeCloseTo(4 / 10);     // capped at 2 x 2 for one band
  });
});
