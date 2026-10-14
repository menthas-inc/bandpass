// 012: per-algorithm metrics. The action log (wishlist and cart adds), the wishlist's silent baseline,
// and the report: each outcome attributed to the latest play of its album before it.
import { beforeEach, describe, expect, it } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { noteAction, noteWishlist, readMetrics, report } from "./metrics";

const H = 3_600_000, D = 24 * H;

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
    expect(by["albums@012.1"]).toEqual({ origin: "albums@012.1", albums: 2, listenSeconds: 155, fullListens: 0.5, earlySkips: 0.5, wishlisted: 0.5, carted: 0, bought: 0.5 });
    // a2's cart came after its feed play, so the feed has it; a3's cart is more than seven days after its play.
    expect(by.feed).toEqual({ origin: "feed", albums: 2, listenSeconds: 55, fullListens: 0, earlySkips: 0, wishlisted: 0, carted: 0.5, bought: 0.5 });
    expect(by.other!.albums).toBe(1);
    expect(r[0]!.origin).toBe("albums@012.1");
  });
});
