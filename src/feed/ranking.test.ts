import { describe, expect, it } from "vitest";
import type { StoryCard } from "../host/feed";
import type { WalkedStory } from "./walkStore";
import { DEFAULT_SELECTION, type Selection } from "./selectionStore";
import { rank, type RankContext } from "./ranking";

const NOW = 1_000_000;
const card = (i: number, key: string, fanId: number, type: "a" | "t" = key[0] as "a" | "t", storyType = "fp"): StoryCard => ({
  li: Object.assign(document.createElement("li"), { id: `c${i}` }), key, type, storyType, tralbumId: Number(key.slice(1)), bandId: 1, art: null, fanId, fanName: `Fan ${fanId}`,
  fanImage: fanId === 5 ? "https://f4.bcbits.com/img/5_42.jpg" : null, supportedBy: null, supportedByHeader: null, playButton: null, featuredTrackId: Number(key.slice(1)), collect: null, collectList: null, itemUrl: null, title: `Title ${key}`, artist: "Artist", artId: 0,
});
const walked = (key: string, fanId: number, over: Partial<WalkedStory> = {}): WalkedStory => ({
  key, storyType: "fp", storyDate: NOW - 100, fanId, itemType: key[0] as "a" | "t", itemId: Number(key.slice(1)), albumId: key[0] === "t" ? 900 : Number(key.slice(1)), bandId: 1, artId: 0, featuredTrackId: 0,
  price: 5, currency: "USD", purchasable: true, preorder: false, supporters: 10, ...over,
});
const ctx = (over: Partial<RankContext> = {}): RankContext => ({
  nowSeconds: NOW, untilSeconds: NOW - 86_400, owned: new Set(), followedFans: new Set(), collectors: new Map(), seen: {}, ...over,
});
const sel = (over: Partial<Selection> = {}): Selection => ({ ...DEFAULT_SELECTION, ...over });
const ids = (els: HTMLElement[]) => els.map((e) => e.id);

describe("rank: Random (the person, 2026-11-10)", () => {
  const many = Array.from({ length: 30 }, (_, i) => card(i, `a${i + 1}`, 5));
  const stories = many.map((c, i) => walked(c.key, 5, { storyDate: NOW - i }));
  const order = (seed: number, cs = many, ws = stories) => ids(rank(cs, ws, sel({ order: "random" }), ctx(), { seed }).ordered);
  it("mixes every card, holds still for a seed, and a card arriving leaves the others where they were", () => {
    const first = order(1);
    expect([...first].sort()).toEqual(many.map((c) => c.li.id).sort());
    expect(first).not.toEqual(many.map((c) => c.li.id));
    expect(order(1)).toEqual(first);
    expect(order(2)).not.toEqual(first);
    const extra = card(99, "a99", 5);
    expect(order(1, [...many, extra], [...stories, walked("a99", 5)]).filter((id) => id !== "c99")).toEqual(first);
  });
});

describe("rank (003 AC-9, AC-10, AC-11)", () => {
  const cards = [card(0, "t1", 5), card(1, "a2", 6), card(2, "t3", 5), card(3, "a2", 7), card(4, "t4", 8)];
  const data = [
    walked("t1", 5, { storyDate: NOW - 10, supporters: 3, price: 1 }),
    walked("a2", 6, { storyDate: NOW - 20, supporters: 50, price: 12 }),
    walked("t3", 5, { storyDate: NOW - 30, supporters: 7, price: 2, purchasable: false }),
    walked("a2", 7, { storyDate: NOW - 40, supporters: 50, price: 12 }),
    walked("t4", 8, { storyDate: NOW - 200_000, supporters: 1, price: 0 }),
  ];

  it("newest keeps Bandcamp's order and hides cards older than the range", () => {
    const r = rank(cards, data, sel(), ctx());
    expect(ids(r.ordered)).toEqual(["c0", "c1", "c2", "c3", "c4"]);
    expect(Array.from(r.hidden).map((e) => e.id).sort()).toEqual(["c3", "c4"]); // c3 is a2 bought again, earlier than c1: hidden as a duplicate (2026-09-14)
    expect(r.shown).toBe(3);
    expect(r.total).toBe(5);
    expect(r.olderHidden).toBe(1);
  });
  it("Fans like you (009 AC-20): the walk's order first, cards it does not score after in Bandcamp's order", () => {
    const similar = new Map([["a2", 0], ["t3", 1]]);
    const r = rank(cards, data, sel({ order: "similar" }), ctx({ similar }));
    expect(ids(r.ordered)).toEqual(["c1", "c3", "c2", "c0", "c4"]);
    expect(ids(rank(cards, data, sel({ order: "similar" }), ctx()).ordered)).toEqual(["c0", "c1", "c2", "c3", "c4"]);
  });
  it("Your taste (026 AC-1, AC-2): highest score first, a track by its album's score, unscored last both ways, ties by position; scored counts the shown", () => {
    // t1 belongs to album 900 and takes its score; t4 was sold on its own and has one; t3 has none.
    const taste = new Map([["a2", 900], ["a900", 400], ["t4", 400], ["t1", 999]]);
    const c = ctx({ taste, untilSeconds: 0, albumOf: (k) => (k === "t1" ? 900 : undefined) });
    const r = rank(cards, data, sel({ order: "taste" }), c);
    expect(ids(r.ordered)).toEqual(["c1", "c3", "c0", "c4", "c2"]);
    expect(ids(rank(cards, data, sel({ order: "taste" }), c, { reversed: true }).ordered)).toEqual(["c0", "c4", "c1", "c3", "c2"]);
    expect(r.shown).toBe(4); // c3 is the duplicate
    expect(r.scored).toBe(3);
    expect(rank(cards, data, sel({ order: "taste", filters: { ...DEFAULT_SELECTION.filters, albumsOnly: true } }), c).scored).toBe(1);
    const none = rank(cards, data, sel({ order: "taste" }), ctx({ untilSeconds: 0 }));
    expect(ids(none.ordered)).toEqual(["c0", "c1", "c2", "c3", "c4"]);
    expect(none.scored).toBe(0);
  });
  it("supporters orders by the count, ties by position", () => {
    expect(ids(rank(cards, data, sel({ order: "supporters" }), ctx()).ordered)).toEqual(["c1", "c3", "c2", "c0", "c4"]);
  });
  it("reversed: the fewest supporters first, ties still by position; release date oldest first with unknown dates still last; newest becomes oldest first (the person, 2026-10-07)", () => {
    expect(ids(rank(cards, data, sel({ order: "supporters" }), ctx(), { reversed: true }).ordered)).toEqual(["c4", "c0", "c2", "c1", "c3"]);
    const releaseDates = new Map<string, number>([["a2", NOW - 5_000], ["t3", NOW - 100], ["t4", NOW - 900_000]]);
    expect(ids(rank(cards, data, sel({ order: "released" }), ctx({ releaseDates, untilSeconds: 0 }), { reversed: true }).ordered)).toEqual(["c4", "c1", "c3", "c2", "c0"]);
    expect(ids(rank(cards, data, sel({ order: "newest" }), ctx({ untilSeconds: 0 }), { reversed: true }).ordered)).toEqual(["c4", "c3", "c2", "c1", "c0"]);
  });
  it("fans you follow counts followed fans in the item's list union its album's, unknown lists last", () => {
    const collectors = new Map([
      ["t1", { fanIds: [100, 101, 5], known: true }],
      ["a900", { fanIds: [102], known: true }],
      ["a2", { fanIds: [100], known: true }],
    ]);
    const r = rank(cards, data, sel({ order: "following" }), ctx({ collectors, followedFans: new Set([100, 101, 102]) }));
    // t1: 100,101 + album 102 = 3; a2: 1 (twice); t3: own unknown, album known → unknown last; t4 unknown
    expect(ids(r.ordered)).toEqual(["c0", "c1", "c3", "c2", "c4"]);
    expect(r.knownLists).toBe(3);
    expect(r.unknownLists).toBe(2);
    expect(r.following.get("t1")).toBe(3);
  });
  it("release date orders by the release's date, newest first, unknown dates after known ones, ties by position (tweak 2026-09-08)", () => {
    const releaseDates = new Map<string, number>([["a2", NOW - 5_000], ["t3", NOW - 100], ["t4", NOW - 900_000]]);
    const r = rank(cards, data, sel({ order: "released" }), ctx({ releaseDates, untilSeconds: 0 }));
    // t3 newest, then a2 twice (positions 1 then 3), then t4; t1 has no date and goes last.
    expect(ids(r.ordered)).toEqual(["c2", "c1", "c3", "c4", "c0"]);
    expect(r.knownDates).toBe(4);
    expect(r.unknownDates).toBe(1);
    const none = rank(cards, data, sel({ order: "released" }), ctx({ untilSeconds: 0 }));
    expect(ids(none.ordered)).toEqual(["c0", "c1", "c2", "c3", "c4"]);
    expect(none.knownDates).toBe(0);
  });
  it("one card per item: a release announced and then bought, or bought twice, shows once, the latest story standing; without dates Bandcamp's order decides; a duplicate of a filtered-out card hides with it (the person, 2026-09-14)", () => {
    // a2 by fan 6 (NOW-20) and by fan 7 (NOW-40): the later stands.
    const r = rank(cards, data, sel(), ctx());
    expect(Array.from(r.hidden).map((e) => e.id).sort()).toEqual(["c3", "c4"]); // c4 is older than the range
    expect(r.duplicates).toBe(1);
    expect(r.shown).toBe(3);
    // Announced (nr, no fan) then bought: the purchase is the later story.
    const both = [card(0, "a9", 0, "a", "nr"), card(1, "a9", 5)];
    const dd = [walked("a9", 0, { storyType: "nr", storyDate: NOW - 500 }), walked("a9", 5, { storyDate: NOW - 5 })];
    const r2 = rank(both, dd, sel(), ctx({ untilSeconds: 0 }));
    expect(Array.from(r2.hidden).map((e) => e.id)).toEqual(["c0"]);
    // No walked data: Bandcamp lists newest first, so the first card stands.
    const r3 = rank(both, [], sel(), ctx({ untilSeconds: 0 }));
    expect(Array.from(r3.hidden).map((e) => e.id)).toEqual(["c1"]);
    // Owned and filtered out: the filter hides both by key; neither counts as a duplicate.
    const r4 = rank(both, dd, sel({ filters: { notOwned: true, purchasable: false, albumsOnly: false } }), ctx({ untilSeconds: 0, owned: new Set(["a9"]) }));
    expect(r4.hidden.size).toBe(2);
    expect(r4.duplicates).toBe(0);
    // A fan switched off: their later purchase hides, and the announcement stands in for the item.
    const r5 = rank(both, dd, sel({ fansOff: [5] }), ctx({ untilSeconds: 0 }));
    expect(Array.from(r5.hidden).map((e) => e.id)).toEqual(["c1"]);
    expect(r5.duplicates).toBe(0);
  });
  it("new releases only keeps nr cards and hides purchases, np included: it is the compact also-bought notice (tweak 2026-09-08)", () => {
    const mixed = [card(0, "t1", 5), card(1, "a2", 0, "a", "nr"), card(2, "t3", 5), card(3, "a5", 5, "a", "np")];
    const r = rank(mixed, [], sel({ releasesOnly: true }), ctx({ untilSeconds: 0 }));
    expect(ids(Array.from(r.hidden))).toEqual(["c0", "c2", "c3"]);
    expect(r.releases).toBe(1);
    const off = rank(mixed, [], sel(), ctx({ untilSeconds: 0 }));
    expect(off.hidden.size).toBe(0);
    expect(off.releases).toBe(1);
  });
  it("filters: not owned, purchasable, albums only, fans off, everyone else, new only", () => {
    const hidden = (s: Selection, c = ctx()) => Array.from(rank(cards, data, s, c).hidden).map((e) => e.id).filter((id) => id !== "c4");
    expect(hidden(sel({ filters: { notOwned: true, purchasable: false, albumsOnly: false } }), ctx({ owned: new Set(["a2"]) }))).toEqual(["c1", "c3"]);
    expect(hidden(sel({ filters: { notOwned: false, purchasable: true, albumsOnly: false } }))).toEqual(["c2", "c3"]);
    expect(hidden(sel({ filters: { notOwned: false, purchasable: false, albumsOnly: true } }))).toEqual(["c0", "c2", "c3"]); // c3: a2 again, the duplicate
    expect(hidden(sel({ fansOff: [5] }))).toEqual(["c0", "c2", "c3"]);
    expect(hidden(sel({ newOnly: true }), ctx({ seen: { t1: 1, a2: 2 } }))).toEqual(["c0", "c1", "c3"]);
  });
  it("2026-11-20: unheard only hides a track card whose album was heard (one track heard marks its album)", () => {
    const t1 = cards.find((c) => c.key === "t1")!.li.id;
    expect(Array.from(rank(cards, data, sel({ newOnly: true }), ctx({ seen: { a9: 1 } })).hidden).map((e) => e.id)).not.toContain(t1);
    expect(Array.from(rank(cards, data, sel({ newOnly: true }), ctx({ seen: { a9: 1 }, albumOf: (k) => (k === "t1" ? 9 : undefined) })).hidden).map((e) => e.id)).toContain(t1);
  });
  it("counts how many cards each of the three filters would keep on its own, for the rail's rows (tweak 2026-09-09)", () => {
    expect(rank(cards, data, sel(), ctx({ owned: new Set(["a2"]) })).counts).toEqual({ notOwned: 3, purchasable: 4, albumsOnly: 2 });
  });
  it("unheard only never hides the card that is playing, even once it is marked seen (tweak 2026-09-09)", () => {
    const playingId = cards.find((c) => c.key === "t1")!.li.id;
    const without = Array.from(rank(cards, data, sel({ newOnly: true }), ctx({ seen: { t1: 1, a2: 2 } })).hidden).map((e) => e.id);
    expect(without).toContain(playingId);
    const withPlaying = Array.from(rank(cards, data, sel({ newOnly: true }), ctx({ seen: { t1: 1, a2: 2 }, playing: { storyKey: "t1", trackId: 1, albumId: 0 } })).hidden).map((e) => e.id);
    expect(withPlaying).not.toContain(playingId);
    expect(withPlaying.length).toBe(without.length - 1);
  });
  it("lists fans by count with names from the cards, folds the tail past the cut", () => {
    const many = Array.from({ length: 25 }, (_, i) => card(10 + i, `t${100 + i}`, 1000 + i));
    const r = rank([...cards, ...many], data, sel({ fansOff: [6] }), ctx(), { fanCut: 20 });
    expect(r.fans.length).toBe(20);
    expect(r.fans[0]).toEqual({ id: 5, name: "Fan 5", count: 2, on: true, avatarUrl: "https://f4.bcbits.com/img/5_42.jpg" });
    expect(r.fans[1]!.avatarUrl).toBeUndefined();
    expect(r.fans.find((f) => f.id === 6)!.on).toBe(false);
    expect(r.otherFans).toBe(9); // 4 fans behind the five cards plus 25, minus the cut of 20
    expect(r.otherCount).toBe(9);
    const off = rank([...cards, ...many], data, sel({ otherOff: true }), ctx(), { fanCut: 20 });
    expect(off.hidden.size).toBeGreaterThanOrEqual(9);
  });
  it("a card without walked data is kept, treated as newest, and never hidden by range", () => {
    const r = rank([card(9, "t99", 1), ...cards], data, sel({ order: "supporters" }), ctx());
    expect(r.hidden.has(r.ordered.find((e) => e.id === "c9")!)).toBe(false);
    expect(ids(rank([card(9, "t99", 1), ...cards], data, sel(), ctx()).ordered)[0]).toBe("c9");
  });
});
