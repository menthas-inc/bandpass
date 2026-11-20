// The recommendations hub in the worker (009 AC-4, AC-5, AC-6, AC-10, AC-19): graph writes and
// reads for the pass, Generate through the offscreen model worker, the listen log, Forget.
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { beforeEach, describe, expect, it } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { RecommendHub } from "./recommend";
import { GraphStore } from "../recommend/graphStore";
import { putCollectors } from "../feed/collectorsStore";
import { LikeListsSchema } from "../recommend/stores";
import type { LikeAnswer, Liked } from "../sync/lists";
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
  it("021/006 Local from the server: a list that carries its own words draws the card with them when the graph has never seen the album", async () => {
    const answer = { built_at: NOW - 1_000, items: [
      { album_id: 11, band_id: 5, score: 1, reasons: [], title: "Plant Up", artist: "Lo Kindre", art_id: 77 },
      { album_id: 12, band_id: 6, score: 0.9, reasons: [] },
      { album_id: 13, score: 0.8, reasons: [], title: "No band id" },
    ] };
    hub = new RecommendHub({ store: async () => store, toOffscreen: async (m) => { off.push(m); }, broadcastFeeds: (m) => { feeds.push(m); }, now: () => NOW, budgetBytes: 10_000_000, fetchLocal: async () => answer });
    hub.onFeed(port(), { type: "generate", fanId: 9, settings: { what: "local", taste: 1, seed: "all" } }); await hub.idle();
    const rec = (await fakeBrowser.storage.local.get("recommend:result:9"))["recommend:result:9"] as { releases: Array<{ key: string; item?: { type: string; id: number; bandId: number; artId: number; title: string; artist: string } }> };
    expect(rec.releases.find((r) => r.key === "a11")!.item).toMatchObject({ type: "a", id: 11, bandId: 5, artId: 77, title: "Plant Up", artist: "Lo Kindre" });
    expect(rec.releases.find((r) => r.key === "a12")!.item?.title ?? "").toBe("");   // no words: as before, the card waits for its details
    expect(rec.releases.find((r) => r.key === "a13")!.item).toBeUndefined();   // a card cannot play without its band
  });
  it("006 Local from the server: the list's own age and a server that did not answer go on the record as a note; no list has its own line", async () => {
    let answer: unknown = { built_at: NOW - 6 * 86_400_000, items: [{ album_id: 11, band_id: 5, score: 1, reasons: [] }] };
    const { LocalNote } = await import("../sync/lists");
    hub = new RecommendHub({ store: async () => store, toOffscreen: async (m) => { off.push(m); }, broadcastFeeds: (m) => { feeds.push(m); }, now: () => NOW, budgetBytes: 10_000_000,
      fetchLocal: async (fanId) => { expect(fanId).toBe(9); if (answer instanceof Error) throw answer; return answer; } });
    const settings = { what: "local" as const, taste: 1 as const, seed: "all" as const };
    const note = async () => ((await fakeBrowser.storage.local.get("recommend:result:9"))["recommend:result:9"] as { note?: string }).note;
    hub.onFeed(port(), { type: "generate", fanId: 9, settings }); await hub.idle();
    expect(await note()).toMatch(/^Last built \d{1,2} [A-Z][a-z]{2}$/);
    answer = { built_at: NOW - 1_000, from_cache: true, items: [{ album_id: 11, band_id: 5, score: 1, reasons: [] }] };
    hub.onFeed(port(), { type: "generate", fanId: 9, settings }); await hub.idle();
    expect(await note()).toMatch(/^Last built .+, the server did not answer$/);
    answer = { built_at: NOW - 1_000, items: [{ album_id: 11, band_id: 5, score: 1, reasons: [] }] };
    hub.onFeed(port(), { type: "generate", fanId: 9, settings }); await hub.idle();
    expect(await note()).toBeUndefined();
    answer = new LocalNote("No list yet."); feeds.length = 0;
    hub.onFeed(port(), { type: "generate", fanId: 9, settings }); await hub.idle();
    expect(feeds.at(-1)).toEqual({ type: "generateState", state: "failed", reason: "No list yet." });
  });
  it("021 the nightly list with an album's words reads as before: the same keys, bands and reasons; its words go only onto the card, as any card's do (2026-11-19), and no other field of it is kept", async () => {
    const { readFileSync } = await import("node:fs");
    const list = (JSON.parse(readFileSync("tests/fixtures/phone-wire.json", "utf8")) as { recs: unknown }).recs;
    hub = new RecommendHub({ store: async () => store, toOffscreen: async (m) => { off.push(m); }, broadcastFeeds: (m) => { feeds.push(m); }, now: () => NOW, budgetBytes: 10_000_000, fetchLocal: async () => list });
    hub.onFeed(port(), { type: "generate", fanId: 9, settings: { what: "local", taste: 1, seed: "all" } }); await hub.idle();
    expect(feeds.at(-1)).toMatchObject({ type: "generateState", state: "done" });
    const stored = (await fakeBrowser.storage.local.get("recommend:result:9"))["recommend:result:9"] as { releases: Array<{ key: string; bandId?: number; reason?: unknown }> };
    expect(stored.releases.map((r) => [r.key, r.bandId])).toEqual([["a100", 7], ["a101", 8], ["a102", undefined]]);
    expect(stored.releases[0]!.reason).toEqual({ form: "local", text: "bought by fans who buy what you buy" });
    // The card's own fields (title, artist, art) are the list's since 2026-11-19, so the top card does not read "Loading the
    // details" while the album is new to the graph; an album with no band id draws no card, and nothing else of an item is kept.
    expect((stored.releases[0] as { item?: { title?: string } }).item?.title).toBe("Album");
    expect(JSON.stringify(stored)).not.toMatch(/No band|"track_id"|"art_id"|"label_id"|"age_days"/);
  });
  it("015 Local asks the laptop's service instead of the model, draws each album by its band with the service's reason, and an unreachable service fails and keeps the list", async () => {
    let answer: unknown = { served: "model", items: [{ album_id: 11, band_id: 5, score: 1.2, rank: 1, reasons: ["you own 2 from this band"] }, { album_id: 12, band_id: 6, score: 0.5, rank: 2, reasons: [] }] };
    hub = new RecommendHub({ store: async () => store, toOffscreen: async (m) => { off.push(m); }, broadcastFeeds: (m) => { feeds.push(m); }, now: () => NOW, budgetBytes: 10_000_000,
      fetchLocal: async () => { if (answer instanceof Error) throw answer; return answer; } });
    const settings = { what: "local" as const, taste: 1 as const, seed: "all" as const };
    hub.onFeed(port(), { type: "generate", fanId: 9, settings });
    await hub.idle();
    expect(off.filter((m) => m.type === "model")).toEqual([]);
    expect(feeds.at(-1)).toMatchObject({ type: "generateState", state: "done" });
    const rec = (await fakeBrowser.storage.local.get("recommend:result:9"))["recommend:result:9"] as { releases: Array<{ key: string; bandId?: number; reason?: unknown; item?: { bandId: number; id: number } }>; settings: { what: string } };
    expect(rec.settings.what).toBe("local");
    expect(rec.releases.map((r) => r.key)).toEqual(["a11", "a12"]);
    expect(rec.releases[0]).toMatchObject({ bandId: 5, reason: { form: "local", text: "you own 2 from this band" }, item: { type: "a", id: 11, bandId: 5 } });
    expect(rec.releases[1]).toMatchObject({ reason: { form: "local", text: "from your local model" }, item: { id: 12, bandId: 6 } });
    // A malformed answer and an unreachable service both fail the Build with a reason; the stored list stays.
    for (const bad of [{ items: [{ album_id: "x" }] }, new TypeError("refused")]) {
      answer = bad;
      hub.onFeed(port(), { type: "generate", fanId: 9, settings });
      await hub.idle();
      expect(feeds.at(-1)).toMatchObject({ type: "generateState", state: "failed", reason: "Local: the service did not answer" });
      expect(((await fakeBrowser.storage.local.get("recommend:result:9"))["recommend:result:9"] as { releases: unknown[] }).releases.length).toBe(2);
    }
  });
  it("Generate sends the snapshot and settings to the model worker, stores the result and broadcasts; a failure keeps the old result; cancel forwards", async () => {
    const p = port();
    hub.onFeed(p, { type: "graphWrite", fans: [fan(1)], items: [item] });
    const settings = { what: "albums" as const, taste: 1 as const, seed: "all" as const };
    hub.onFeed(p, { type: "generate", fanId: 9, settings });
    await hub.idle();
    expect(off.at(-1)).toMatchObject({ type: "model", command: "generate", settings, now: NOW });
    // Live pass 2026-11-19: a build counts its own three steps: reading what Bandpass holds, ranking, saving the list.
    const steps = () => feeds.filter((f) => (f as { type: string }).type === "generateState").map((f) => (f as { progress?: { done: number; of: number } }).progress);
    expect(steps()).toEqual([{ done: 0, of: 3 }, { done: 1, of: 3 }]);
    hub.onOffscreen({ type: "modelProgress", done: 0, of: 1 }); await hub.idle();
    expect(steps().at(-1)).toEqual({ done: 1, of: 3 });                              // the model's own mark is the ranking step
    // aY is not in the graph's item store but the feed's release cache knows it: the card draws from there, with the buyer list's total as its supporters.
    await fakeBrowser.storage.local.set({ "release:aY": { v: 2, writtenAt: NOW, lastUsedAt: NOW, release: { key: "aY", type: "a", id: 2, albumId: 2, bandId: 5, title: "Y", artist: "y", trackCount: 1, tracks: [], artId: 7, label: "", releaseDate: 0 } } });
    await putCollectors("aY", { fanIds: [1, 2, 3], total: 3, complete: true }, NOW);
    // aX is in the item store with 3 supporters from a fan page, but its buyer list knows 5: the card shows the larger (usability run 2, 2026-09-14: "0 supporters" on every card).
    await putCollectors("aX", { fanIds: [1, 2, 3, 4, 5], total: 5, complete: true }, NOW);
    // aZ has only a buyer list with the item's band: ids alone, so the feed can ask for the release.
    await putCollectors("aZ", { fanIds: [1], total: 1, complete: true }, NOW, 777);
    const result = { releases: [{ key: "aX", score: 0.5, neighbours: 1, shared: 1 }, { key: "aY", score: 0.4, neighbours: 1, shared: 1 }, { key: "aZ", score: 0.1, neighbours: 1, shared: 1 }], fans: [{ fanId: 1, slug: "f1", score: 0.2, shared: 1, unowned: 1, items: ["aX", "aQ"] }], score: null, graph: { fans: 1, items: 1 } };
    expect(hub.onOffscreen({ type: "modelResult", result })).toBe(true);
    await hub.idle();
    const stored = (await fakeBrowser.storage.local.get("recommend:result:9"))["recommend:result:9"] as { v: number; generatedAt: number; releases: unknown[]; settings: unknown };
    expect(stored).toMatchObject({ v: 3, generatedAt: NOW, settings, releases: [{ ...result.releases[0], item: { type: "a", id: 1, bandId: 1, artId: 1, title: "X", artist: "x", supporters: 5 } }, { ...result.releases[1], item: { type: "a", id: 2, bandId: 5, artId: 7, title: "Y", artist: "y", supporters: 3 } }, { ...result.releases[2], item: { type: "a", id: 0, bandId: 777, artId: 0, title: "", artist: "", supporters: 1 } }], fans: [{ fanId: 1, items: [{ key: "aX", type: "a", id: 1, bandId: 1, artId: 1, title: "X", artist: "x" }] }], graph: { fans: 1, items: 1, extendedAt: NOW } });
    expect(steps().at(-2)).toEqual({ done: 2, of: 3 });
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
  it("019: Like sends the seed to the model, stores its list under its own key with catalogue fields, never the Recs result nor a Build; one build at a time; cancel and errors on its own channel", async () => {
    const p = port();
    hub.onFeed(p, { type: "graphWrite", fans: [fan(1)], items: [item] });
    const like = { kind: "release" as const, key: "aS", bandId: 4, title: "Seed", artist: "Band" };
    hub.onFeed(p, { type: "like", fanId: 9, like });
    await hub.idle();
    expect(off.at(-1)).toMatchObject({ type: "model", command: "like", like, now: NOW });
    expect(feeds.at(-1)).toEqual({ type: "likeState", state: "running" });
    // A Recs Build while Like runs is refused on its own channel, and the reverse.
    const settings = { what: "albums" as const, taste: 1 as const, seed: "all" as const };
    hub.onFeed(p, { type: "generate", fanId: 9, settings }); await hub.idle();
    expect(feeds.at(-1)).toMatchObject({ type: "generateState", state: "failed", reason: "like-running" });
    expect(off.filter((m) => m.type === "model" && m.command === "generate")).toEqual([]);
    await putCollectors("aX", { fanIds: [1, 2], total: 2, complete: true }, NOW);
    expect(hub.onOffscreen({ type: "likeResult", releases: [{ key: "aX", score: 0.4, fans: 2, bandId: 1, trackBuyers: [[5, 1]] }], graph: { fans: 3, items: 4 } })).toBe(true);
    await hub.idle();
    const rec = ((await fakeBrowser.storage.local.get("recommend:like:9"))["recommend:like:9"] as unknown[])[0];
    expect(rec).toMatchObject({ v: 1, builtAt: NOW, seed: like, graph: { fans: 3, items: 4 }, releases: [{ key: "aX", score: 0.4, neighbours: 2, shared: 0, bandId: 1, reason: { form: "walk", fans: 2 }, trackBuyers: [[5, 1]], item: { type: "a", id: 1, bandId: 1, title: "X", supporters: 3 } }] });
    expect(JSON.stringify(rec)).not.toMatch(/bandcamp\.com|https?:/);
    expect((await fakeBrowser.storage.local.get("recommend:result:9"))["recommend:result:9"]).toBeUndefined();
    expect(Object.keys(await fakeBrowser.storage.local.get(null)).filter((k) => k.startsWith("metrics:builds"))).toEqual([]);
    expect(feeds.at(-1)).toEqual({ type: "likeState", state: "done" });
    // A Build pending refuses a Like; a reset fails only the pending channel.
    hub.onFeed(p, { type: "generate", fanId: 9, settings }); await hub.idle();
    hub.onFeed(p, { type: "like", fanId: 9, like }); await hub.idle();
    expect(feeds.at(-1)).toEqual({ type: "likeState", state: "refused", reason: "build-running" });
    hub.onOffscreenReset();
    expect(feeds.at(-1)).toMatchObject({ type: "generateState", state: "failed" });
    hub.onFeed(p, { type: "like", fanId: 9, like }); await hub.idle();
    hub.onOffscreen({ type: "modelError", reason: "x" }); await hub.idle();
    expect(feeds.at(-1)).toMatchObject({ type: "likeState", state: "failed" });
    hub.onFeed(p, { type: "like", fanId: 9, like }); await hub.idle();
    hub.onFeed(p, { type: "cancelLike" }); await hub.idle();
    expect(off.at(-1)).toEqual({ type: "model", command: "cancel" });
    expect(feeds.at(-1)).toEqual({ type: "likeState", state: "cancelled" });
    // A Like answer arriving while nothing is pending is dropped; an empty walk keeps the previous list and says why (AC-13).
    hub.onOffscreen({ type: "likeResult", releases: [], graph: { fans: 0, items: 0 } }); await hub.idle();
    hub.onFeed(p, { type: "like", fanId: 9, like }); await hub.idle();
    hub.onOffscreen({ type: "likeResult", releases: [], graph: { fans: 0, items: 0 } }); await hub.idle();
    expect(feeds.at(-1)).toEqual({ type: "likeState", state: "failed", reason: "empty" });
    expect(((await fakeBrowser.storage.local.get("recommend:like:9"))["recommend:like:9"] as Array<{ releases: unknown[] }>)[0]!.releases.length).toBe(1);
    // 2026-11-17: several lists, newest first, one per seed; a seed found again replaces its own list.
    const keys = async () => ((await fakeBrowser.storage.local.get("recommend:like:9"))["recommend:like:9"] as Array<{ seed: { key: string } }>).map((r) => r.seed.key);
    const land = async (key: string) => { hub.onFeed(p, { type: "like", fanId: 9, like: { ...like, key } }); await hub.idle(); hub.onOffscreen({ type: "likeResult", releases: [{ key: "a5", score: 0.4, fans: 2, bandId: 1 }], graph: { fans: 3, items: 4 } }); await hub.idle(); };
    await land("a1"); await land("a2");
    expect(await keys()).toEqual(["a2", "a1"]);
    await land("a1");
    expect(await keys()).toEqual(["a1", "a2"]);
    // An artist and a label seed have no key: each is its own list by kind and band.
    for (const [kind, bandId] of [["band", 4], ["band", 5], ["label", 4]] as const) { hub.onFeed(p, { type: "like", fanId: 9, like: { ...like, kind, key: null, bandId } }); await hub.idle(); hub.onOffscreen({ type: "likeResult", releases: [{ key: "a5", score: 0.4, fans: 2, bandId: 1 }], graph: { fans: 3, items: 4 } }); await hub.idle(); }
    expect(await keys()).toEqual([null, null, null, "a1", "a2"]);
    for (let i = 0; i < 12; i++) await land(`a${100 + i}`);
    expect((await keys()).length).toBe(10);
    // Forget removes the Like list with the rest (AC-17).
    hub.onFeed(p, { type: "forget" }); await hub.idle();
    expect((await fakeBrowser.storage.local.get("recommend:like:9"))["recommend:like:9"]).toBeUndefined();
  });
  describe("020: Like this from the server", () => {
    const like = { kind: "release" as const, key: "a10", bandId: 4, title: "Seed", artist: "Band" };
    const settings = { what: "albums" as const, taste: 1 as const, seed: "all" as const };
    const entry = (id: number, o: object = {}) => ({ type: "a" as const, id, title: `T${id}`, artist: `A${id}`, band: 100 + id, art: 200 + id, fans: 50, score: 1 / id, k: 3, ...o });
    const answer = (o: object = {}): LikeAnswer => ({ built_at: Math.floor(NOW / 1000) - 86_400, version: "like@020.1", known: 37, looked: 37, thin: false, items: [entry(1, { label: 9, released: 1_700_000_000 }), entry(2)], ...o });
    let asked: Array<{ fanId: number; seeds: unknown; buyers?: number[] }>; let replies: Array<Liked | null>; let opened: number; let p: ReturnType<typeof port>;
    beforeEach(() => {
      asked = []; replies = []; opened = 0; p = port();
      hub = new RecommendHub({ store: async () => { opened++; return store; }, toOffscreen: async (m) => { off.push(m); }, broadcastFeeds: (m) => { feeds.push(m); }, now: () => NOW, budgetBytes: 10_000_000,
        likeServer: async (fanId, seeds, buyers) => { asked.push({ fanId, seeds, ...(buyers ? { buyers } : {}) }); return replies.length > 1 ? replies.shift()! : replies[0] ?? null; } });
    });
    const records = async () => ((await fakeBrowser.storage.local.get("recommend:like:9"))["recommend:like:9"] as Array<Record<string, unknown> & { releases: Array<{ key: string; item?: { bandId: number } }> }> | undefined) ?? [];
    const press = async (m: object = {}) => { hub.onFeed(p, { type: "like", fanId: 9, like, seeds: ["a10"], ...m }); await hub.idle(); };

    it("a connected fan's Like asks the server and never the model; the list is the answer's own, with its source and its night", async () => {
      replies = [{ ok: true, data: answer() }];
      await press({ seeds: ["a10", "t7"] });
      expect(asked).toEqual([{ fanId: 9, seeds: [["a", 10], ["t", 7]] }]);
      expect(off).toEqual([]); expect(opened).toBe(0);                    // no model, and no store read for any entry
      expect(feeds).toEqual([{ type: "likeState", state: "running", seed: "a10" }, { type: "likeState", state: "done", seed: "a10" }]);
      expect(await records()).toEqual([{ v: 1, builtAt: NOW, seed: like, source: "server", nightAt: (Math.floor(NOW / 1000) - 86_400) * 1000, version: "like@020.1", graph: { fans: 37, items: 2 }, releases: [
        { key: "a1", score: 1, neighbours: 3, shared: 0, bandId: 101, reason: { form: "bought", fans: 3, of: 37 }, item: { type: "a", id: 1, bandId: 101, artId: 201, title: "T1", artist: "A1", supporters: 50, releasedAt: 1_700_000_000_000 } },
        { key: "a2", score: 0.5, neighbours: 3, shared: 0, bandId: 102, reason: { form: "bought", fans: 3, of: 37 }, item: { type: "a", id: 2, bandId: 102, artId: 202, title: "T2", artist: "A2", supporters: 50 } },
      ] }]);
      expect(LikeListsSchema.safeParse(await records()).success).toBe(true);
    });

    it("a press with no keys and Use this browser instead run 019's walk; a page that sent keys never gets that walk in the server's place", async () => {
      replies = [null];                                                    // the sync is gone since the page looked (a disconnect mid-press)
      await press();
      expect(asked.length).toBe(1); expect(off).toEqual([]);              // nothing switches by itself (code review)
      expect(feeds.at(-1)).toEqual({ type: "likeState", state: "failed", reason: "not-connected", seed: "a10" });
      const bare = new RecommendHub({ store: async () => store, toOffscreen: async (m) => { off.push(m); }, broadcastFeeds: (m) => { feeds.push(m); }, now: () => NOW });
      bare.onFeed(p, { type: "like", fanId: 9, like, seeds: ["a10"] }); await bare.idle();   // a build with no server
      expect(off).toEqual([]); expect(feeds.at(-1)).toEqual({ type: "likeState", state: "failed", reason: "not-connected", seed: "a10" });
      replies = [{ ok: true, data: answer() }]; asked = []; off = [];
      hub.onFeed(p, { type: "like", fanId: 9, like }); await hub.idle();    // as 019 sends it
      expect(asked).toEqual([]); expect(off.at(-1)).toMatchObject({ command: "like" });
      hub.onOffscreen({ type: "likeResult", releases: [{ key: "a5", score: 0.4, fans: 2, bandId: 1 }], graph: { fans: 3, items: 4 } }); await hub.idle();
      await press({ source: "browser" });
      expect(asked).toEqual([]); expect(off.at(-1)).toMatchObject({ command: "like" });
      hub.onOffscreen({ type: "likeResult", releases: [{ key: "a6", score: 0.4, fans: 2, bandId: 1 }], graph: { fans: 3, items: 4 } }); await hub.idle();
      expect((await records())[0]).toMatchObject({ source: "browser", releases: [{ key: "a6", reason: { form: "walk", fans: 2 } }] });
      expect(feeds.at(-1)).toEqual({ type: "likeState", state: "done" });   // the browser's walk names no seed, as 019's
      // The button under a Recs build says 019's refusal.
      hub.onFeed(p, { type: "generate", fanId: 9, settings }); await hub.idle();
      await press({ source: "browser" });
      expect(feeds.at(-1)).toEqual({ type: "likeState", state: "refused", reason: "build-running" });
    });

    it("a server that gives no list says which, as a code, and the kept list stays", async () => {
      replies = [{ ok: true, data: answer() }]; await press();
      for (const why of ["server-away", "not-connected", "too-many", "no-data", "busy"] as const) {
        replies = [{ ok: false, why }]; await press();
        expect(feeds.at(-1)).toEqual({ type: "likeState", state: "failed", reason: why, seed: "a10" });
      }
      expect((await records()).length).toBe(1); expect((await records())[0]!.releases.length).toBe(2);
      expect(off).toEqual([]);                                             // nothing switches by itself
    });

    it("a thin seed waits for the buyer list: the second answer's list, or the first's when the second has none", async () => {
      const first = answer({ thin: true, known: 7, looked: 7, items: [entry(1)] });
      const second = answer({ thin: true, known: 7, looked: 0, items: [{ ...entry(3), k: undefined, score: undefined }, { ...entry(4), k: undefined, score: undefined }] });
      replies = [{ ok: true, data: first }]; await press();
      expect(feeds.at(-1)).toEqual({ type: "likeState", state: "running", reason: "thin", seed: "a10" }); expect(await records()).toEqual([]);
      replies = [{ ok: true, data: second }]; await press({ buyers: [5, 6] });
      expect(asked.at(-1)).toEqual({ fanId: 9, seeds: [["a", 10]], buyers: [5, 6] });
      // A set walk has no scores: the server's order stands.
      expect((await records())[0]).toMatchObject({ graph: { fans: 0, items: 2 }, releases: [{ key: "a3", neighbours: 0, reason: { form: "bought" } }, { key: "a4" }] });
      expect(LikeListsSchema.safeParse(await records()).success).toBe(true);
      expect((await records())[0]!.releases[0]).not.toHaveProperty("reason.fans");
      // The second has none, the second did not come, or the buyer list could not be read (no buyers): the first's.
      for (const [again, m] of [[{ ok: true, data: answer({ thin: true, known: 7, looked: 0, items: [] }) }, { buyers: [5] }], [{ ok: false, why: "server-away" }, { buyers: [5] }], [null, { buyers: [] }]] as Array<[Liked | null, object]>) {
        replies = [{ ok: true, data: first }]; await press(); const n = asked.length;
        replies = again ? [again] : []; await press(m);
        expect(asked.length).toBe(again ? n + 1 : n);
        expect(feeds.at(-1)).toEqual({ type: "likeState", state: "done", seed: "a10" });
        expect((await records())[0]).toMatchObject({ graph: { fans: 7 }, releases: [{ key: "a1", reason: { form: "bought", fans: 3, of: 7 } }] });
      }
      // Another seed asked in between (another tab) neither takes nor drops what is held for this one.
      replies = [{ ok: true, data: first }]; await press();
      replies = [{ ok: true, data: answer() }]; await press({ like: { ...like, key: "a77" }, seeds: ["a77"] });
      expect(feeds.at(-1)).toEqual({ type: "likeState", state: "done", seed: "a77" });
      { const n = asked.length; replies = []; await press({ buyers: [] }); expect(asked.length).toBe(n); expect(feeds.at(-1)).toEqual({ type: "likeState", state: "done", seed: "a10" }); }
      // Still nothing after the read: 019's sentence, by its code, and nothing written.
      const before = await records();
      replies = [{ ok: true, data: answer({ thin: true, known: 2, looked: 0, items: [] }) }]; await press(); await press({ buyers: [] });
      expect(feeds.at(-1)).toEqual({ type: "likeState", state: "failed", reason: "empty", seed: "a10" });
      expect(await records()).toEqual(before);
      // A second ask that arrives with nothing held (the worker restarted) is simply asked.
      hub = new RecommendHub({ store: async () => store, toOffscreen: async () => undefined, broadcastFeeds: (m) => { feeds.push(m); }, now: () => NOW, likeServer: async () => ({ ok: true, data: second }) });
      await press({ buyers: [5] });
      expect(feeds.at(-1)).toEqual({ type: "likeState", state: "done", seed: "a10" });
    });

    it("AC-19: a Recs build never refuses the server's Like, and the Like never refuses a build", async () => {
      replies = [{ ok: true, data: answer() }];
      hub.onFeed(p, { type: "generate", fanId: 9, settings }); await hub.idle();
      await press();
      expect(feeds.at(-1)).toEqual({ type: "likeState", state: "done", seed: "a10" });
      hub.onOffscreen({ type: "modelError" }); await hub.idle();
      await press(); hub.onFeed(p, { type: "generate", fanId: 9, settings }); await hub.idle();
      expect(feeds.at(-1)).toEqual({ type: "generateState", state: "running", progress: { done: 1, of: 3 } });
    });

    it("T11, the cut: the seed's band or label, the owned and the hidden go before the pages; three a band and a label a page; 200 kept", async () => {
      await fakeBrowser.storage.local.set({ "collection:9": { writtenAt: NOW, owned: ["a2", "t3"], wishlisted: ["a4"], following: [], purchasedAt: {} }, "recommend:negatives:9": { writtenAt: NOW, items: ["a5"], fans: [] } });
      const many = [entry(1), entry(2), { ...entry(3), type: "t" as const }, entry(4), entry(5), entry(6, { band: undefined }), entry(7, { title: "x".repeat(300), artist: undefined, art: undefined }),
        ...[11, 12, 13, 14, 15].map((id) => entry(id, { band: 300 })), ...[21, 22, 23, 24].map((id) => entry(id, { label: 400 })), ...Array.from({ length: 260 }, (_, i) => entry(1000 + i))];
      replies = [{ ok: true, data: answer({ items: many }) }]; await press();
      const got = (await records())[0]!.releases; const keys = got.map((r) => r.key);
      expect(keys.slice(0, 2)).toEqual(["a1", "a4"]);                      // owned a2 and t3 and hidden a5 are out; a wishlisted one stays
      expect(keys).not.toContain("a6");                                    // no band: a card could not load or play it
      expect((got.find((r) => r.key === "a7") as { item: object }).item).toEqual({ type: "a", id: 7, bandId: 107, artId: 0, title: "x".repeat(200), artist: "", supporters: 50 });
      const firstPage = got.slice(0, 20);
      expect(firstPage.filter((r) => r.item?.bandId === 300).length).toBe(3); expect(firstPage.filter((r) => ["a21", "a22", "a23", "a24"].includes(r.key)).length).toBe(3);
      expect(keys).toContain("a15"); expect(keys).toContain("a24");        // what a page turned away waits for the next
      expect(got.length).toBe(200);
      // A band seed leaves out everything by that band; a label seed everything on that label or sold by it.
      const mixed = [entry(31, { band: 77 }), entry(32, { label: 77 }), entry(33)];
      replies = [{ ok: true, data: answer({ items: mixed }) }];
      await press({ like: { ...like, kind: "band", key: null, bandId: 77 }, seeds: ["a50", "a51"] });
      expect((await records())[0]!.releases.map((r) => r.key)).toEqual(["a32", "a33"]);
      await press({ like: { ...like, kind: "label", key: null, bandId: 77 }, seeds: ["a50"] });
      expect((await records())[0]!.releases.map((r) => r.key)).toEqual(["a33"]);
    });

    it("T11: a list that is all owned or hidden says so by its code and writes no record", async () => {
      await fakeBrowser.storage.local.set({ "collection:9": { writtenAt: NOW, owned: ["a1"], wishlisted: [], following: [], purchasedAt: {} }, "recommend:negatives:9": { writtenAt: NOW, items: ["a2"], fans: [] } });
      replies = [{ ok: true, data: answer() }]; await press();
      expect(feeds.at(-1)).toEqual({ type: "likeState", state: "failed", reason: "all-yours", seed: "a10" });
      expect(await records()).toEqual([]);
    });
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
  it("2026-11-20: a row carries the track, its album and length, and the seconds sounded; a skip to another track of the same card is its own play", async () => {
    hub.track({ kind: "tick", key: "a1", position: 3, played: 3, trackId: 11, albumId: 1, duration: 200 });
    hub.track({ kind: "seen", key: "a1", trackId: 11 });
    hub.track({ kind: "tick", key: "a1", position: 150, played: 9, trackId: 11, albumId: 1, duration: 200 });   // a seek: 9 s sounded
    hub.track({ kind: "tick", key: "a1", position: 1, played: 1, trackId: 12, albumId: 1, duration: 180 });   // Next, same card
    hub.track({ kind: "seen", key: "a1", trackId: 12 });
    hub.track({ kind: "tick", key: "a1", position: 4, played: 4, trackId: 12, albumId: 1, duration: 180 });
    hub.track({ kind: "ended", key: "a1" });
    await hub.idle();
    const rows = await store.listens(0);
    expect(rows.map((r) => [r.key, r.track, r.album, r.duration, r.seconds, r.outcome])).toEqual([["a1", 11, 1, 200, 9, "skipped"], ["a1", 12, 1, 180, 4, "ended"]]);
  });
  it("012: a play's origin reaches its listen row; a play with none writes none", async () => {
    hub.track({ kind: "tick", key: "a1", position: 1, origin: "albums@012.1" });
    hub.track({ kind: "seen", key: "a1", fanId: 9, origin: "albums@012.1" });
    hub.track({ kind: "tick", key: "a1", position: 30, origin: "albums@012.1" });
    hub.track({ kind: "ended", key: "a1" });
    hub.track({ kind: "seen", key: "a2" });
    hub.track({ kind: "tick", key: "a2", position: 5 });
    hub.track({ kind: "ended", key: "a2" });
    await hub.idle();
    const rows = await store.listens(0);
    expect(rows.map((r) => [r.key, r.origin])).toEqual([["a1", "albums@012.1"], ["a2", undefined]]);
  });
  it("Forget empties the graph and every key of the feature, then says what it freed", async () => {
    const p = port();
    hub.onFeed(p, { type: "graphWrite", fans: [fan(1)], items: [item] });
    await fakeBrowser.storage.local.set({ "recommend:result:9": { v: 1 }, "recommend:negatives:9": { writtenAt: 1, items: [], fans: [] }, "recommend:pass:9": { phase: "fans" }, ratelimit: { events: [] }, pass: { holder: "x" }, "collectors:aA": { fanIds: [1] }, settings: { enabled: true, background: true, recommend: true, recommendExplore: "wide" } });
    hub.track({ kind: "seen", key: "aA" }); hub.track({ kind: "tick", key: "aA", position: 5 }); hub.track({ kind: "ended", key: "aA" });
    await hub.idle();
    await fakeBrowser.storage.local.set({ "band:77": { v: 2, checkedAt: NOW, newestAt: null, name: "B", kind: "artist", count: 0, releases: [] } }); // 010: the band cache goes with the rest
    await fakeBrowser.storage.local.set({ "heard:9": { writtenAt: 1, keys: { aA: 1 } }, "heard:seeded:9": 1, "metrics:9": { v: 1, actions: [["a1", "cart", 1]] } });
    hub.onFeed(p, { type: "forget" });
    await hub.idle();
    expect(await store.allFans()).toEqual([]); expect(await store.allItems()).toEqual([]); expect(await store.allFetches()).toEqual([]); expect(await store.listens(0)).toEqual([]);
    const all = await fakeBrowser.storage.local.get(null);
    expect(Object.keys(all).filter((k) => k.startsWith("recommend:") || k === "ratelimit" || k === "pass")).toEqual([]);
    expect(all.settings).toMatchObject({ recommend: false, recommendExplore: "normal" });
    expect(all["collectors:aA"]).toBeUndefined(); // the buyer lists go too (security review 2026-09-10 night)
    expect(all["metrics:9"]).toBeUndefined(); // 012: the metrics' action log too
    expect(feeds.at(-1)).toMatchObject({ type: "forgotten" });
    expect((feeds.at(-1) as { bytes: number }).bytes).toBeGreaterThan(0);
    expect((await fakeBrowser.storage.local.get("band:77"))["band:77"]).toBeUndefined();
    // 011: the heard record was seeded from the listen log; it goes with it (security review 2026-10-14).
    expect(Object.keys(all).filter((k) => k.startsWith("heard:"))).toEqual([]);
  });
  it("013: Forget clears every fan collection copy and the auto-read counter", async () => {
    await fakeBrowser.storage.local.set({ "fancoll:1000001": { v: 1, readAt: NOW, openedAt: NOW, complete: true, count: 0, items: [] }, "fancoll:auto": [NOW] });
    hub.onFeed(port(), { type: "forget" });
    await hub.idle();
    expect(Object.keys(await fakeBrowser.storage.local.get(null)).filter((k) => k.startsWith("fancoll:"))).toEqual([]);
  });
  it("013: at start the hub sweeps fan collection copies older than thirty days", async () => {
    const DAY = 24 * 3_600_000;
    await fakeBrowser.storage.local.set({ "fancoll:5": { v: 1, readAt: NOW - 31 * DAY, openedAt: NOW, complete: true, count: 0, items: [] }, "fancoll:6": { v: 1, readAt: NOW - DAY, openedAt: NOW, complete: true, count: 0, items: [] } });
    await hub.start();
    const keys = Object.keys(await fakeBrowser.storage.local.get(null)).filter((k) => k.startsWith("fancoll:"));
    expect(keys).toEqual(["fancoll:6", "fancoll:swept"]);
  });
  it("013: a fan row for the viewer's own id is refused; the others land", async () => {
    hub.onFeed(port(), { type: "graphWrite", viewerId: 1, fans: [{ ...fan(1), source: "opened" }, { ...fan(2), source: "opened" }] });
    await hub.idle();
    expect((await store.allFans()).map((f) => f.fanId)).toEqual([2]);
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
    hub.onFeed(p, { type: "generate", fanId: 9, settings: { what: "albums", taste: 1, seed: "all" } });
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
    hub.onFeed(p, { type: "generate", fanId: 9, settings: { what: "albums", taste: 1, seed: "all" } });
    await hub.idle();
    const msg = off.at(-1) as { snapshot: { buyers: Record<string, number[]>; buyerCounts?: Record<string, number> } };
    expect(msg.snapshot.buyers.aA).toEqual([1, 2]); // the person's own item: whole
    expect(msg.snapshot.buyerCounts?.aA).toBe(2); // 012: popularity from Bandcamp's total for a seed too, never the list's length
    expect(msg.snapshot.buyers.aX).toEqual([1]); // a feed story's list: fan 1 has a page, 7, 8 and 9 do not
    expect(msg.snapshot.buyerCounts?.aX).toBe(4);
  });

  it("2026-09-15: a modelError's reason reaches the feeds as the failed state's reason", async () => {
    const p = port();
    hub.onFeed(p, { type: "generate", fanId: 9, settings: { what: "albums", taste: 1, seed: "all" } });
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
    hub.onFeed(p, { type: "generate", fanId: 9, settings: { what: "albums", taste: 1, seed: "all" }, followedBands: [6] });
    await hub.idle();
    const m = off.at(-1) as Extract<WorkerToOffscreen, { type: "model" }>;
    expect(m.snapshot?.bandIds).toEqual({ aA: 5, aW: 6 });
    expect(m.snapshot?.labels).toEqual({ aA: 77 });
    expect(m.snapshot?.tags).toEqual({ aA: ["ambient", "drone"] });
    expect(m.snapshot?.bands).toEqual({ "3": { id: 3, name: "Band 3", kind: "artist", releases: [{ key: "a31", releasedAt: NOW - 1 }] } });
    expect(m.snapshot?.followedBands).toEqual([6]);
  });
  it("012 B1: the result record keeps the model's score, fills a band or label reason's name from the graph, draws an album never seen by its track, and an older record reads as absent", async () => {
    const { readResult } = await import("../recommend/stores");
    const p = port();
    hub.onFeed(p, { type: "graphWrite", fans: [fan(1)], items: [{ ...item, key: "a11" }, { key: "t5", type: "t", id: 5, bandId: 8, artId: 9, title: "Five", artist: "Band Eight", supporters: 2, seenAt: NOW, albumId: 50, labelId: 70, labelName: "Label Seventy" }] });
    hub.onFeed(p, { type: "generate", fanId: 9, settings: { what: "albums", taste: 1, seed: "all" } });
    await hub.idle();
    const metric = { cases: 600, recall20: 0.2, recall100: 0.4, ndcg20: 0.1, se20: 0.01, reached: 0.7 };
    const score = { model: "albums" as const, test: metric, close: null, person: metric, train: 1500, weights: [{ name: "walk", w: 0.9 }] };
    const result = { releases: [
      { key: "a11", score: 0.5, neighbours: 1, shared: 0, bandId: 1, reason: { form: "band" as const, name: "", fans: 2 } },
      { key: "a50", score: 0.4, neighbours: 3, shared: 0, bandId: 8, reason: { form: "label" as const, name: "", fans: 4 }, via: "t5" },
      { key: "a99", score: 0.3, neighbours: 5, shared: 0, reason: { form: "band" as const, name: "", fans: 1 } },
    ], fans: [], score, graph: { fans: 1, items: 1 } };
    expect(hub.onOffscreen({ type: "modelResult", result })).toBe(true);
    await hub.idle();
    const stored = await readResult(9);
    expect(stored?.v).toBe(3);
    expect(stored?.score).toEqual(score);
    expect(stored?.releases[0]).toMatchObject({ key: "a11", reason: { form: "band", name: "x", fans: 2 } });
    expect(stored?.releases[1]).toMatchObject({ key: "a50", reason: { form: "label", name: "Label Seventy", fans: 4 }, item: { type: "a", id: 50, bandId: 8, artId: 9, title: "", artist: "Band Eight" } });
    // No name to be had: the line falls back to the fans who bought it.
    expect(stored?.releases[2]).toMatchObject({ key: "a99", reason: { form: "walk", fans: 5 } });
    await fakeBrowser.storage.local.set({ "recommend:result:9": { v: 2, generatedAt: NOW, settings: { what: "both", taste: 1, seed: "all" }, graph: { fans: 1, items: 1, extendedAt: NOW }, score: null, releases: [], fans: [] } });
    expect(await readResult(9)).toBeNull();
  });
  it("014: the result record keeps New to me and each card's track buyers; the Build is logged with its lists and slots; drawn cards from the page land in the impressions log", async () => {
    const { readResult } = await import("../recommend/stores");
    const { readBuilds, readImpressions } = await import("../recommend/metrics");
    const p = port();
    hub.onFeed(p, { type: "graphWrite", fans: [fan(1)], items: [{ ...item, key: "a11" }, { ...item, key: "a12", id: 12 }] });
    hub.onFeed(p, { type: "generate", fanId: 9, settings: { what: "albums", taste: 1, seed: "all" } });
    await hub.idle();
    const result = { releases: [{ key: "a11", score: 0.5, neighbours: 1, shared: 0, reason: { form: "walk" as const, fans: 1 }, trackBuyers: [[5, 3], [6, 1]] as Array<[number, number]> }],
      newToMe: [{ key: "a12", score: 0.2, neighbours: 2, shared: 0, reason: { form: "walk" as const, fans: 2 } }],
      slots: [{ pos: 0, shown: "a11", other: "a13", coin: 0 as const }],
      fans: [], score: null, graph: { fans: 1, items: 1 } };
    expect(hub.onOffscreen({ type: "modelResult", result })).toBe(true);
    await hub.idle();
    const stored = await readResult(9);
    expect(stored?.releases[0]).toMatchObject({ key: "a11", trackBuyers: [[5, 3], [6, 1]] });
    expect(stored?.newToMe?.[0]).toMatchObject({ key: "a12", item: { type: "a", id: 12 } });
    expect(await readBuilds(9)).toEqual([{ at: NOW, version: "014", what: "albums", list: ["a11"], newToMe: ["a12"], slots: [{ pos: 0, shown: "a11", other: "a13", coin: 0 }] }]);
    expect(hub.onFeed(p, { type: "impressions", fanId: 9, rows: [["a11", 0, NOW, "albums@014", NOW]] })).toBe(true);
    await hub.idle();
    expect(await readImpressions(9)).toEqual([["a11", 0, NOW, "albums@014", NOW]]);
  });
  it("014 review: a buyer list that kept band id 0 does not make a card's item (the tab would ask Bandcamp with band_id=0)", async () => {
    const { readResult } = await import("../recommend/stores");
    await putCollectors("a77", { fanIds: [1], total: 1, complete: true }, NOW, 0);
    await putCollectors("a78", { fanIds: [1], total: 1, complete: true }, NOW, 5);
    const p = port();
    hub.onFeed(p, { type: "generate", fanId: 9, settings: { what: "albums", taste: 1, seed: "all" } });
    await hub.idle();
    hub.onOffscreen({ type: "modelResult", result: { releases: [{ key: "a77", score: 0.5, neighbours: 1, shared: 0 }, { key: "a78", score: 0.4, neighbours: 1, shared: 0 }], fans: [], score: null, graph: { fans: 1, items: 1 } } });
    await hub.idle();
    const stored = await readResult(9);
    expect(stored?.releases[0]!.item).toBeUndefined();
    expect(stored?.releases[1]!.item).toMatchObject({ bandId: 5 });
  });
  it("012 B2: the snapshot carries close fans' follow ids and each item's album, label and genre; titles only for the person's own items", async () => {
    const p = port();
    hub.onFeed(p, { type: "graphWrite", fans: [fan(1)], items: [item, { ...item, key: "aA", title: "Mine", artist: "Me", albumId: 1, labelId: 70, labelName: "L", genreId: 10, own: true }], follows: [{ fanId: 1, ids: [7, 8], fetchedAt: NOW }] });
    hub.onFeed(p, { type: "generate", fanId: 9, settings: { what: "albums", taste: 1, seed: "all" } });
    await hub.idle();
    const m = off.at(-1) as Extract<WorkerToOffscreen, { type: "model" }>;
    expect(m.snapshot?.follows).toEqual({ "1": [7, 8] });
    expect(m.snapshot?.items.aA).toMatchObject({ title: "Mine", artist: "Me", albumId: 1, labelId: 70, genreId: 10 });
    expect(m.snapshot?.items.aX).not.toHaveProperty("title");
    expect(m.snapshot?.items.aX).not.toHaveProperty("artist");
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
