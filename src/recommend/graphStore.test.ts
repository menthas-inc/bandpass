// The graph store (009 AC-4, AC-5): IndexedDB in the extension origin. fake-indexeddb stands in.
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { beforeEach, describe, expect, it } from "vitest";
import { GRAPH_DB, GraphStore, type FanRow } from "./graphStore";
import { graphCounts, seedGraph } from "../../tests/graphRaw";

const fan = (fanId: number, shared: number, fetchedAt: number, n = 3): FanRow => ({ fanId, slug: `f${fanId}`, fetchedAt, shared, source: "buyers", items: Array.from({ length: n }, (_, i) => ({ key: `a${fanId * 100 + i}`, month: 202609 })) });
const item = (key: string) => ({ key, type: "a" as const, id: 1, bandId: 1, artId: 1, title: "t", artist: "a", supporters: 1, seenAt: 1 });

describe("027: the listen log is fenced from the graph's cleanup", () => {
  let store: GraphStore;
  beforeEach(async () => { Object.defineProperty(globalThis, "indexedDB", { value: new IDBFactory(), configurable: true }); store = await GraphStore.open(); });
  const KEEP = { cap: 100, maxAgeMs: 1e12 };
  it("clearGraph empties the four graph stores and leaves every play, in order", async () => {
    await seedGraph();
    for (let i = 0; i < 5; i++) await store.putListen({ key: `a${i}`, at: 1_000 + i, seconds: 30 + i, outcome: i % 2 ? "skipped" : "ended", origin: "feed" }, KEEP);
    const before = await store.listens(0);
    expect(await graphCounts()).toEqual([1, 1, 1, 1]);
    await store.clearGraph();
    expect(await graphCounts()).toEqual([0, 0, 0, 0]);
    expect(await store.listens(0)).toEqual(before);
    expect(before.map((r) => r.key)).toEqual(["a0", "a1", "a2", "a3", "a4"]);
  });
  it("a play logged while the cleanup runs lands", async () => {
    await seedGraph();
    await store.putListen({ key: "a1", at: 1_000, seconds: 30, outcome: "ended" }, KEEP);
    await Promise.all([store.clearGraph(), store.putListen({ key: "a2", at: 1_001, seconds: 31, outcome: "ended" }, KEEP)]);
    expect((await store.listens(0)).map((r) => r.key)).toEqual(["a1", "a2"]);
    expect(await graphCounts()).toEqual([0, 0, 0, 0]);
  });
});

describe("GraphStore", () => {
  let store: GraphStore;
  beforeEach(async () => { Object.defineProperty(globalThis, "indexedDB", { value: new IDBFactory(), configurable: true }); store = await GraphStore.open(); });

  it("round-trips a fan and its fetch record, and reads all fans", async () => {
    await store.putFan(fan(1, 2, 10));
    expect(await store.getFans([1])).toEqual([fan(1, 2, 10)]);
    expect(await store.fetchState(1)).toEqual({ fanId: 1, fetchedAt: 10, state: "ok" });
    expect((await store.allFans()).map((f) => f.fanId)).toEqual([1]);
  });
  it("keeps the fetch record after the fan is evicted, and records no-data without a fan", async () => {
    await store.putFan(fan(1, 2, 10));
    await store.putFetch(2, 20, "nodata");
    await store.evict([1]);
    expect(await store.getFans([1])).toEqual([]);
    expect(await store.fetchState(1)).toEqual({ fanId: 1, fetchedAt: 10, state: "ok" });
    expect(await store.fetchState(2)).toEqual({ fanId: 2, fetchedAt: 20, state: "nodata" });
    expect(await store.fetchState(3)).toBeNull();
  });
  it("sweeps to eighty percent of the budget: lowest shared first, then oldest, whole fans, and drops items nobody references", async () => {
    for (const f of [fan(1, 5, 30, 20), fan(2, 1, 10, 20), fan(3, 1, 20, 20), fan(4, 3, 5, 20)]) await store.putFan(f);
    await store.putItems([item("a100"), item("a200"), item("a300"), item("a400"), item("aOrphan")]);
    const bytes = await store.bytes();
    expect(bytes).toBeGreaterThan(0);
    const gone = await store.sweep(Math.floor(bytes * 0.7));
    // The two lowest-shared go first (2 then 3, oldest first among equals), each taking its now-unreferenced items with it; that lands under 80 percent of the budget.
    expect(gone).toEqual([2, 3]);
    expect((await store.allFans()).map((f) => f.fanId).sort()).toEqual([1, 4]);
    expect((await store.getItems(["a100", "a200", "aOrphan"])).map((i) => i.key)).toEqual(["a100"]);
    expect(await store.fetchState(2)).toMatchObject({ state: "ok" });
  });
  it("caps and ages the listen log", async () => {
    for (let i = 0; i < 12; i++) await store.putListen({ key: `a${i}`, at: 1_000 + i, seconds: 30, outcome: "ended" }, { cap: 10, maxAgeMs: 100 });
    const rows = await store.listens(0);
    expect(rows.length).toBe(10);
    expect(rows[0]!.key).toBe("a2");
    await store.putListen({ key: "aNew", at: 2_000, seconds: 3, outcome: "skipped" }, { cap: 10, maxAgeMs: 100 });
    expect((await store.listens(0)).every((r) => r.at >= 1_900)).toBe(true);
  });
  it("forget leaves no store behind, and the database reopens empty", async () => {
    await store.putFan(fan(1, 2, 10)); await store.putItems([item("a1")]); await store.putListen({ key: "a1", at: 1, seconds: 1, outcome: "ended" }, { cap: 10, maxAgeMs: 1e9 });
    await store.forget();
    expect(await store.allFans()).toEqual([]);
    expect(await store.getItems(["a1"])).toEqual([]);
    expect(await store.listens(0)).toEqual([]);
    expect(await store.fetchState(1)).toBeNull();
    expect(await store.bytes()).toBe(0);
  });
  it("counts fans and items for the header", async () => {
    await store.putFan(fan(1, 2, 10)); await store.putItems([item("a1"), item("a2")]);
    expect(await store.counts()).toEqual({ fans: 1, items: 2 });
  });
  // 012: the follow ids of close fans, and exploration fans kept through eviction.
  it("012: round-trips a close fan's follow ids, drops them with an evicted fan and on forget", async () => {
    await store.putFan(fan(1, 5, 10)); await store.putFan(fan(2, 4, 10));
    await store.putFollows({ fanId: 1, ids: [7, 8], fetchedAt: 10 }); await store.putFollows({ fanId: 2, ids: [9], fetchedAt: 10 });
    expect((await store.allFollows()).map((f) => f.fanId).sort()).toEqual([1, 2]);
    await store.evict([2]);
    expect(await store.allFollows()).toEqual([{ fanId: 1, ids: [7, 8], fetchedAt: 10 }]);
    await store.forget();
    expect(await store.allFollows()).toEqual([]);
  });
  it("012: an exploration fan goes last: the cap and the sweep take lower-shared buyers first", async () => {
    await store.putFan({ ...fan(1, 1, 5), source: "explore" }); await store.putFan(fan(2, 2, 10)); await store.putFan(fan(3, 9, 10));
    expect(await store.capFans(2)).toEqual([2]);
    expect((await store.allFans()).map((f) => f.fanId).sort()).toEqual([1, 3]);
  });
  it("019: a fan read for Like this keeps its true shared count and is evicted as a buyer fan: by shared, then the older first, before an exploration fan", async () => {
    await store.putFan({ ...fan(1, 0, 1), source: "explore" }); await store.putFan({ ...fan(2, 0, 5), source: "like" }); await store.putFan({ ...fan(3, 0, 2), source: "like" }); await store.putFan(fan(4, 3, 1));
    expect((await store.allFans()).find((f) => f.fanId === 2)).toMatchObject({ shared: 0, source: "like" });
    expect(await store.capFans(2)).toEqual([3, 2]);
  });
  it("013: a fan the person opened is evicted as a buyer fan, by shared then age, and before an exploration fan", async () => {
    await store.putFan({ ...fan(1, 1, 5), source: "explore" }); await store.putFan({ ...fan(2, 1, 10), source: "opened" }); await store.putFan(fan(3, 9, 10));
    expect(await store.capFans(2)).toEqual([2]);
  });
  it("012: the person's own items are never orphans: the sweep keeps them with no fan referencing them", async () => {
    await store.putItems([{ ...item("t1"), own: true }, item("aOrphan")]);
    await store.sweep(Number.POSITIVE_INFINITY);
    expect((await store.getItems(["t1", "aOrphan"])).map((i) => i.key)).toEqual(["t1"]);
  });
  it("012: a later write of the same item keeps the person's own flag and the album, label and genre it does not carry", async () => {
    await store.putItems([{ ...item("t1"), own: true, albumId: 5, labelId: 6, labelName: "L", genreId: 7 }]);
    await store.putItems([{ ...item("t1"), supporters: 0, title: "newer" }]);
    expect((await store.getItems(["t1"]))[0]).toMatchObject({ own: true, albumId: 5, labelId: 6, labelName: "L", genreId: 7, title: "newer" });
    await store.sweep(Number.POSITIVE_INFINITY);
    expect((await store.getItems(["t1"])).length).toBe(1);
  });
  it("012: a version 1 database opens as version 2 with its fans kept and a follows store", async () => {
    store.close();
    Object.defineProperty(globalThis, "indexedDB", { value: new IDBFactory(), configurable: true });
    await new Promise<void>((resolve) => {
      const r = indexedDB.open(GRAPH_DB, 1);
      r.onupgradeneeded = () => { const db = r.result; const fans = db.createObjectStore("fans", { keyPath: "fanId" }); fans.createIndex("shared", "shared"); fans.createIndex("fetchedAt", "fetchedAt"); db.createObjectStore("fetches", { keyPath: "fanId" }); db.createObjectStore("items", { keyPath: "key" }); db.createObjectStore("listen", { keyPath: "id", autoIncrement: true }).createIndex("at", "at"); };
      r.onsuccess = () => { const tx = r.result.transaction("fans", "readwrite"); tx.objectStore("fans").put(fan(1, 2, 10)); tx.oncomplete = () => { r.result.close(); resolve(); }; };
    });
    const again = await GraphStore.open();
    expect((await again.allFans()).map((f) => f.fanId)).toEqual([1]);
    expect(await again.allFollows()).toEqual([]);
  });
});
