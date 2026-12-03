// The listen log's database (009 AC-4, AC-5; 027: the graph left it): IndexedDB in the extension origin. fake-indexeddb stands in.
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { beforeEach, describe, expect, it } from "vitest";
import { GRAPH_DB, GraphStore } from "./graphStore";
import { graphCounts, seedGraph } from "../../tests/graphRaw";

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

  it("caps and ages the listen log", async () => {
    for (let i = 0; i < 12; i++) await store.putListen({ key: `a${i}`, at: 1_000 + i, seconds: 30, outcome: "ended" }, { cap: 10, maxAgeMs: 100 });
    const rows = await store.listens(0);
    expect(rows.length).toBe(10);
    expect(rows[0]!.key).toBe("a2");
    await store.putListen({ key: "aNew", at: 2_000, seconds: 3, outcome: "skipped" }, { cap: 10, maxAgeMs: 100 });
    expect((await store.listens(0)).every((r) => r.at >= 1_900)).toBe(true);
  });
  it("027: bytes is the listen log's own size, whatever the graph's stores still hold", async () => {
    await seedGraph();
    expect(await store.bytes()).toBe(0);
    await store.putListen({ key: "a1", at: 1, seconds: 1, outcome: "ended" }, { cap: 10, maxAgeMs: 1e9 });
    expect(await store.bytes()).toBe(JSON.stringify((await store.listens(0))[0]).length);
  });
  it("forget leaves no store behind, the plays included, and the database reopens empty", async () => {
    await seedGraph(); await store.putListen({ key: "a1", at: 1, seconds: 1, outcome: "ended" }, { cap: 10, maxAgeMs: 1e9 });
    await store.forget();
    expect(await graphCounts()).toEqual([0, 0, 0, 0]);
    expect(await store.listens(0)).toEqual([]);
    expect(await store.bytes()).toBe(0);
    store.close();
    expect(await (await GraphStore.open()).listens(0)).toEqual([]);
  });
  it("012: a version 1 database opens as version 2 with its plays kept (the follows store is still made: no version bump, 027)", async () => {
    store.close();
    Object.defineProperty(globalThis, "indexedDB", { value: new IDBFactory(), configurable: true });
    await new Promise<void>((resolve) => {
      const r = indexedDB.open(GRAPH_DB, 1);
      r.onupgradeneeded = () => { const db = r.result; const fans = db.createObjectStore("fans", { keyPath: "fanId" }); fans.createIndex("shared", "shared"); fans.createIndex("fetchedAt", "fetchedAt"); db.createObjectStore("fetches", { keyPath: "fanId" }); db.createObjectStore("items", { keyPath: "key" }); db.createObjectStore("listen", { keyPath: "id", autoIncrement: true }).createIndex("at", "at"); };
      r.onsuccess = () => { const tx = r.result.transaction("listen", "readwrite"); tx.objectStore("listen").add({ key: "a1", at: 5, seconds: 9, outcome: "ended" }); tx.oncomplete = () => { r.result.close(); resolve(); }; };
    });
    const again = await GraphStore.open();
    expect((await again.listens(0)).map((r) => r.key)).toEqual(["a1"]);
    expect(await graphCounts()).toEqual([0, 0, 0, 0]);   // all four stores exist, the follows store among them
  });
});
