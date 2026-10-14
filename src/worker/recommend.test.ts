// The recommendations hub in the worker (009 AC-4, AC-5, AC-6, AC-10, AC-19): graph writes and
// reads for the pass, Generate through the offscreen model worker, the listen log, Forget.
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { beforeEach, describe, expect, it } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { RecommendHub } from "./recommend";
import { GraphStore } from "../recommend/graphStore";
import { putCollectors } from "../feed/collectorsStore";
import type { WorkerToFeed, WorkerToOffscreen } from "../messages";

const NOW = 1_757_500_000_000;
const port = () => { const sent: WorkerToFeed[] = []; return { sent, postMessage: (m: unknown) => { sent.push(m as WorkerToFeed); } }; };
const fan = (fanId: number, shared = 1) => ({ fanId, slug: `f${fanId}`, fetchedAt: NOW, items: [{ key: "aX", month: 202609 }], shared, source: "buyers" as const });
const item = { key: "aX", type: "a" as const, id: 1, bandId: 1, artId: 1, title: "X", artist: "x", supporters: 3, seenAt: NOW };

describe("RecommendHub", () => {
  let hub: RecommendHub; let off: WorkerToOffscreen[]; let feeds: WorkerToFeed[]; let store: GraphStore;
  beforeEach(async () => {
    fakeBrowser.reset(); Object.defineProperty(globalThis, "indexedDB", { value: new IDBFactory(), configurable: true });
    off = []; feeds = [];
    store = await GraphStore.open();
    hub = new RecommendHub({ store: async () => store, toOffscreen: async (m) => { off.push(m); }, broadcastFeeds: (m) => { feeds.push(m); }, now: () => NOW, budgetBytes: 10_000_000 });
    await fakeBrowser.storage.local.set({ "collection:9": { writtenAt: NOW, owned: ["aA"], wishlisted: ["aW"], following: [7], purchasedAt: { aA: NOW - 1 } } });
    await putCollectors("aA", { fanIds: [1, 2], total: 2, complete: true }, NOW);
  });

  it("writes fans, items and fetch records from the pass, and answers fetch states and counts", async () => {
    const p = port();
    expect(hub.onFeed(p, { type: "graphWrite", fans: [fan(1)], items: [item], fetch: { fanId: 5, fetchedAt: NOW, state: "nodata" } })).toBe(true);
    await hub.idle();
    expect((await store.getFans([1])).length).toBe(1);
    expect(await store.fetchState(5)).toMatchObject({ state: "nodata" });
    hub.onFeed(p, { type: "graphRead", kind: "fetchStates", requestId: 3 });
    await hub.idle();
    expect(p.sent.at(-1)).toMatchObject({ type: "graph", requestId: 3, fetchStates: [{ fanId: 1, state: "ok" }, { fanId: 5, state: "nodata" }] });
    hub.onFeed(p, { type: "graphRead", kind: "counts", requestId: 4 });
    await hub.idle();
    expect(p.sent.at(-1)).toMatchObject({ type: "graph", requestId: 4, counts: { fans: 1, items: 1 } });
  });
  it("a player message it does not own is not handled", () => {
    expect(hub.onFeed(port(), { type: "hostPlaying" })).toBe(false);
  });
  it("Generate sends the snapshot and settings to the model worker, stores the result and broadcasts; a failure keeps the old result; cancel forwards", async () => {
    const p = port();
    hub.onFeed(p, { type: "graphWrite", fans: [fan(1)], items: [item] });
    const settings = { what: "both" as const, taste: 1 as const, seed: "all" as const };
    hub.onFeed(p, { type: "generate", fanId: 9, settings });
    await hub.idle();
    expect(off.at(-1)).toMatchObject({ type: "model", command: "generate", settings, now: NOW });
    expect(feeds.at(-1)).toMatchObject({ type: "generateState", state: "running" });
    // aY is not in the graph's item store but the feed's release cache knows it: the card draws from there, with the buyer list's total as its supporters.
    await fakeBrowser.storage.local.set({ "release:aY": { v: 2, writtenAt: NOW, lastUsedAt: NOW, release: { key: "aY", type: "a", id: 2, albumId: 2, bandId: 5, title: "Y", artist: "y", trackCount: 1, tracks: [], artId: 7, label: "", releaseDate: 0 } } });
    await putCollectors("aY", { fanIds: [1, 2, 3], total: 3, complete: true }, NOW);
    // aX is in the item store with 3 supporters from a fan page, but its buyer list knows 5: the card shows the larger (usability run 2, 2026-09-14: "0 supporters" on every card).
    await putCollectors("aX", { fanIds: [1, 2, 3, 4, 5], total: 5, complete: true }, NOW);
    // aZ has only a buyer list with the item's band: ids alone, so the feed can ask for the release.
    await putCollectors("aZ", { fanIds: [1], total: 1, complete: true }, NOW, 777);
    const result = { releases: [{ key: "aX", score: 0.5, neighbours: 1, shared: 1 }, { key: "aY", score: 0.4, neighbours: 1, shared: 1 }, { key: "aZ", score: 0.1, neighbours: 1, shared: 1 }], fans: [{ fanId: 1, slug: "f1", score: 0.2, shared: 1, unowned: 1, items: ["aX", "aQ"] }], score: { heldOut: 0, recovered: 0, k: 100 }, graph: { fans: 1, items: 1 } };
    expect(hub.onOffscreen({ type: "modelResult", result })).toBe(true);
    await hub.idle();
    const stored = (await fakeBrowser.storage.local.get("recommend:result:9"))["recommend:result:9"] as { v: number; generatedAt: number; releases: unknown[]; settings: unknown };
    expect(stored).toMatchObject({ v: 2, generatedAt: NOW, settings, releases: [{ ...result.releases[0], item: { type: "a", id: 1, bandId: 1, artId: 1, title: "X", artist: "x", supporters: 5 } }, { ...result.releases[1], item: { type: "a", id: 2, bandId: 5, artId: 7, title: "Y", artist: "y", supporters: 3 } }, { ...result.releases[2], item: { type: "a", id: 0, bandId: 777, artId: 0, title: "", artist: "", supporters: 1 } }], fans: [{ fanId: 1, items: [{ key: "aX", type: "a", id: 1, bandId: 1, artId: 1, title: "X", artist: "x" }] }], graph: { fans: 1, items: 1, extendedAt: NOW } });
    expect(feeds.at(-1)).toMatchObject({ type: "generateState", state: "done" });
    hub.onFeed(p, { type: "generate", fanId: 9, settings });
    await hub.idle();
    hub.onOffscreen({ type: "modelError" });
    await hub.idle();
    expect(((await fakeBrowser.storage.local.get("recommend:result:9"))["recommend:result:9"] as { releases: unknown[] }).releases.length).toBe(3);
    expect(feeds.at(-1)).toMatchObject({ type: "generateState", state: "failed" });
    hub.onFeed(p, { type: "generate", fanId: 9, settings }); await hub.idle();
    hub.onFeed(p, { type: "cancelGenerate" }); await hub.idle();
    expect(off.at(-1)).toEqual({ type: "model", command: "cancel" });
    expect(feeds.at(-1)).toMatchObject({ type: "generateState", state: "cancelled" });
  });
  it("the listen log: a play past the seen mark that ends is `ended`, one left for another is `skipped` with its seconds, one that never reached the mark writes nothing; a seen play with a fan id is an engaged note", async () => {
    hub.track({ kind: "tick", key: "a1", position: 1 });
    hub.track({ kind: "seen", key: "a1", fanId: 9 });
    await hub.idle();
    expect(((await fakeBrowser.storage.local.get("recommend:pass:9"))["recommend:pass:9"] as { engaged: string[] }).engaged).toEqual(["a1"]);
    hub.track({ kind: "ended", key: "a1" });
    await hub.idle();
    hub.track({ kind: "tick", key: "aA", position: 1 });
    hub.track({ kind: "tick", key: "aB", position: 2 });        // aA never reached the mark: no row
    hub.track({ kind: "seen", key: "aB" });
    hub.track({ kind: "tick", key: "aB", position: 40 });
    hub.track({ kind: "ended", key: "aB" });
    hub.track({ kind: "seen", key: "aC" });
    hub.track({ kind: "tick", key: "aC", position: 12 });
    hub.track({ kind: "tick", key: "aD", position: 0 });        // left aC at 12 s
    await hub.idle();
    const rows = await store.listens(0);
    expect(rows.map((r) => [r.key, r.outcome, r.seconds])).toEqual([["a1", "ended", 1], ["aB", "ended", 40], ["aC", "skipped", 12]]);
    expect(rows.every((r) => r.at === NOW)).toBe(true);
  });
  it("Forget empties the graph and every key of the feature, then says what it freed", async () => {
    const p = port();
    hub.onFeed(p, { type: "graphWrite", fans: [fan(1)], items: [item] });
    await fakeBrowser.storage.local.set({ "recommend:result:9": { v: 1 }, "recommend:negatives:9": { writtenAt: 1, items: [], fans: [] }, "recommend:pass:9": { phase: "fans" }, ratelimit: { events: [] }, pass: { holder: "x" }, "collectors:aA": { fanIds: [1] }, settings: { enabled: true, background: true, recommend: true, recommendExplore: "wide" } });
    hub.track({ kind: "seen", key: "aA" }); hub.track({ kind: "tick", key: "aA", position: 5 }); hub.track({ kind: "ended", key: "aA" });
    await hub.idle();
    await fakeBrowser.storage.local.set({ "band:77": { v: 2, checkedAt: NOW, newestAt: null, name: "B", kind: "artist", count: 0, releases: [] } }); // 010: the band cache goes with the rest
    await fakeBrowser.storage.local.set({ "heard:9": { writtenAt: 1, keys: { aA: 1 } }, "heard:seeded:9": 1 });
    hub.onFeed(p, { type: "forget" });
    await hub.idle();
    expect(await store.allFans()).toEqual([]); expect(await store.allItems()).toEqual([]); expect(await store.allFetches()).toEqual([]); expect(await store.listens(0)).toEqual([]);
    const all = await fakeBrowser.storage.local.get(null);
    expect(Object.keys(all).filter((k) => k.startsWith("recommend:") || k === "ratelimit" || k === "pass")).toEqual([]);
    expect(all.settings).toMatchObject({ recommend: false, recommendExplore: "normal" });
    expect(all["collectors:aA"]).toBeUndefined(); // the buyer lists go too (security review 2026-09-10 night)
    expect(feeds.at(-1)).toMatchObject({ type: "forgotten" });
    expect((feeds.at(-1) as { bytes: number }).bytes).toBeGreaterThan(0);
    expect((await fakeBrowser.storage.local.get("band:77"))["band:77"]).toBeUndefined();
    // 011: the heard record was seeded from the listen log; it goes with it (security review 2026-10-14).
    expect(Object.keys(all).filter((k) => k.startsWith("heard:"))).toEqual([]);
  });
  it("sweeps to the budget after a write", async () => {
    hub = new RecommendHub({ store: async () => store, toOffscreen: async (m) => { off.push(m); }, broadcastFeeds: (m) => { feeds.push(m); }, now: () => NOW, budgetBytes: 150, sweepEvery: 1 });
    const p = port();
    hub.onFeed(p, { type: "graphWrite", fans: [fan(1, 1), fan(2, 5), fan(3, 2)] });
    await hub.idle();
    expect((await store.allFans()).map((f) => f.fanId)).toEqual([2]);
  });
  it("a fan's photo id from a list is patched onto the row already in the graph and rides the result's fans; a fan the graph does not hold gets no row (2026-09-10 night)", async () => {
    const p = port();
    hub.onFeed(p, { type: "graphWrite", fans: [fan(1)], items: [item] });
    hub.onFeed(p, { type: "graphWrite", fanImages: [{ fanId: 1, imageId: 77 }, { fanId: 9, imageId: 5 }] });
    await hub.idle();
    expect((await store.getFans([1]))[0]!.imageId).toBe(77);
    expect(await store.getFans([9])).toEqual([]);
    hub.onFeed(p, { type: "generate", fanId: 9, settings: { what: "both", taste: 1, seed: "all" } });
    await hub.idle();
    expect(hub.onOffscreen({ type: "modelResult", result: { releases: [], fans: [{ fanId: 1, slug: "f1", score: 0.2, shared: 1, unowned: 0, items: ["aX"] }], score: null, graph: { fans: 1, items: 1, extendedAt: NOW } } })).toBe(true);
    await hub.idle();
    const stored = (await fakeBrowser.storage.local.get("recommend:result:9"))["recommend:result:9"] as { fans: Array<{ fanId: number; imageId?: number }> };
    expect(stored.fans[0]).toMatchObject({ fanId: 1, imageId: 77 });
  });
  it("the snapshot sends a seed's buyer list whole, and of every other list only the buyers the graph holds a page for, with the list's full count beside it (2026-09-14: the whole lists put the extension process out of memory)", async () => {
    const p = port();
    hub.onFeed(p, { type: "graphWrite", fans: [fan(1), fan(2)], items: [item] });
    await putCollectors("aX", { fanIds: [1, 7, 8, 9], total: 4, complete: true }, NOW);
    hub.onFeed(p, { type: "generate", fanId: 9, settings: { what: "both", taste: 1, seed: "all" } });
    await hub.idle();
    const msg = off.at(-1) as { snapshot: { buyers: Record<string, number[]>; buyerCounts?: Record<string, number> } };
    expect(msg.snapshot.buyers.aA).toEqual([1, 2]); // the person's own item: whole
    expect(msg.snapshot.buyers.aX).toEqual([1]); // a feed story's list: fan 1 has a page, 7, 8 and 9 do not
    expect(msg.snapshot.buyerCounts?.aX).toBe(4);
  });

  it("2026-09-15: a modelError's reason reaches the feeds as the failed state's reason", async () => {
    const p = port();
    hub.onFeed(p, { type: "generate", fanId: 9, settings: { what: "both", taste: 1, seed: "all" } });
    await hub.idle();
    hub.onOffscreen({ type: "modelError", reason: "snapshot: tags.a1.0 too_big" });
    await hub.idle();
    expect(feeds.at(-1)).toEqual({ type: "generateState", state: "failed", reason: "snapshot: tags.a1.0 too_big" });
  });
  it("010 B1: the snapshot carries the person's band ids, the cached labels and tags, the band store and the page's followed bands, bounded", async () => {
    const { putBand } = await import("../recommend/bandStore");
    const { putRelease } = await import("../feed/releaseCache");
    await fakeBrowser.storage.local.set({ "collection:9": { writtenAt: NOW, owned: ["aA"], wishlisted: ["aW"], following: [7], purchasedAt: { aA: NOW - 1 }, bandIds: { aA: 5, aW: 6 } } });
    await putRelease({ key: "aA", type: "a", id: 1, albumId: 1, bandId: 5, title: "A", artist: "a", trackCount: 0, tracks: [], artId: 0, label: "L", releaseDate: 0, labelId: 77, tags: [{ name: "ambient", slug: "ambient" }, { name: "drone", slug: "drone" }] }, NOW);
    await putBand({ id: 3, name: "Band 3", kind: "artist", dropped: 0, releases: [{ key: "a31", type: "a", title: "T", artist: "Band 3", artId: 1, bandId: 3, releasedAt: NOW - 1 }] }, NOW);
    const p = port();
    hub.onFeed(p, { type: "graphWrite", fans: [fan(1)], items: [item] });
    hub.onFeed(p, { type: "generate", fanId: 9, settings: { what: "both", taste: 1, seed: "all" }, followedBands: [6] });
    await hub.idle();
    const m = off.at(-1) as Extract<WorkerToOffscreen, { type: "model" }>;
    expect(m.snapshot?.bandIds).toEqual({ aA: 5, aW: 6 });
    expect(m.snapshot?.labels).toEqual({ aA: 77 });
    expect(m.snapshot?.tags).toEqual({ aA: ["ambient", "drone"] });
    expect(m.snapshot?.bands).toEqual({ "3": { id: 3, name: "Band 3", kind: "artist", releases: [{ key: "a31", releasedAt: NOW - 1 }] } });
    expect(m.snapshot?.followedBands).toEqual([6]);
  });
  it("010 B2: the result record keeps each release's reason and band, each fan's labels and bands, and the walk's score; a v1 record still reads", async () => {
    const { readResult } = await import("../recommend/stores");
    const p = port();
    hub.onFeed(p, { type: "graphWrite", fans: [fan(1)], items: [item] });
    hub.onFeed(p, { type: "generate", fanId: 9, settings: { what: "both", taste: 1, seed: "all" } });
    await hub.idle();
    const result = { releases: [{ key: "a1", score: 0.5, neighbours: 1, shared: 1, bandId: 1, reason: { form: "band" as const, name: "Band 1", fans: 2 } }], fans: [{ fanId: 1, slug: "f1", score: 0.2, shared: 1, unowned: 1, items: ["a1"], labels: 2, bands: 3, total: 40 }], score: { heldOut: 10, recovered: 2, k: 100, walk: { heldOut: 10, recovered: 1, k: 100 } }, graph: { fans: 1, items: 1 } };
    expect(hub.onOffscreen({ type: "modelResult", result })).toBe(true);
    await hub.idle();
    const stored = await readResult(9);
    expect(stored?.v).toBe(2);
    expect(stored?.releases[0]).toMatchObject({ key: "a1", bandId: 1, reason: { form: "band", name: "Band 1", fans: 2 } });
    expect(stored?.fans[0]).toMatchObject({ fanId: 1, labels: 2, bands: 3, total: 40 });
    expect(stored?.score).toEqual({ heldOut: 10, recovered: 2, k: 100, walk: { heldOut: 10, recovered: 1, k: 100 } });
    await fakeBrowser.storage.local.set({ "recommend:result:9": { v: 1, generatedAt: NOW, settings: { what: "both", taste: 1, seed: "all" }, graph: { fans: 1, items: 1, extendedAt: NOW }, score: null, releases: [{ key: "a1", score: 0.5, neighbours: 1, shared: 1 }], fans: [] } });
    expect((await readResult(9))?.releases[0]).toMatchObject({ key: "a1", neighbours: 1 });
  });
  it("seeds the heard record once per fan from the plays the listen log remembers (011 AC-9)", async () => {
    await store.putListen({ key: "a5", at: NOW - 1000, seconds: 30, outcome: "ended" }, { cap: 100, maxAgeMs: 1e12 });
    await store.putListen({ key: "t6", at: NOW - 500, seconds: 4, outcome: "skipped" }, { cap: 100, maxAgeMs: 1e12 });
    hub.seedHeard(9); hub.seedHeard(9);
    await hub.idle();
    const heard = (await fakeBrowser.storage.local.get("heard:9"))["heard:9"] as { keys: Record<string, number> };
    expect(Object.keys(heard.keys).sort()).toEqual(["a5", "t6"]);
    await store.putListen({ key: "t7", at: NOW, seconds: 9, outcome: "ended" }, { cap: 100, maxAgeMs: 1e12 });
    hub.seedHeard(9);
    await hub.idle();
    const again = (await fakeBrowser.storage.local.get("heard:9"))["heard:9"] as { keys: Record<string, number> };
    expect(again.keys.t7).toBeUndefined();
  });
});
