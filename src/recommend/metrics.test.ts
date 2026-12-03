// 012: per-algorithm metrics. The action log (wishlist and cart adds), the wishlist's silent baseline,
// and the report: each outcome attributed to the latest play of its album before it.
import { beforeEach, describe, expect, it } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { ORIGIN } from "../sync/client";
import { LOCAL_ORIGIN, MODEL_VERSION, fanPageOrigin, likeOrigin, noteAction, noteBuild, noteImpressions, noteWishlist, readBuilds, readImpressions, readMetrics, report } from "./metrics";

const H = 3_600_000, D = 24 * H;

describe("027 B4 (AC-21): a play from a Like this list says which engine and order listed it", () => {
  it("six codes, like@027.1 to .6, one an engine and an order, each of the wire's own pattern and none naming a seed", () => {
    const codes = (["walk", "near"] as const).flatMap((engine) => (["list", "blended", "taste"] as const).map((order) => likeOrigin(engine, order)));
    expect(codes).toEqual(["like@027.1", "like@027.2", "like@027.3", "like@027.4", "like@027.5", "like@027.6"]);
    for (const c of codes) expect(ORIGIN.test(c), c).toBe(true);
  });
});

describe("2026-11-20: every play names the page it started on", () => {
  it("the person's own collection and wishlist, another fan's page", () => {
    expect(fanPageOrigin(true, "/someone")).toBe("collection");
    expect(fanPageOrigin(true, "/someone/wishlist")).toBe("wishlist");
    expect(fanPageOrigin(true, "/someone/wishlist/")).toBe("wishlist");
    expect(fanPageOrigin(false, "/other/wishlist")).toBe("fan");
    expect(fanPageOrigin(false, "/other")).toBe("fan");
  });
});

describe("the action log", () => {
  beforeEach(() => fakeBrowser.reset());
  it("keeps wishlist and cart adds with their times, keys and kinds only", async () => {
    await noteAction(7, "a1", "cart", 100);
    await noteAction(7, "t2", "wishlist", 200);
    expect((await readMetrics(7)).actions).toEqual([["a1", "cart", 100], ["t2", "wishlist", 200]]);
  });
  it("the wishlist's first sight is a silent baseline; later, each newly wished key is an add at that time, and a removal is none", async () => {
    await noteWishlist(7, ["a1", "a2"], 10);
    expect((await readMetrics(7)).actions).toEqual([]);
    await noteWishlist(7, ["a2", "a3"], 20);
    expect((await readMetrics(7)).actions).toEqual([["a3", "wishlist", 20]]);
    await noteWishlist(7, ["a2", "a3"], 30);
    expect((await readMetrics(7)).actions.length).toBe(1);
  });
  it("a wishlist add already noted by its press is not noted again by the next summary", async () => {
    await noteWishlist(7, ["a1"], 10);
    await noteAction(7, "a5", "wishlist", 15);
    await noteWishlist(7, ["a1", "a5"], 20);
    expect((await readMetrics(7)).actions).toEqual([["a5", "wishlist", 15]]);
  });
});

describe("report", () => {
  const albumOf = (k: string) => (k === "t11" ? "a1" : k);
  it("per origin: albums played, listen time per album, full listens, early skips, wishlist, cart and purchase rates; an outcome goes to the latest play of its album before it", () => {
    const now = 40 * D;
    const r = report({
      now, windowMs: 30 * D,
      listens: [
        { key: "a1", at: 20 * D, seconds: 200, outcome: "ended", origin: "albums@012.1" },
        { key: "a1", at: 20 * D + H, seconds: 100, outcome: "skipped", origin: "albums@012.1" },
        { key: "a2", at: 21 * D, seconds: 10, outcome: "skipped", origin: "albums@012.1" },
        { key: "a3", at: 22 * D, seconds: 60, outcome: "skipped", origin: "feed" },
        { key: "a2", at: 23 * D, seconds: 50, outcome: "skipped", origin: "feed" },
        { key: "a9", at: 1 * D, seconds: 50, outcome: "ended", origin: "feed" }, // outside the window
        { key: "a8", at: 25 * D, seconds: 50, outcome: "ended" }, // no origin: other
      ],
      actions: [["t11", "wishlist", 21 * D], ["a2", "cart", 24 * D], ["a3", "cart", 35 * D]],
      purchases: { t11: 22 * D, a3: 23 * D },
      albumOf,
    });
    const by = Object.fromEntries(r.map((x) => [x.origin, x]));
    expect(by["albums@012.1"]).toEqual({ origin: "albums@012.1", albums: 2, listenSeconds: 155, fullListens: 0.5, earlySkips: 0.5, wishlisted: 0.5, carted: 0, bought: 0.5, shown: 0 });
    // a2's cart came after its feed play, so the feed has it; a3's cart is more than seven days after its play.
    expect(by.feed).toEqual({ origin: "feed", albums: 2, listenSeconds: 55, fullListens: 0, earlySkips: 0, wishlisted: 0, carted: 0.5, bought: 0.5, shown: 0 });
    expect(by.other!.albums).toBe(1);
    expect(r[0]!.origin).toBe("albums@012.1");
  });
});

describe("014: the version, the Build log and the impressions", () => {
  beforeEach(() => fakeBrowser.reset());
  it("the version is 014; For you carries one origin, the phone's own code (023)", () => {
    expect(MODEL_VERSION).toBe("014");
    expect(LOCAL_ORIGIN).toBe("local@1");
  });
  it("a Build record keeps time, version, source, the lists and the slots, the newest thirty, under its own metrics key", async () => {
    for (let i = 0; i < 32; i++) await noteBuild(7, { at: i, version: "014", what: "albums", list: ["a1", "t2"], newToMe: ["a3"], slots: [{ pos: 0, shown: "a1", other: "a9", coin: 1 }] });
    const b = await readBuilds(7);
    expect(b.length).toBe(30);
    expect(b[0]!.at).toBe(2);
    expect(b[29]).toEqual({ at: 31, version: "014", what: "albums", list: ["a1", "t2"], newToMe: ["a3"], slots: [{ pos: 0, shown: "a1", other: "a9", coin: 1 }] });
    expect(Object.keys(await fakeBrowser.storage.local.get(null))).toEqual(["metrics:builds:7"]);
    // Nothing but ids: a key that is not an item key is refused.
    await noteBuild(7, { at: 40, version: "014", what: "albums", list: ["Title"], slots: [] });
    expect((await readBuilds(7)).at(-1)!.at).toBe(31);
  });
  it("impressions: key, position, time, origin and Build, refused unless well formed, the newest five thousand", async () => {
    await noteImpressions(7, [["a1", 0, 100, "albums@014", 50], ["bad", 1, 100, "albums@014", 50], ["a2", -1, 100, "albums@014", 50], ["a3", 2, 100, "Albums 014", 50]], 100);
    expect(await readImpressions(7)).toEqual([["a1", 0, 100, "albums@014", 50]]);
    await noteImpressions(7, Array.from({ length: 5_100 }, (_, i) => [`a${i + 10}`, i % 200, 200 + i, "albums@014", 50] as [string, number, number, string, number]), 6_000);
    const all = await readImpressions(7);
    expect(all.length).toBe(5_000);
    expect(all.at(-1)![0]).toBe("a5109");
    expect(Object.keys(await fakeBrowser.storage.local.get(null))).toEqual(["metrics:imp:7"]);
  });
  it("014 review: a row already stored for the same Build, origin, key and position is not stored again (two open tabs); rows older than the thirty-day report window go", async () => {
    const D = 24 * 3_600_000; const now = 100 * D;
    await noteImpressions(7, [["a1", 0, now - 40 * D, "albums@014", 1], ["a2", 0, now - 1 * D, "albums@014", 1]], now);
    await noteImpressions(7, [["a2", 0, now, "albums@014", 1], ["a2", 1, now, "albums@014", 1], ["a2", 0, now, "albums@014", 2]], now);
    expect(await readImpressions(7)).toEqual([["a2", 0, now - 1 * D, "albums@014", 1], ["a2", 1, now, "albums@014", 1], ["a2", 0, now, "albums@014", 2]]);
  });
  it("the report counts the cards drawn per origin, an origin with cards and no plays included", () => {
    const D = 24 * 3_600_000;
    const r = report({ now: 40 * D, windowMs: 30 * D, listens: [{ key: "a1", at: 20 * D, seconds: 200, outcome: "ended", origin: "albums@014" }], actions: [], purchases: {}, albumOf: (k) => k,
      impressions: [["a1", 0, 20 * D, "albums@014", 1], ["a2", 1, 20 * D, "albums@014", 1], ["a5", 0, 21 * D, "newtome@014", 1], ["a6", 0, 1 * D, "newtome@014", 1]] });
    const by = Object.fromEntries(r.map((x) => [x.origin, x]));
    expect(by["albums@014"]!.shown).toBe(2);
    expect(by["newtome@014"]).toEqual({ origin: "newtome@014", albums: 0, listenSeconds: 0, fullListens: 0, earlySkips: 0, wishlisted: 0, carted: 0, bought: 0, shown: 1 });
  });
});
