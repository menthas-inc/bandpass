// 017: a band page's cards in the person's scene order: closest first, an unscored release last both ways, ties in Bandcamp's order.
import { describe, expect, it } from "vitest";
import { sceneOrder } from "./scenes";

const card = (key: string) => ({ key, type: key[0] as "a" | "t", tralbumId: Number(key.slice(1)) });

describe("sceneOrder (017)", () => {
  it("closest first; reversed; the unscored last both ways; ties keep the page's order", () => {
    const cards = [card("a1"), card("a2"), card("t3"), card("a4"), card("a5")];
    const scores = new Map([[1, 0.2], [2, 0.9], [4, 0.9], [5, 0.5]]);
    expect(sceneOrder(cards, scores, false).map((c) => c.key)).toEqual(["a2", "a4", "a5", "a1", "t3"]);
    expect(sceneOrder(cards, scores, true).map((c) => c.key)).toEqual(["a1", "a5", "a2", "a4", "t3"]);
  });
});
