import { beforeEach, describe, expect, it } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { SCHEDULER } from "../scheduler/config";
import { mergeNewer, readCopy, sweepCopies, touchCopy, writeCopy, type CollectionCopy, type CollectionItem } from "./store";

const NOW = 1_760_000_000_000;
const DAY = 24 * 3_600_000;
const item = (n: number, over: Partial<CollectionItem> = {}): CollectionItem => ({ key: `a${n}`, type: "a", id: n, bandId: 1, albumId: n, artId: 10 + n, featuredTrackId: 100 + n, title: `T${n}`, artist: "A", supporters: n, purchasable: true, preorder: false, labelId: 0, genreId: 0, ...over });
const copy = (items: CollectionItem[], over: Partial<CollectionCopy> = {}): CollectionCopy => ({ v: 1, readAt: NOW, openedAt: NOW, complete: true, count: items.length, items, ...over });

describe("the sorting store (013 B3)", () => {
  beforeEach(() => fakeBrowser.reset());

  it("round-trips a copy and keeps only the listed fields", async () => {
    const extra = { ...item(1), purchased: "28 Sep 2026 10:00:00 GMT", token: "1:1:a::", name: "Fan" } as unknown as CollectionItem;
    await writeCopy(5, copy([extra, item(2)]), NOW);
    const c = await readCopy(5, NOW);
    expect(c?.items.map((i) => i.key)).toEqual(["a1", "a2"]);
    const raw = JSON.stringify(await fakeBrowser.storage.local.get(null));
    expect(raw).not.toContain("purchased");
    expect(raw).not.toContain("token");
    expect(raw).not.toContain("Fan");
  });

  it("refuses a malformed key or url and reads an older version as absent", async () => {
    await writeCopy(5, copy([item(1, { key: "x1" } as Partial<CollectionItem>), item(2, { url: "javascript:alert(1)" })]), NOW);
    expect((await readCopy(5, NOW))?.items.map((i) => [i.key, i.url])).toEqual([["a2", undefined]]);
    await fakeBrowser.storage.local.set({ "fancoll:6": { ...copy([item(1)]), v: 0 } });
    expect(await readCopy(6, NOW)).toBeNull();
  });

  it("a copy older than thirty days reads as absent and the sweep removes it; a younger one stays", async () => {
    await writeCopy(5, copy([item(1)], { readAt: NOW - 31 * DAY }), NOW);
    await writeCopy(6, copy([item(2)], { readAt: NOW - 29 * DAY }), NOW);
    await fakeBrowser.storage.local.set({ "fancoll:auto": [NOW] });
    expect(await readCopy(5, NOW)).toBeNull();
    await sweepCopies(NOW);
    const keys = Object.keys(await fakeBrowser.storage.local.get(null)).sort();
    expect(keys).toEqual(["fancoll:6", "fancoll:auto", "fancoll:swept"]);
    expect(SCHEDULER.fanCollTtlMs).toBe(30 * DAY);
  });

  it("sweeps at most once a day: every worker start would otherwise read every copy (the 2.6 s stall, 2026-10-20)", async () => {
    await sweepCopies(NOW);
    await writeCopy(5, copy([item(1)], { readAt: NOW - 31 * DAY }), NOW);
    expect(await sweepCopies(NOW + 3_600_000)).toBe(0);
    expect(await fakeBrowser.storage.local.get("fancoll:5")).toHaveProperty("fancoll:5");
    expect(await sweepCopies(NOW + DAY + 1)).toBe(1);
  });

  it("a write over the budget evicts the least recently opened fan first", async () => {
    const size = (c: CollectionCopy) => "fancoll:1".length + JSON.stringify(c).length;
    const big = Array.from({ length: 4 }, (_, i) => item(10 + i));
    const budget = size(copy([item(1)])) + size(copy(big)) + 20;
    await writeCopy(1, copy([item(1)], { openedAt: NOW - 3 }), NOW, budget);
    await writeCopy(2, copy([item(2)], { openedAt: NOW - 1 }), NOW, budget);
    await touchCopy(1, NOW);
    await writeCopy(3, copy(big), NOW, budget);
    const keys = Object.keys(await fakeBrowser.storage.local.get(null)).sort();
    expect(keys).toEqual(["fancoll:1", "fancoll:3"]);
  });

  it("merges a newer page ahead of the copy, deduped, and says when it reached what it knew", () => {
    const old = [item(3), item(2), item(1)];
    expect(mergeNewer(old, [item(5), item(4)])).toEqual({ items: [item(5), item(4), item(3), item(2), item(1)], reachedKnown: false });
    expect(mergeNewer(old, [item(6), item(3), item(2)])).toEqual({ items: [item(6), item(3), item(2), item(1)], reachedKnown: true });
  });
});
