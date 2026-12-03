// The recommendations hub in the worker (009 AC-5, AC-6, AC-10): the For you list read from the server (023), Like this asked of
// the same server (020; 027: no walk in the browser, no graph), the listen log, the graph's one-time cleanup, Forget.
import "fake-indexeddb/auto";
import { IDBFactory } from "fake-indexeddb";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { RecommendHub } from "./recommend";
import { GraphStore } from "../recommend/graphStore";
import { graphCounts, seedGraph } from "../../tests/graphRaw";
import { putCollectors } from "../feed/collectorsStore";
import type { LikeAnswer, Liked } from "../sync/lists";
import type { TasteScores } from "./taste";
import { WorkerToFeed as WorkerToFeedSchema, type FeedToWorker, type WorkerToFeed } from "../messages";

const NOW = 1_757_500_000_000;
const port = () => { const sent: WorkerToFeed[] = []; return { sent, postMessage: (m: unknown) => { sent.push(m as WorkerToFeed); } }; };

describe("RecommendHub", () => {
  let hub: RecommendHub; let feeds: WorkerToFeed[]; let store: GraphStore;
  beforeEach(async () => {
    fakeBrowser.reset(); Object.defineProperty(globalThis, "indexedDB", { value: new IDBFactory(), configurable: true });
    feeds = [];
    store = await GraphStore.open();
    hub = new RecommendHub({ store: async () => store, broadcastFeeds: (m) => { feeds.push(m); }, now: () => NOW });
    await fakeBrowser.storage.local.set({ "collection:9": { writtenAt: NOW, owned: ["aA"], wishlisted: ["aW"], following: [7], purchasedAt: { aA: NOW - 1 } } });
    await putCollectors("aA", { fanIds: [1, 2], total: 2, complete: true }, NOW);
  });

  it("027 AC-1: the graph's messages are no longer the hub's: an open tab's old content script may still send them, and nothing is written", async () => {
    for (const m of [{ type: "graphWrite", fans: [{ fanId: 1, fetchedAt: NOW, items: [], shared: 1, source: "buyers" }], items: [] }, { type: "graphRead", kind: "counts", requestId: 3 }, { type: "cancelLike" }]) expect(hub.onFeed(port(), m as unknown as FeedToWorker)).toBe(false);
    await hub.idle();
    expect(await graphCounts()).toEqual([0, 0, 0, 0]);
    expect(feeds).toEqual([]);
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
    hub = new RecommendHub({ store: async () => store, broadcastFeeds: (m) => { feeds.push(m); }, now: () => NOW, fetchLocal: async () => answer });
    hub.onFeed(port(), { type: "generate", fanId: 9, settings: { what: "local" } }); await hub.idle();
    const rec = (await fakeBrowser.storage.local.get("recommend:result:9"))["recommend:result:9"] as { releases: Array<{ key: string; item?: { type: string; id: number; bandId: number; artId: number; title: string; artist: string } }> };
    expect(rec.releases.find((r) => r.key === "a11")!.item).toMatchObject({ type: "a", id: 11, bandId: 5, artId: 77, title: "Plant Up", artist: "Lo Kindre" });
    expect(rec.releases.find((r) => r.key === "a12")!.item?.title ?? "").toBe("");   // no words: as before, the card waits for its details
    expect(rec.releases.find((r) => r.key === "a13")!.item).toBeUndefined();   // a card cannot play without its band
  });
  it("006 Local from the server: the list's own age and a server that did not answer go on the record as a note; no list has its own line", async () => {
    let answer: unknown = { built_at: NOW - 6 * 86_400_000, items: [{ album_id: 11, band_id: 5, score: 1, reasons: [] }] };
    const { LocalNote } = await import("../sync/lists");
    hub = new RecommendHub({ store: async () => store, broadcastFeeds: (m) => { feeds.push(m); }, now: () => NOW,
      fetchLocal: async (fanId) => { expect(fanId).toBe(9); if (answer instanceof Error) throw answer; return answer; } });
    const settings = { what: "local" as const };
    const note = async () => ((await fakeBrowser.storage.local.get("recommend:result:9"))["recommend:result:9"] as { note?: string }).note;
    hub.onFeed(port(), { type: "generate", fanId: 9, settings }); await hub.idle();
    expect(await note()).toMatch(/^Last built \d{1,2} [A-Z][a-z]{2}$/);
    answer = { built_at: NOW - 1_000, from_cache: true, items: [{ album_id: 11, band_id: 5, score: 1, reasons: [] }] };
    hub.onFeed(port(), { type: "generate", fanId: 9, settings }); await hub.idle();
    expect(await note()).toMatch(/^Last built .+, the server did not answer$/);
    answer = { built_at: NOW - 1_000, items: [{ album_id: 11, band_id: 5, score: 1, reasons: [] }] };
    hub.onFeed(port(), { type: "generate", fanId: 9, settings }); await hub.idle();
    expect(await note()).toBeUndefined();
    answer = new LocalNote("No list yet. The server builds one each night."); feeds.length = 0;
    hub.onFeed(port(), { type: "generate", fanId: 9, settings }); await hub.idle();
    expect(feeds.at(-1)).toEqual({ type: "generateState", state: "failed", reason: "No list yet. The server builds one each night." });
  });
  it("021 the nightly list with an album's words reads as before: the same keys, bands and reasons; its words go only onto the card, as any card's do (2026-11-19), and no other field of it is kept", async () => {
    const { readFileSync } = await import("node:fs");
    const list = (JSON.parse(readFileSync("tests/fixtures/phone-wire.json", "utf8")) as { recs: unknown }).recs;
    hub = new RecommendHub({ store: async () => store, broadcastFeeds: (m) => { feeds.push(m); }, now: () => NOW, fetchLocal: async () => list });
    hub.onFeed(port(), { type: "generate", fanId: 9, settings: { what: "local" } }); await hub.idle();
    expect(feeds.at(-1)).toMatchObject({ type: "generateState", state: "done" });
    const stored = (await fakeBrowser.storage.local.get("recommend:result:9"))["recommend:result:9"] as { releases: Array<{ key: string; bandId?: number; reason?: unknown }> };
    expect(stored.releases.map((r) => [r.key, r.bandId])).toEqual([["a100", 7], ["a101", 8], ["a102", undefined]]);
    expect(stored.releases[0]!.reason).toEqual({ form: "local", text: "bought by fans who buy what you buy" });
    // The card's own fields (title, artist, art) are the list's since 2026-11-19, so the top card does not read "Loading the
    // details" while the album is new to the graph; an album with no band id draws no card, and nothing else of an item is kept.
    expect((stored.releases[0] as { item?: { title?: string } }).item?.title).toBe("Album");
    expect(JSON.stringify(stored)).not.toMatch(/No band|"track_id"|"art_id"|"label_id"|"age_days"/);
  });
  it("025 4.1 (AC-18, AC-19): a list with an item that has a track and no album is kept whole; that item is a track sold on its own, keyed t<id>, with its own band, words and art", async () => {
    const answer = { built_at: NOW - 1_000, items: [
      { album_id: 11, band_id: 5, score: 1, reasons: ["a"], title: "Album", artist: "Band", art_id: 77, track_id: 111 },   // an album's lead track, as before: still the album
      { track_id: 77, band_id: 6, score: 0.9, reasons: ["bought by fans who buy what you buy"], title: "Single", artist: "Other", art_id: 9 },
      { track_id: 78, album_id: null, band_id: 6, score: 0.8, reasons: [] },
    ] };
    hub = new RecommendHub({ store: async () => store, broadcastFeeds: (m) => { feeds.push(m); }, now: () => NOW, fetchLocal: async () => answer });
    hub.onFeed(port(), { type: "generate", fanId: 9, settings: { what: "local" } }); await hub.idle();
    expect(feeds.at(-1)).toEqual({ type: "generateState", state: "done" });
    const { readResult } = await import("../recommend/stores");
    const rec = (await readResult(9))!;
    expect(rec.releases.map((r) => r.key)).toEqual(["a11", "t77", "t78"]);
    expect(rec.releases[1]).toMatchObject({ key: "t77", bandId: 6, reason: { form: "local", text: "bought by fans who buy what you buy" }, item: { type: "t", id: 77, bandId: 6, artId: 9, title: "Single", artist: "Other" } });
    expect(rec.releases[2]!.item).toMatchObject({ type: "t", id: 78, bandId: 6, title: "" });
    expect((await fakeBrowser.storage.local.get("metrics:builds:9"))["metrics:builds:9"]).toEqual([expect.objectContaining({ list: ["a11", "t77", "t78"] })]);
    // An item that names neither is still no item: the list is of another shape, and the old one stays.
    hub = new RecommendHub({ store: async () => store, broadcastFeeds: (m) => { feeds.push(m); }, now: () => NOW, fetchLocal: async () => ({ items: [{ album_id: 12, band_id: 5, score: 1, reasons: [] }, { band_id: 6, score: 0.9, reasons: [] }] }) });
    hub.onFeed(port(), { type: "generate", fanId: 9, settings: { what: "local" } }); await hub.idle();
    expect(feeds.at(-1)).toMatchObject({ type: "generateState", state: "failed" });
    expect((await readResult(9))!.releases.map((r) => r.key)).toEqual(["a11", "t77", "t78"]);
  });
  it("023: with no source for the list (a build with no server) a generate fails as not connected, asks no model and keeps the list; with one, the record names the one list and its Build has no slots", async () => {
    await fakeBrowser.storage.local.set({ "recommend:result:9": { kept: true } });
    hub.onFeed(port(), { type: "generate", fanId: 9, settings: { what: "local" } }); await hub.idle();
    expect(feeds.at(-1)).toEqual({ type: "generateState", state: "failed", reason: "This browser is not connected. Check Sync on the options page." });
    expect((await fakeBrowser.storage.local.get("recommend:result:9"))["recommend:result:9"]).toEqual({ kept: true });
    hub = new RecommendHub({ store: async () => store, broadcastFeeds: (m) => { feeds.push(m); }, now: () => NOW, fetchLocal: async () => ({ built_at: NOW - 1_000, items: [{ album_id: 11, band_id: 5, score: 1, reasons: [] }] }) });
    hub.onFeed(port(), { type: "generate", fanId: 9, settings: { what: "local" } }); await hub.idle();
    expect(feeds.at(-1)).toEqual({ type: "generateState", state: "done" });
    const rec = (await fakeBrowser.storage.local.get("recommend:result:9"))["recommend:result:9"] as Record<string, unknown>;
    expect(rec.settings).toEqual({ what: "local" });
    expect(Object.keys(rec).sort()).toEqual(["generatedAt", "releases", "settings", "v"]);   // no New to me list, no model score, no person cards, nothing of the browser's graph
    expect((await fakeBrowser.storage.local.get("metrics:builds:9"))["metrics:builds:9"]).toEqual([expect.objectContaining({ at: NOW, what: "local", list: ["a11"], slots: [] })]);
  });
  describe("023 tweak (2026-12-03): the quiet check for a newer list", () => {
    const night = (ids: number[]) => ({ built_at: NOW - 1_000, items: ids.map((id) => ({ album_id: id, band_id: 5, score: 1 / id, reasons: [] })) });
    let served: unknown; let fetched: number; let clock = NOW;
    /** A check a minute at most (below): each of these tests' checks is a minute after the last unless it says otherwise. */
    const later = () => { clock += 60_001; };
    const withList = () => new RecommendHub({ store: async () => store, broadcastFeeds: (m) => { feeds.push(m); }, now: () => clock, fetchLocal: async (fanId) => { expect(fanId).toBe(9); fetched++; if (served instanceof Promise) return served; if (served instanceof Error) throw served; return served; } });
    const record = async () => JSON.stringify((await fakeBrowser.storage.local.get("recommend:result:9"))["recommend:result:9"]);
    beforeEach(async () => { clock = NOW; served = night([11, 12]); fetched = 0; hub = withList(); hub.onFeed(port(), { type: "generate", fanId: 9, settings: { what: "local" } }); await hub.idle(); feeds.length = 0; fetched = 0; });

    it("one read of the server's list, compared with the list that is kept: the same list says not newer, another says newer, to the tab that asked alone; the kept list, the Build log and every other tab are untouched", async () => {
      const kept = await record(); const builds = JSON.stringify((await fakeBrowser.storage.local.get("metrics:builds:9"))["metrics:builds:9"]);
      const p = port();
      expect(hub.onFeed(p, { type: "recsCheck", fanId: 9 })).toBe(true); await hub.idle();
      expect(fetched).toBe(1);
      expect(p.sent).toEqual([{ type: "recsNewer", newer: false }]);
      served = night([12, 11, 13]);                                               // the next night's list
      later(); hub.onFeed(p, { type: "recsCheck", fanId: 9 }); await hub.idle();
      expect(fetched).toBe(2);
      expect(p.sent.at(-1)).toEqual({ type: "recsNewer", newer: true });
      expect(WorkerToFeedSchema.safeParse(p.sent.at(-1)).success).toBe(true);
      expect(await record()).toBe(kept);                                           // the kept list stays until asked
      expect(JSON.stringify((await fakeBrowser.storage.local.get("metrics:builds:9"))["metrics:builds:9"])).toBe(builds);
      expect(feeds).toEqual([]);                                                   // no "Reading the list" anywhere: it is quiet
      // The same albums in another order are another list.
      served = night([12, 11]);
      later(); hub.onFeed(p, { type: "recsCheck", fanId: 9 }); await hub.idle();
      expect(p.sent.at(-1)).toEqual({ type: "recsNewer", newer: true });
    });
    it("it says nothing when it cannot tell: the server away, not connected, a list of another shape; with nothing kept, or no server in the build, nobody is asked", async () => {
      const p = port();
      const { LocalNote } = await import("../sync/lists");
      for (const bad of [new LocalNote("The server did not answer"), new LocalNote("This browser is not connected. Check Sync on the options page."), new TypeError("x"), { items: "no" }, null]) {
        served = bad; later(); hub.onFeed(p, { type: "recsCheck", fanId: 9 }); await hub.idle();
      }
      expect(fetched).toBe(5); expect(p.sent).toEqual([]); expect(feeds).toEqual([]);
      await fakeBrowser.storage.local.remove("recommend:result:9");
      served = night([11]); later(); hub.onFeed(p, { type: "recsCheck", fanId: 9 }); await hub.idle();
      expect(fetched).toBe(5); expect(p.sent).toEqual([]);                        // nothing kept: the tab reads the list itself (AC-7)
      const bare = new RecommendHub({ store: async () => store, broadcastFeeds: (m) => { feeds.push(m); }, now: () => NOW });
      await fakeBrowser.storage.local.set({ "recommend:result:9": JSON.parse(await (async () => { hub = withList(); hub.onFeed(port(), { type: "generate", fanId: 9, settings: { what: "local" } }); await hub.idle(); return record(); })()) });
      feeds.length = 0;
      bare.onFeed(p, { type: "recsCheck", fanId: 9 }); await bare.idle();
      expect(p.sent).toEqual([]); expect(feeds).toEqual([]);
    });
    it("from the security review: a read that never answers holds up no Like this ask, and a tab drawn again and again asks the server once a minute at most (the read's own meter is Refresh list's too)", async () => {
      const p = port();
      served = new Promise(() => undefined);                                       // the server took the socket and never answered
      const stuck = new RecommendHub({ store: async () => store, broadcastFeeds: (m) => { feeds.push(m); }, now: () => clock,
        fetchLocal: async () => { fetched++; return served; }, likeServer: async () => ({ ok: true, data: { built_at: 1, version: "like@020.1", known: 9, looked: 9, thin: false, items: [{ type: "a", id: 1, title: "T", band: 5, fans: 2, score: 1, k: 2 }] } }) });
      stuck.onFeed(p, { type: "recsCheck", fanId: 9 });
      stuck.onFeed(p, { type: "like", fanId: 9, id: "00000000000000aa", like: { kind: "release", key: "a10", bandId: 4, title: "S", artist: "B" }, seeds: ["a10"] });
      await vi.waitFor(() => expect(p.sent.some((m) => m.type === "likeList")).toBe(true), { timeout: 2_000 });
      expect(fetched).toBe(1);
      // The floor: a second and a third draw inside the minute ask nothing; after it, one more.
      served = night([11, 12]); fetched = 0; clock += 120_000;
      for (let i = 0; i < 3; i++) { hub.onFeed(p, { type: "recsCheck", fanId: 9 }); await hub.idle(); clock += 10_000; }
      expect(fetched).toBe(1);
      clock += 60_000; hub.onFeed(p, { type: "recsCheck", fanId: 9 }); await hub.idle();
      expect(fetched).toBe(2);
      hub.onFeed(p, { type: "recsCheck", fanId: 8 }); await hub.idle();           // another fan's floor is its own (and it has nothing kept: nobody asked)
      expect(fetched).toBe(2);
    });
  });
  it("015 the list is the server's own, never a model's: each album drawn by its band with the list's reason; a list of another shape or a source that throws fails and keeps the list", async () => {
    let answer: unknown = { served: "model", items: [{ album_id: 11, band_id: 5, score: 1.2, rank: 1, reasons: ["you own 2 from this band"] }, { album_id: 12, band_id: 6, score: 0.5, rank: 2, reasons: [] }] };
    hub = new RecommendHub({ store: async () => store, broadcastFeeds: (m) => { feeds.push(m); }, now: () => NOW,
      fetchLocal: async () => { if (answer instanceof Error) throw answer; return answer; } });
    const settings = { what: "local" as const };
    hub.onFeed(port(), { type: "generate", fanId: 9, settings });
    await hub.idle();
    expect(feeds.at(-1)).toMatchObject({ type: "generateState", state: "done" });
    const rec = (await fakeBrowser.storage.local.get("recommend:result:9"))["recommend:result:9"] as { releases: Array<{ key: string; bandId?: number; reason?: unknown; item?: { bandId: number; id: number } }>; settings: { what: string } };
    expect(rec.settings.what).toBe("local");
    expect(rec.releases.map((r) => r.key)).toEqual(["a11", "a12"]);
    expect(rec.releases[0]).toMatchObject({ bandId: 5, reason: { form: "local", text: "you own 2 from this band" }, item: { type: "a", id: 11, bandId: 5 } });
    expect(rec.releases[1]).toMatchObject({ reason: { form: "local", text: "from your list" }, item: { id: 12, bandId: 6 } });
    // A malformed answer and an unreachable service both fail the Build with a reason; the stored list stays.
    for (const bad of [{ items: [{ album_id: "x" }] }, new TypeError("refused")]) {
      answer = bad;
      hub.onFeed(port(), { type: "generate", fanId: 9, settings });
      await hub.idle();
      expect(feeds.at(-1)).toMatchObject({ type: "generateState", state: "failed", reason: "The list could not be read" });
      expect(((await fakeBrowser.storage.local.get("recommend:result:9"))["recommend:result:9"] as { releases: unknown[] }).releases.length).toBe(2);
    }
  });
  it("023, 027 AC-5: the list's cards take their catalogue fields from what this browser holds: the release cache with the buyer list's count, else the walk store's ids, else a buyer list's band; the graph is never read", async () => {
    const p = port();
    const answer = { built_at: NOW - 1_000, items: [{ album_id: 1, band_id: 1, score: 0.5, reasons: [] }, { album_id: 2, band_id: 5, score: 0.4, reasons: [] }, { album_id: 3, score: 0.1, reasons: [] }, { album_id: 4, score: 0.05, reasons: [] }] };
    let opened = 0;
    hub = new RecommendHub({ store: async () => { opened++; return store; }, broadcastFeeds: (m) => { feeds.push(m); }, now: () => NOW, fetchLocal: async () => answer });
    // A row the graph held for a1 before the cleanup would have named it; nothing reads it now, so the card waits for its details.
    await seedGraph();
    // a2: the feed's release cache knows it, and the card draws from there, with the buyer list's total as its supporters.
    await fakeBrowser.storage.local.set({ "release:a2": { v: 2, writtenAt: NOW, lastUsedAt: NOW, release: { key: "a2", type: "a", id: 2, albumId: 2, bandId: 5, title: "Y", artist: "y", trackCount: 1, tracks: [], artId: 7, label: "", releaseDate: 0 } } });
    await putCollectors("a2", { fanIds: [1, 2, 3], total: 3, complete: true }, NOW);
    await putCollectors("a1", { fanIds: [1, 2, 3, 4, 5], total: 5, complete: true }, NOW);
    // a3 has no band in the list and only a buyer list with the item's band: ids alone, so the feed can ask for the release.
    await putCollectors("a3", { fanIds: [1], total: 1, complete: true }, NOW, 777);
    // a4: only the walk store (003's reduced stories) knows it.
    await fakeBrowser.storage.local.set({ "walk:9": { writtenAt: NOW, stories: [{ key: "a4", itemType: "a", itemId: 4, bandId: 44, artId: 444, fanId: 1, date: NOW }] } });
    hub.onFeed(p, { type: "generate", fanId: 9, settings: { what: "local" } }); await hub.idle();
    expect(feeds.at(-1)).toEqual({ type: "generateState", state: "done" });
    expect(opened).toBe(0);
    const stored = (await fakeBrowser.storage.local.get("recommend:result:9"))["recommend:result:9"] as { releases: Array<{ key: string; item?: object }> };
    expect(stored).toMatchObject({ v: 3, generatedAt: NOW, settings: { what: "local" }, releases: [{ key: "a1", item: { type: "a", id: 1, bandId: 1, artId: 0, title: "", artist: "", supporters: 5 } }, { key: "a2", item: { type: "a", id: 2, bandId: 5, artId: 7, title: "Y", artist: "y", supporters: 3 } }, { key: "a3", item: { type: "a", id: 3, bandId: 777, artId: 0, title: "", artist: "", supporters: 1 } }, { key: "a4" }] });
    expect(stored).not.toHaveProperty("fans");
  });
  describe("020, 027: Like this from the server, a list a request", () => {
    const ID = "00000000000000aa";
    const like = { kind: "release" as const, key: "a10", bandId: 4, title: "Seed", artist: "Band" };
    const entry = (id: number, o: object = {}) => ({ type: "a" as const, id, title: `T${id}`, artist: `A${id}`, band: 100 + id, art: 200 + id, fans: 50, score: 1 / id, k: 3, ...o });
    const answer = (o: object = {}): LikeAnswer => ({ built_at: Math.floor(NOW / 1000) - 86_400, version: "like@020.1", known: 37, looked: 37, thin: false, items: [entry(1, { label: 9, released: 1_700_000_000 }), entry(2)], ...o });
    let asked: Array<{ fanId: number; seeds: unknown; buyers?: number[]; engine?: string }>; let replies: Array<Liked | null>; let opened: number; let p: ReturnType<typeof port>;
    /** 027 B2: the taste relay as the hub sees it: the keys of each ask, and what it answers. */
    let tasteAsks: string[][] = []; let tasteReply: TasteScores = { ok: false, why: "none" };
    const server = () => new RecommendHub({ store: async () => { opened++; return store; }, broadcastFeeds: (m) => { feeds.push(m); }, now: () => NOW,
      taste: async (keys) => { tasteAsks.push(keys); return tasteReply; },
      likeServer: async (fanId, seeds, buyers, engine) => { asked.push({ fanId, seeds, ...(buyers ? { buyers } : {}), ...(engine && engine !== "walk" ? { engine } : {}) }); return replies.length > 1 ? replies.shift()! : replies[0] ?? null; } });
    beforeEach(() => { asked = []; replies = []; opened = 0; tasteAsks = []; tasteReply = { ok: false, why: "none" }; p = port(); hub = server(); });
    type List = Extract<WorkerToFeed, { type: "likeList" }>;
    const lists = (from = p) => from.sent.filter((m): m is List => m.type === "likeList");
    const press = async (m: object = {}, from = p) => { hub.onFeed(from, { type: "like", fanId: 9, id: ID, like, seeds: ["a10"], ...m }); await hub.idle(); };
    const running = { type: "likeState", state: "running", id: ID };
    const failed = (reason: string, id = ID) => ({ type: "likeState", state: "failed", reason, id });

    it("A5: a served list is posted to the asking port and to no other, in the message's own shape, and nothing of it is written anywhere", async () => {
      const before = Object.keys(await fakeBrowser.storage.local.get(null)).sort();
      const other = port(); hub.onFeed(other, { type: "impressions", fanId: 9, rows: [] });   // another feed tab, known to the hub
      replies = [{ ok: true, data: answer({ seed: { type: "a", title: "Seed album", artist: "Band" } }) }];
      await press({ seeds: ["a10", "t7"] });
      expect(asked).toEqual([{ fanId: 9, seeds: [["a", 10], ["t", 7]] }]);
      expect(opened).toBe(0);                                              // no store read for any entry
      expect(p.sent).toEqual([running, { type: "likeList", id: ID, builtAt: NOW, nightAt: (Math.floor(NOW / 1000) - 86_400) * 1000, engine: "walk", order: "list", seed: { type: "a", title: "Seed album", artist: "Band" }, releases: [
        { key: "a1", score: 1, neighbours: 3, shared: 0, bandId: 101, reason: { form: "bought", fans: 3, of: 37 }, item: { type: "a", id: 1, bandId: 101, artId: 201, title: "T1", artist: "A1", supporters: 50, releasedAt: 1_700_000_000_000 } },
        { key: "a2", score: 0.5, neighbours: 3, shared: 0, bandId: 102, reason: { form: "bought", fans: 3, of: 37 }, item: { type: "a", id: 2, bandId: 102, artId: 202, title: "T2", artist: "A2", supporters: 50 } },
      ] }]);
      expect(WorkerToFeedSchema.safeParse(p.sent[1]).success).toBe(true);
      expect(other.sent).toEqual([]); expect(feeds).toEqual([]);             // no broadcast: a tab that did not ask hears nothing
      expect(Object.keys(await fakeBrowser.storage.local.get(null)).sort()).toEqual(before);   // AC-6: nothing of a result reaches storage
      expect(JSON.stringify(await fakeBrowser.storage.local.get(null))).not.toContain("T1");
    });

    it("A5: the hold is memory and nothing more: a seed it has is answered with no fetch, to whoever asks; a miss asks; it keeps the last three, one fan's are not another's, and Forget empties it", async () => {
      replies = [{ ok: true, data: answer() }];
      await press();
      expect(asked.length).toBe(1);
      const back = port(); await press({ id: "00000000000000bb" }, back);   // a Back moments later, or a second tab on the same seed
      expect(asked.length).toBe(1);
      expect(back.sent).toEqual([{ ...lists()[0], id: "00000000000000bb" }]);   // drawn at once: no "Finding similar…" on the way
      await press({ seeds: ["a11"] }); await press({ seeds: ["a12"] });
      expect(asked.length).toBe(3);
      await press(); expect(asked.length).toBe(3);                          // a10 is still one of the last three
      await press({ seeds: ["a13"] }); await press({ seeds: ["a11"] });    // a11 was the oldest held: asked again
      expect(asked.length).toBe(5);
      await press({ fanId: 8 }); expect(asked.length).toBe(6);              // another fan's ask is never answered from this one's
      hub.onFeed(p, { type: "forget" }); await hub.idle();
      await press(); expect(asked.length).toBe(7);
      // What the hold answers is cut again each time: something hidden since is gone from the next list.
      await fakeBrowser.storage.local.set({ "recommend:negatives:9": { writtenAt: NOW, items: ["a1"], fans: [] } });
      await press(); expect(asked.length).toBe(7);
      expect(lists().at(-1)!.releases.map((r) => r.key)).toEqual(["a2"]);
    });

    it("A5: an ask of the server is off the hub's one chain: a play's listen row is written while an ask is still out", async () => {
      let answerNow: (r: Liked) => void = () => undefined;
      hub = new RecommendHub({ store: async () => store, broadcastFeeds: (m) => { feeds.push(m); }, now: () => NOW, likeServer: () => new Promise((resolve) => { answerNow = resolve; }) });
      hub.onFeed(p, { type: "like", fanId: 9, id: ID, like, seeds: ["a10"] });
      await vi.waitFor(() => expect(p.sent).toEqual([running]));
      hub.track({ kind: "seen", key: "a1" }); hub.track({ kind: "tick", key: "a1", position: 31 }); hub.track({ kind: "ended", key: "a1" });
      await vi.waitFor(async () => expect((await store.listens(0)).map((r) => r.key)).toEqual(["a1"]), { timeout: 2_000 });
      expect(lists()).toEqual([]);                                          // the ask is still out
      // Asks themselves go one at a time: a second waits for the first.
      const second = port(); hub.onFeed(second, { type: "like", fanId: 9, id: "00000000000000bb", like, seeds: ["a11"] });
      await new Promise((r) => setTimeout(r, 20));
      expect(second.sent).toEqual([]);
      answerNow({ ok: true, data: answer() });
      await vi.waitFor(() => expect(lists().length).toBe(1));
      await vi.waitFor(() => expect(second.sent.length).toBe(1));
      answerNow({ ok: true, data: answer() }); await hub.idle();
    });

    it("027: there is no walk in the browser to fall back to: the sync gone since the page looked, or a build with no server, is said by its code to the tab that asked and nothing else happens", async () => {
      replies = [null];                                                    // a disconnect mid-press
      await press();
      expect(asked.length).toBe(1);
      expect(p.sent.at(-1)).toEqual(failed("not-connected"));
      const bare = new RecommendHub({ store: async () => { opened++; return store; }, broadcastFeeds: (m) => { feeds.push(m); }, now: () => NOW });
      bare.onFeed(p, { type: "like", fanId: 9, id: ID, like, seeds: ["a10"] }); await bare.idle();   // a build with no server
      expect(p.sent.at(-1)).toEqual(failed("not-connected"));
      expect(lists()).toEqual([]); expect(opened).toBe(0); expect(feeds).toEqual([]);
      // An ask that throws in the worker still names its list, so the tab that asked hears it.
      const broken = new RecommendHub({ store: async () => store, broadcastFeeds: (m) => { feeds.push(m); }, now: () => NOW, likeServer: async () => { throw new TypeError("x"); } });
      broken.onFeed(p, { type: "like", fanId: 9, id: ID, like, seeds: ["a10"] }); await broken.idle();
      expect(p.sent.at(-1)).toEqual(failed("worker: TypeError"));
    });

    it("a server that gives no list says which, as a code, and no list is posted", async () => {
      for (const why of ["server-away", "not-connected", "too-many", "no-data", "busy"] as const) {
        replies = [{ ok: false, why }]; await press();
        expect(p.sent.at(-1)).toEqual(failed(why));
      }
      expect(lists()).toEqual([]);
      replies = [{ ok: true, data: answer() }]; await press();              // a failure is never held: the next ask goes to the server
      expect(asked.length).toBe(6); expect(lists().length).toBe(1);
    });

    it("a thin seed waits for the buyer list: the second answer's list, or the first's when the second has none", async () => {
      const first = answer({ thin: true, known: 7, looked: 7, items: [entry(1)] });
      const second = answer({ thin: true, known: 7, looked: 0, items: [{ ...entry(3), k: undefined, score: undefined }, { ...entry(4), k: undefined, score: undefined }] });
      replies = [{ ok: true, data: first }]; await press();
      expect(p.sent.at(-1)).toEqual({ type: "likeState", state: "running", reason: "thin", id: ID }); expect(lists()).toEqual([]);
      replies = [{ ok: true, data: second }]; await press({ buyers: [5, 6] });
      expect(asked.at(-1)).toEqual({ fanId: 9, seeds: [["a", 10]], buyers: [5, 6] });
      // A set walk has no scores: the server's order stands.
      expect(lists().at(-1)).toMatchObject({ releases: [{ key: "a3", neighbours: 0, reason: { form: "bought" } }, { key: "a4" }] });
      expect(lists().at(-1)!.releases[0]).not.toHaveProperty("reason.fans");
      expect(WorkerToFeedSchema.safeParse(lists().at(-1)).success).toBe(true);
      // The second has none, the second did not come, or the buyer list could not be read (no buyers): the first's.
      for (const [again, m] of [[{ ok: true, data: answer({ thin: true, known: 7, looked: 0, items: [] }) }, { buyers: [5] }], [{ ok: false, why: "server-away" }, { buyers: [5] }], [null, { buyers: [] }]] as Array<[Liked | null, object]>) {
        hub = server(); p = port();                                         // a worker that holds nothing yet
        replies = [{ ok: true, data: first }]; await press(); const n = asked.length;
        replies = again ? [again] : []; await press(m);
        expect(asked.length).toBe(again ? n + 1 : n);
        expect(lists().at(-1)).toMatchObject({ id: ID, releases: [{ key: "a1", reason: { form: "bought", fans: 3, of: 7 } }] });
      }
      // The list a thin seed came to is held as any other: asked again without buyers, it is not thin again.
      { const n = asked.length; await press(); expect(asked.length).toBe(n); expect(p.sent.at(-1)).toMatchObject({ type: "likeList" }); }
      // Another seed asked in between (another tab) neither takes nor drops what is held for this one.
      hub = server(); p = port();
      replies = [{ ok: true, data: first }]; await press();
      replies = [{ ok: true, data: answer() }]; await press({ id: "00000000000000cc", like: { ...like, key: "a77" }, seeds: ["a77"] });
      expect(p.sent.at(-1)).toMatchObject({ type: "likeList", id: "00000000000000cc" });
      { const n = asked.length; replies = []; await press({ buyers: [] }); expect(asked.length).toBe(n); expect(p.sent.at(-1)).toMatchObject({ type: "likeList", id: ID }); }
      // Still nothing after the read: 019's sentence, by its code, and no list.
      hub = server(); p = port();
      replies = [{ ok: true, data: answer({ thin: true, known: 2, looked: 0, items: [] }) }]; await press(); await press({ buyers: [] });
      expect(p.sent.at(-1)).toEqual(failed("empty")); expect(lists()).toEqual([]);
      // A second ask that arrives with nothing held (the worker restarted) is simply asked.
      hub = new RecommendHub({ store: async () => store, broadcastFeeds: (m) => { feeds.push(m); }, now: () => NOW, likeServer: async () => ({ ok: true, data: second }) });
      await press({ buyers: [5] });
      expect(p.sent.at(-1)).toMatchObject({ type: "likeList", releases: [{ key: "a3" }, { key: "a4" }] });
    });

    it("AC-19, 023: a For you read and a Like never refuse each other: they share no model", async () => {
      replies = [{ ok: true, data: answer() }];
      hub.onFeed(p, { type: "generate", fanId: 9, settings: { what: "local" } }); await hub.idle();
      await press();
      expect(p.sent.at(-1)).toMatchObject({ type: "likeList", id: ID });
      hub.onFeed(p, { type: "generate", fanId: 9, settings: { what: "local" } }); await hub.idle();
      expect(feeds.at(-1)).toMatchObject({ type: "generateState", state: "failed", reason: expect.stringMatching(/^This browser is not connected/) });
    });

    it("T11, the cut: the seed's band or label, the owned and the hidden go before the pages; three a band and a label a page; 200 kept", async () => {
      await fakeBrowser.storage.local.set({ "collection:9": { writtenAt: NOW, owned: ["a2", "t3"], wishlisted: ["a4"], following: [], purchasedAt: {} }, "recommend:negatives:9": { writtenAt: NOW, items: ["a5"], fans: [] } });
      const many = [entry(1), entry(2), { ...entry(3), type: "t" as const }, entry(4), entry(5), entry(6, { band: undefined }), entry(7, { title: "x".repeat(300), artist: undefined, art: undefined }),
        ...[11, 12, 13, 14, 15].map((id) => entry(id, { band: 300 })), ...[21, 22, 23, 24].map((id) => entry(id, { label: 400 })), ...Array.from({ length: 260 }, (_, i) => entry(1000 + i))];
      replies = [{ ok: true, data: answer({ items: many }) }]; await press();
      const got = lists().at(-1)!.releases; const keys = got.map((r) => r.key);
      expect(keys.slice(0, 2)).toEqual(["a1", "a4"]);                      // owned a2 and t3 and hidden a5 are out; a wishlisted one stays
      expect(keys).not.toContain("a6");                                    // no band: a card could not load or play it
      expect(got.find((r) => r.key === "a7")!.item).toEqual({ type: "a", id: 7, bandId: 107, artId: 0, title: "x".repeat(200), artist: "", supporters: 50 });
      const firstPage = got.slice(0, 20);
      expect(firstPage.filter((r) => r.item?.bandId === 300).length).toBe(3); expect(firstPage.filter((r) => ["a21", "a22", "a23", "a24"].includes(r.key)).length).toBe(3);
      expect(keys).toContain("a15"); expect(keys).toContain("a24");        // what a page turned away waits for the next
      expect(got.length).toBe(200);
      expect(WorkerToFeedSchema.safeParse(lists().at(-1)).success).toBe(true);
      // A band seed leaves out everything by that band; a label seed everything on that label or sold by it.
      const mixed = [entry(31, { band: 77 }), entry(32, { label: 77 }), entry(33)];
      replies = [{ ok: true, data: answer({ items: mixed }) }];
      await press({ like: { ...like, kind: "band", key: null, bandId: 77 }, seeds: ["a50", "a51"] });
      expect(lists().at(-1)!.releases.map((r) => r.key)).toEqual(["a32", "a33"]);
      await press({ like: { ...like, kind: "label", key: null, bandId: 77 }, seeds: ["a50"] });
      expect(lists().at(-1)!.releases.map((r) => r.key)).toEqual(["a33"]);
    });

    describe("027 B2 (AC-14): the order, applied to the whole answer before the variety rule and the 200", () => {
      const scores = (m: Record<string, number>): TasteScores => ({ ok: true, scores: new Map(Object.entries(m)) });
      const keys = () => lists().at(-1)!.releases.map((r) => r.key);

      it("Your taste: the kept items by the fan's score, unscored last in the engine's order; it reverses; the list says its order and how many were scored; nothing owned or hidden is asked about", async () => {
        await fakeBrowser.storage.local.set({ "collection:9": { writtenAt: NOW, owned: ["a2"], wishlisted: [], following: [], purchasedAt: {} } });
        replies = [{ ok: true, data: answer({ items: [entry(1), entry(2), entry(3), entry(4), entry(5)] }) }];
        tasteReply = scores({ a4: 900, a3: 100, a5: 900 });
        await press({ order: "taste" });
        expect(tasteAsks).toEqual([["a1", "a3", "a4", "a5"]]);
        expect(keys()).toEqual(["a4", "a5", "a3", "a1"]);                    // a tie keeps the engine's order; a1 has no score
        expect(lists().at(-1)).toMatchObject({ order: "taste", scored: 3, of: 4 });
        expect(lists().at(-1)).not.toHaveProperty("reversed");
        expect(lists().at(-1)!.releases[0]!.score).toBe(1 / 4);             // an entry keeps the engine's score, whatever order it is drawn in
        expect(WorkerToFeedSchema.safeParse(lists().at(-1)).success).toBe(true);
        await press({ order: "taste", reversed: true });
        expect(keys()).toEqual(["a3", "a4", "a5", "a1"]);
        expect(lists().at(-1)).toMatchObject({ order: "taste", reversed: true, scored: 3, of: 4 });
        expect(asked.length).toBe(1);                                       // an order press asks /like nothing while the hold has the answer
      });

      it("Blended: the engine's order and the fan's taste fused by rank; it does not reverse; a set walk's places stand in for its scores", async () => {
        replies = [{ ok: true, data: answer({ items: [entry(1), entry(2), entry(3), entry(4)] }) }];
        tasteReply = scores({ a4: 900, a3: 800 });
        await press({ order: "blended", reversed: true });
        // a4: 1/64 + 1/61, a3: 1/63 + 1/62, a1: 1/61, a2: 1/62.
        expect(keys()).toEqual(["a4", "a3", "a1", "a2"]);
        expect(lists().at(-1)).toMatchObject({ order: "blended", scored: 2, of: 4 });
        expect(lists().at(-1)).not.toHaveProperty("reversed");
        const set = [1, 2, 3, 4].map((id) => ({ ...entry(id), k: undefined, score: undefined }));
        replies = [{ ok: true, data: answer({ items: set }) }];
        await press({ order: "blended", like: { ...like, kind: "band", key: null, bandId: 77 }, seeds: ["a50", "a51"] });
        expect(keys()).toEqual(["a4", "a3", "a1", "a2"]);
      });

      it("the order comes before the variety rule: a band with five albums at the top of taste still shows three a page", async () => {
        const many = [...Array.from({ length: 30 }, (_, i) => entry(100 + i)), ...[11, 12, 13, 14, 15].map((id) => entry(id, { band: 300 }))];
        replies = [{ ok: true, data: answer({ items: many }) }];
        tasteReply = scores({ a11: 990, a12: 980, a13: 970, a14: 960, a15: 950, a120: 500 });
        await press({ order: "taste" });
        const got = lists().at(-1)!.releases;
        expect(got.slice(0, 4).map((r) => r.key)).toEqual(["a11", "a12", "a13", "a120"]);
        expect(got.slice(0, 20).filter((r) => r.item?.bandId === 300).length).toBe(3);
        expect(got.slice(20, 22).map((r) => r.key)).toEqual(["a14", "a15"]);   // what the page turned away leads the next
      });

      it("the order is cut before the 200: of 260 kept, the 200 closest to the fan's taste are the list, not the engine's top 200 re-sorted", async () => {
        const many = Array.from({ length: 260 }, (_, i) => entry(1000 + i));
        replies = [{ ok: true, data: answer({ items: many }) }];
        tasteReply = scores(Object.fromEntries(many.map((e, i) => [`a${e.id}`, i])));   // the engine's last is the closest
        await press({ order: "taste" });
        expect(keys().length).toBe(200);
        expect(keys()[0]).toBe("a1259"); expect(keys()).not.toContain("a1000");
        expect(lists().at(-1)).toMatchObject({ scored: 260, of: 260 });
      });

      it("an order change re-cuts the held answer with no /like ask and one ask of the relay; with the hold empty /like is asked first; List order asks the relay nothing", async () => {
        replies = [{ ok: true, data: answer() }]; tasteReply = scores({ a2: 700 });
        await press();
        expect(tasteAsks).toEqual([]); expect(lists().at(-1)).toMatchObject({ order: "list" }); expect(keys()).toEqual(["a1", "a2"]);
        await press({ order: "taste" }); await press({ order: "blended" }); await press({ order: "list" });
        expect(asked.length).toBe(1); expect(tasteAsks.length).toBe(2);
        hub = server(); p = port();                                         // the worker slept: nothing held
        await press({ order: "taste" });
        expect(asked.length).toBe(2);
        expect(p.sent.map((m) => m.type)).toEqual(["likeState", "likeList"]);
        expect(keys()).toEqual(["a2", "a1"]);
      });

      it("an order that cannot answer (026's states, or a build with no relay) posts the list in the engine's order and says why by its code", async () => {
        replies = [{ ok: true, data: answer() }];
        for (const why of ["none", "away", "not-connected", "too-many"] as const) {
          tasteReply = { ok: false, why };
          await press({ order: why === "none" ? "blended" : "taste", reversed: true });
          expect(lists().at(-1)).toMatchObject({ order: "list", tasteWhy: why }); expect(keys()).toEqual(["a1", "a2"]);
          expect(lists().at(-1)).not.toHaveProperty("reversed"); expect(lists().at(-1)).not.toHaveProperty("scored");
          expect(WorkerToFeedSchema.safeParse(lists().at(-1)).success).toBe(true);
        }
        const bare = new RecommendHub({ store: async () => store, broadcastFeeds: (m) => { feeds.push(m); }, now: () => NOW, likeServer: async () => ({ ok: true, data: answer() }) });
        bare.onFeed(p, { type: "like", fanId: 9, id: ID, like, seeds: ["a10"], order: "taste" }); await bare.idle();
        expect(lists().at(-1)).toMatchObject({ order: "list", tasteWhy: "not-connected" });
      });
    });

    describe("027 C5: Nearby albums", () => {
      const nearAnswer = (o: object = {}): LikeAnswer => answer({ engine: "near", known: 0, looked: 0, items: [{ ...entry(3), k: undefined, score: undefined }, { ...entry(4), k: undefined, score: undefined }], ...o });
      it("asks the server with its word, cuts the answer as a walk's with each place standing in for a score, names the engine on the list and draws the reason as near", async () => {
        replies = [{ ok: true, data: nearAnswer() }];
        await press({ engine: "near" });
        expect(asked).toEqual([{ fanId: 9, seeds: [["a", 10]], engine: "near" }]);
        const l = lists().at(-1)!;
        expect(l).toMatchObject({ engine: "near", order: "list", releases: [{ key: "a3", reason: { form: "near" } }, { key: "a4", reason: { form: "near" } }] });
        expect(l.releases[0]!.score).toBe(1); expect(l.releases[1]!.score).toBe(0.5);
        expect(WorkerToFeedSchema.safeParse(l).success).toBe(true);
        // A walk's list says its engine too.
        replies = [{ ok: true, data: answer() }]; await press();
        expect(lists().at(-1)).toMatchObject({ engine: "walk" });
      });
      it("the hold is keyed by engine: a walk held does not answer a Nearby ask, nor the other way; each is held for its own", async () => {
        replies = [{ ok: true, data: answer() }]; await press();
        replies = [{ ok: true, data: nearAnswer() }]; await press({ engine: "near" });
        expect(asked.length).toBe(2);
        await press(); await press({ engine: "near" });
        expect(asked.length).toBe(2);
        expect(lists().map((l) => l.engine)).toEqual(["walk", "near", "walk", "near"]);
      });
      it("cannot answer: no index is near-none, an empty row near-seed; never thin, so nothing is held for buyers and no second ask follows", async () => {
        replies = [{ ok: false, why: "near-none" }]; await press({ engine: "near" });
        expect(p.sent.at(-1)).toEqual(failed("near-none"));
        replies = [{ ok: true, data: nearAnswer({ items: [] }) }]; await press({ engine: "near" });
        expect(p.sent.at(-1)).toEqual(failed("near-seed"));
        replies = [{ ok: true, data: nearAnswer({ thin: true, known: 3 }) }]; await press({ engine: "near" });
        expect(lists().at(-1)).toMatchObject({ engine: "near" });                    // a thin flag on a Nearby answer means nothing: it is drawn
        expect(asked.every((a) => !a.buyers)).toBe(true);
      });
      it("the three orders and the 200 run over a Nearby answer as over a walk's", async () => {
        const many = Array.from({ length: 260 }, (_, i) => ({ ...entry(1000 + i), k: undefined, score: undefined }));
        replies = [{ ok: true, data: nearAnswer({ items: many }) }];
        tasteAsks = []; tasteReply = { ok: true, scores: new Map([["a1259", 900]]) };
        await press({ engine: "near", order: "taste" });
        expect(lists().at(-1)).toMatchObject({ engine: "near", order: "taste", scored: 1, of: 260 });
        expect(lists().at(-1)!.releases.length).toBe(200); expect(lists().at(-1)!.releases[0]!.key).toBe("a1259");
      });
    });

    it("T11: a list that is all owned or hidden says so by its code and posts no list", async () => {
      await fakeBrowser.storage.local.set({ "collection:9": { writtenAt: NOW, owned: ["a1"], wishlisted: [], following: [], purchasedAt: {} }, "recommend:negatives:9": { writtenAt: NOW, items: ["a2"], fans: [] } });
      replies = [{ ok: true, data: answer() }]; await press();
      expect(p.sent.at(-1)).toEqual(failed("all-yours"));
      expect(lists()).toEqual([]);
    });
  });
  it("the listen log: a play past the seen mark that ends is `ended`, one left for another is `skipped` with its seconds, one that never reached the mark writes nothing; 027: a seen play notes nothing for a pass", async () => {
    hub.track({ kind: "tick", key: "a1", position: 1 });
    hub.track({ kind: "seen", key: "a1" });
    await hub.idle();
    expect(Object.keys(await fakeBrowser.storage.local.get(null)).filter((k) => k.startsWith("recommend:pass"))).toEqual([]);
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
    hub.track({ kind: "seen", key: "a1", origin: "albums@012.1" });
    hub.track({ kind: "tick", key: "a1", position: 30, origin: "albums@012.1" });
    hub.track({ kind: "ended", key: "a1" });
    hub.track({ kind: "seen", key: "a2" });
    hub.track({ kind: "tick", key: "a2", position: 5 });
    hub.track({ kind: "ended", key: "a2" });
    await hub.idle();
    const rows = await store.listens(0);
    expect(rows.map((r) => [r.key, r.origin])).toEqual([["a1", "albums@012.1"], ["a2", undefined]]);
  });
  it("Forget empties the listen log, what is left of the graph and every key of the feature, then says what it freed", async () => {
    const p = port();
    await seedGraph();
    await fakeBrowser.storage.local.set({ "recommend:result:9": { v: 1 }, "recommend:negatives:9": { writtenAt: 1, items: [], fans: [] }, "recommend:likes:9": [], "recommend:graph-cleared": 1, ratelimit: { events: [] }, "collectors:aA": { fanIds: [1] }, settings: { enabled: true, background: true, recommend: true, buyAtMinimum: true } });
    hub.track({ kind: "seen", key: "aA" }); hub.track({ kind: "tick", key: "aA", position: 5 }); hub.track({ kind: "ended", key: "aA" });
    await hub.idle();
    await fakeBrowser.storage.local.set({ "band:77": { v: 2, checkedAt: NOW, newestAt: null, name: "B", kind: "artist", count: 0, releases: [] } }); // 010: the band cache goes with the rest
    await fakeBrowser.storage.local.set({ "heard:9": { writtenAt: 1, keys: { aA: 1 } }, "heard:seeded:9": 1, "metrics:9": { v: 1, actions: [["a1", "cart", 1]] } });
    hub.onFeed(p, { type: "forget" });
    await hub.idle();
    expect(await graphCounts()).toEqual([0, 0, 0, 0]); expect(await store.listens(0)).toEqual([]);
    const all = await fakeBrowser.storage.local.get(null);
    expect(Object.keys(all).filter((k) => k.startsWith("recommend:") || k === "ratelimit")).toEqual([]);
    expect(all.settings).toEqual({ enabled: true, background: true, recommend: false, buyAtMinimum: true });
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
  describe("027 AC-3: the graph's cleanup, once", () => {
    const OLD = { "recommend:pass:9": { phase: "fans" }, "recommend:driver": { state: "waiting", at: 1 }, pass: { holder: "x" }, "recommend:like:9": [{ v: 1 }], "diag:model": { stage: "x", at: 1 } };
    const KEPT = { "recommend:negatives:9": { writtenAt: 1, items: ["a5"], fans: [] }, "recommend:ui:9": { tab: "like" }, "recommend:likes:9": [] };
    const keys = async () => Object.keys(await fakeBrowser.storage.local.get(null));
    it("at start with no mark: the four stores emptied, the pass's keys and the old kept lists removed, the plays and every other key left, and the mark written", async () => {
      await seedGraph(); await fakeBrowser.storage.local.set({ ...OLD, ...KEPT });
      await store.putListen({ key: "a1", at: NOW, seconds: 30, outcome: "ended" }, { cap: 10, maxAgeMs: 1e12 });
      await hub.start();
      expect(await graphCounts()).toEqual([0, 0, 0, 0]);
      expect((await store.listens(0)).map((r) => r.key)).toEqual(["a1"]);
      const left = await keys();
      for (const k of Object.keys(OLD)) expect(left).not.toContain(k);
      for (const k of [...Object.keys(KEPT), "collection:9", "collectors:aA"]) expect(left).toContain(k);
      expect((await fakeBrowser.storage.local.get("recommend:graph-cleared"))["recommend:graph-cleared"]).toBe(NOW);
    });
    it("a cleanup that fails leaves no mark, and the next start tries again", async () => {
      await seedGraph(); await fakeBrowser.storage.local.set(OLD);
      let fail = true;
      const flaky = new RecommendHub({ store: async () => ({ clearGraph: async () => { if (fail) throw new DOMException("blocked", "AbortError"); await store.clearGraph(); } }) as unknown as GraphStore, broadcastFeeds: () => undefined, now: () => NOW });
      await flaky.start();
      expect(await graphCounts()).toEqual([1, 1, 1, 1]);
      expect(await keys()).not.toContain("recommend:graph-cleared");
      expect(await keys()).toContain("recommend:pass:9");   // the mark is last: nothing after the failed transaction ran
      fail = false; await flaky.start();
      expect(await graphCounts()).toEqual([0, 0, 0, 0]);
      expect(await keys()).toContain("recommend:graph-cleared");
    });
    it("with the mark set nothing is touched", async () => {
      await seedGraph(); await fakeBrowser.storage.local.set({ ...OLD, "recommend:graph-cleared": 1 });
      await hub.start();
      expect(await graphCounts()).toEqual([1, 1, 1, 1]);
      for (const k of Object.keys(OLD)) expect(await keys()).toContain(k);
    });
  });
  it("014 AC-3: drawn cards from the page land in the impressions log", async () => {
    const { readImpressions } = await import("../recommend/metrics");
    const p = port();
    expect(hub.onFeed(p, { type: "impressions", fanId: 9, rows: [["a11", 0, NOW, "local@1", NOW]] })).toBe(true);
    await hub.idle();
    expect(await readImpressions(9)).toEqual([["a11", 0, NOW, "local@1", NOW]]);
  });
  it("014 review: a buyer list that kept band id 0 does not make a card's item (the tab would ask Bandcamp with band_id=0)", async () => {
    const { readResult } = await import("../recommend/stores");
    await putCollectors("a77", { fanIds: [1], total: 1, complete: true }, NOW, 0);
    await putCollectors("a78", { fanIds: [1], total: 1, complete: true }, NOW, 5);
    const p = port();
    const answer = { built_at: NOW - 1_000, items: [{ album_id: 77, score: 0.5, reasons: [] }, { album_id: 78, score: 0.4, reasons: [] }] };
    hub = new RecommendHub({ store: async () => store, broadcastFeeds: (m) => { feeds.push(m); }, now: () => NOW, fetchLocal: async () => answer });
    hub.onFeed(p, { type: "generate", fanId: 9, settings: { what: "local" } });
    await hub.idle();
    const stored = await readResult(9);
    expect(stored?.releases[0]!.item).toBeUndefined();
    expect(stored?.releases[1]!.item).toMatchObject({ bandId: 5 });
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
