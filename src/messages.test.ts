import { describe, expect, it } from "vitest";
import { artUrl, Current, FeedToWorker, PageState, PageStateRequest, PlayerRecord, PlayerView, PopupView, Stream, WorkerToFeed, WorkerToOffscreen } from "./messages";

describe("messages", () => {
  it("accepts the page-state request and rejects extras", () => {
    expect(PageStateRequest.safeParse({ type: "bandpass/page-state" }).success).toBe(true);
    expect(PageStateRequest.safeParse({ type: "bandpass/page-state", x: 1 }).success).toBe(false);
    expect(PageState.safeParse({ kind: "feed", stories: 3, mounted: true }).success).toBe(true);
  });
  it("a stream url must be https on Bandcamp's stream host (004 AC-16)", () => {
    expect(Stream.safeParse({ trackId: 1, url: "https://t4.bcbits.com/stream/abc/mp3-128/1?p=0&ts=1&t=x" }).success).toBe(true);
    expect(Stream.safeParse({ trackId: 1, url: "https://bandcamp.com/stream_redirect?enc=mp3-128&track_id=1&ts=1&t=abc" }).success).toBe(true);
    expect(Stream.safeParse({ trackId: 1, url: "https://bandcamp.com/collect_item_cb?x=1" }).success).toBe(false);
    expect(Stream.safeParse({ trackId: 1, url: "http://t4.bcbits.com/stream/abc" }).success).toBe(false);
    expect(Stream.safeParse({ trackId: 1, url: "https://evil.example/t4.bcbits.com/" }).success).toBe(false);
    expect(Stream.safeParse({ trackId: 1, url: "javascript:alert(1)" }).success).toBe(false);
  });
  it("the views and the record have no URL-bearing field", () => {
    for (const schema of [PlayerView, PopupView, PlayerRecord, Current]) {
      const shape = (schema as unknown as { def: { shape: Record<string, unknown> } }).def.shape;
      for (const k of Object.keys(shape)) expect(k.toLowerCase()).not.toMatch(/url|href|src|crumb|^streams?$/); // streamingLimit is a count
    }
  });
  it("a feed play message carries streams; a worker state message never can", () => {
    const current = { storyKey: "t1", trackId: 1, albumId: 2, bandId: 3, title: "T", artist: "A", album: "B", artId: 4, duration: 100, num: 1, tracks: [] };
    const ok = FeedToWorker.safeParse({ type: "play", fanId: 1, run: [], cursor: 0, current, streams: [{ trackId: 1, url: "https://t4.bcbits.com/s" }] });
    expect(ok.success).toBe(true);
    const view = { current, position: 0, duration: 0, buffered: 0, playing: false, busy: false, restored: false, needsFeed: false, note: null, queue: [], run: null, history: [], upcoming: [], streams: [] };
    const parsed = WorkerToFeed.safeParse({ type: "state", view });
    expect(parsed.success).toBe(true);
    expect(JSON.stringify(parsed.success && parsed.data)).not.toContain("streams");
    expect(WorkerToOffscreen.safeParse({ type: "load", stream: { trackId: 1, url: "https://t4.bcbits.com/s" }, startAt: 0, autoplay: true, metadata: { title: "", artist: "", album: "", artId: 0 } }).success).toBe(true);
  });
  it("builds art urls from ids only", () => {
    expect(artUrl(123)).toBe("https://f4.bcbits.com/img/a123_3.jpg");
    expect(artUrl(0)).toBeUndefined();
    expect(artUrl(1.5 as number)).toBeUndefined();
  });
});

describe("009 recommendations messages", () => {
  it("027: the offscreen document's one reason is audio; the graph's messages, the model's and the walk's answer are refused everywhere", async () => {
    const { FeedToWorker, OFFSCREEN_REASONS, WorkerToFeed, WorkerToOffscreen, OffscreenToWorker, GenerateSettingsSchema } = await import("./messages");
    expect(OFFSCREEN_REASONS).toEqual(["AUDIO_PLAYBACK"]);
    expect(FeedToWorker.safeParse({ type: "graphWrite", fans: [{ fanId: 1, slug: "f", fetchedAt: 1, items: [{ key: "a1", month: 202609 }], shared: 0, source: "buyers" }] }).success).toBe(false);
    expect(FeedToWorker.safeParse({ type: "graphWrite", items: [] }).success).toBe(false);
    expect(FeedToWorker.safeParse({ type: "graphRead", kind: "counts", requestId: 1 }).success).toBe(false);
    expect(WorkerToFeed.safeParse({ type: "graph", requestId: 1, counts: { fans: 1, items: 2 } }).success).toBe(false);
    expect(FeedToWorker.safeParse({ type: "generate", fanId: 9, settings: { what: "local" } }).success).toBe(true);
    // 023: one list, the server's. The sources built in the browser are refused, with or without their old knobs.
    for (const what of ["albums", "labels", "fans", "both"]) { expect(GenerateSettingsSchema.safeParse({ what }).success).toBe(false); expect(FeedToWorker.safeParse({ type: "generate", fanId: 9, settings: { what, taste: 1, seed: "all" } }).success).toBe(false); }
    expect(GenerateSettingsSchema.safeParse({ what: "local", taste: 1, seed: "all" }).data).toEqual({ what: "local" });
    for (const command of ["generate", "cancel", "like"]) expect(WorkerToOffscreen.safeParse({ type: "model", command }).success).toBe(false);
    for (const type of ["modelProgress", "modelResult", "likeResult", "modelError"]) expect(OffscreenToWorker.safeParse({ type, releases: [], graph: { fans: 0, items: 0 } }).success).toBe(false);
  });
});

describe("019 Like this messages", () => {
  it("a like carries ids, a kind, a bounded title and the keys to ask the server by, never an address; 027: none without keys, and no way to ask for the browser's walk", async () => {
    const { FeedToWorker, WorkerToFeed } = await import("./messages");
    const like = { kind: "release", key: "a12", bandId: 3, title: "Untrue", artist: "Burial" };
    const ask = (over: object = {}) => FeedToWorker.safeParse({ type: "like", fanId: 9, id: "0123456789abcdef", like, seeds: ["a12"], ...over });
    expect(ask().success).toBe(true);
    expect(ask({ buyers: [5, 6] }).success).toBe(true);
    expect(ask({ like: { ...like, kind: "band", key: null }, seeds: ["a1", "t2"] }).success).toBe(true);
    expect(ask({ seeds: undefined }).success).toBe(false);
    expect(ask({ seeds: [] }).success).toBe(false);
    expect(ask({ seeds: Array.from({ length: 21 }, (_, i) => `a${i}`) }).success).toBe(false);
    expect(ask({ source: "browser" }).data).not.toHaveProperty("source");
    expect(ask({ like: { ...like, key: "https://burial.bandcamp.com/album/untrue" } }).success).toBe(false);
    expect(ask({ like: { ...like, url: "https://burial.bandcamp.com/album/untrue" } }).success).toBe(false);
    expect(ask({ like: { ...like, title: "x".repeat(401) } }).success).toBe(false);
    expect(ask({ like: { ...like, kind: "fan" } }).success).toBe(false);
    expect(FeedToWorker.safeParse({ type: "cancelLike" }).success).toBe(false);
    expect(WorkerToFeed.safeParse({ type: "likeState", state: "failed", reason: "server-away", id: "0123456789abcdef" }).success).toBe(true);
    expect(WorkerToFeed.safeParse({ type: "likeState", state: "refused", reason: "build-running" }).success).toBe(false);
  });
});

describe("027 A5: a list is a message to the tab that asked", () => {
  const ID = "0123456789abcdef";
  const release = (n: number) => ({ key: `a${n}`, score: 1 / n, neighbours: 3, shared: 0, bandId: 5, reason: { form: "bought", fans: 3, of: 37 }, item: { type: "a", id: n, bandId: 5, artId: 9, title: "T", artist: "A", supporters: 4 } });
  it("likeList takes 200 releases and refuses 201; it carries an id this device wrote, the seed's words as text, and nothing of an address", async () => {
    const { WorkerToFeed } = await import("./messages");
    const list = (n: number, over: object = {}) => WorkerToFeed.safeParse({ type: "likeList", id: ID, builtAt: 5, nightAt: 4, releases: Array.from({ length: n }, (_, i) => release(i + 1)), ...over });
    expect(list(200).success).toBe(true);
    expect(list(201).success).toBe(false);
    expect(list(1, { seed: { type: "a", title: "Untrue", artist: "Burial" }, version: "like@020.1" }).success).toBe(true);
    expect(list(0).success).toBe(true);
    for (const over of [{ id: "a12" }, { id: `${ID}0` }, { id: undefined }, { seed: { title: "x".repeat(301) } }, { seed: { title: "T", artist: 7 } }, { releases: [{ ...release(1), key: "https://x.bandcamp.com/album/t" }] }, { builtAt: "now" }]) expect(list(1, over).success, JSON.stringify(over).slice(0, 50)).toBe(false);
    expect(list(1, { seed: { title: "T", url: "https://x.bandcamp.com" } }).data).toMatchObject({ seed: { title: "T" } });
    expect(JSON.stringify(list(1, { seed: { title: "T", url: "https://x.bandcamp.com" } }).data)).not.toContain("bandcamp.com");
  });
  it("an ask and its states name the list's id, sixteen hex: an ask without one is refused, and a state is the asking tab's alone", async () => {
    const { FeedToWorker, WorkerToFeed } = await import("./messages");
    const like = { kind: "release", key: "a12", bandId: 3, title: "", artist: "" };
    expect(FeedToWorker.safeParse({ type: "like", fanId: 9, id: ID, like, seeds: ["a12"] }).success).toBe(true);
    expect(FeedToWorker.safeParse({ type: "like", fanId: 9, like, seeds: ["a12"] }).success).toBe(false);
    expect(FeedToWorker.safeParse({ type: "like", fanId: 9, id: "Untrue by Burial", like, seeds: ["a12"] }).success).toBe(false);
    expect(WorkerToFeed.safeParse({ type: "likeState", state: "failed", reason: "server-away", id: ID }).success).toBe(true);
    expect(WorkerToFeed.safeParse({ type: "likeState", state: "running", reason: "thin", id: "a12" }).success).toBe(false);
  });
});

describe("006 sync messages", () => {
  it("the options page hands over a token or asks to disconnect, and nothing else", async () => {
    const { SyncToWorker } = await import("./messages");
    expect(SyncToWorker.safeParse({ type: "sync/connect", token: "bp_abc" }).success).toBe(true);
    expect(SyncToWorker.safeParse({ type: "sync/disconnect" }).success).toBe(true);
    for (const bad of [{ type: "sync/connect" }, { type: "sync/connect", token: 5 }, { type: "sync/connect", token: "x".repeat(121) }, { type: "sync/status" }, { type: "hello", fanId: 1 }, null, "sync/connect"])
      expect(SyncToWorker.safeParse(bad).success).toBe(false);
  });
});
