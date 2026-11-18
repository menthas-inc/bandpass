import { describe, expect, it } from "vitest";
import { artUrl, BandRecordSchema, Current, FeedToWorker, PageState, PageStateRequest, PlayerRecord, PlayerView, PopupView, Stream, WorkerToFeed, WorkerToOffscreen } from "./messages";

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
  it("names the offscreen document's reasons and validates the graph, generate and model messages", async () => {
    const { FeedToWorker, OFFSCREEN_REASONS, WorkerToOffscreen, OffscreenToWorker, GenerateSettingsSchema } = await import("./messages");
    expect(OFFSCREEN_REASONS).toEqual(["AUDIO_PLAYBACK", "WORKERS"]);
    expect(FeedToWorker.safeParse({ type: "graphWrite", fans: [{ fanId: 1, slug: "f", fetchedAt: 1, items: [{ key: "a1", month: 202609 }], shared: 0, source: "buyers" }] }).success).toBe(true);
    expect(FeedToWorker.safeParse({ type: "graphWrite", fans: Array.from({ length: 51 }, (_, i) => ({ fanId: i, slug: "f", fetchedAt: 1, items: [], shared: 0, source: "buyers" })) }).success).toBe(false);
    expect(FeedToWorker.safeParse({ type: "generate", fanId: 9, settings: { what: "albums", taste: 1, seed: "30d" } }).success).toBe(true);
    expect(GenerateSettingsSchema.safeParse({ what: "albums", taste: 3, seed: "all" }).success).toBe(false);
    expect(WorkerToOffscreen.safeParse({ type: "model", command: "cancel" }).success).toBe(true);
    expect(OffscreenToWorker.safeParse({ type: "modelProgress", done: 1, of: 2 }).success).toBe(true);
    expect(OffscreenToWorker.safeParse({ type: "modelResult", result: { releases: [], fans: [], score: null, graph: { fans: 0, items: 0 } } }).success).toBe(true);
  });
  it("012: three separate sources, no Both; a hundred items per fan row, exploration fans, the item's album, label and genre, follow ids; the learned model's score", async () => {
    const { FeedToWorker, GenerateSettingsSchema, OffscreenToWorker, SnapshotSchema } = await import("./messages");
    for (const what of ["albums", "labels", "fans"]) expect(GenerateSettingsSchema.safeParse({ what, taste: 1, seed: "all" }).success).toBe(true);
    for (const what of ["both", "releases"]) expect(GenerateSettingsSchema.safeParse({ what, taste: 1, seed: "all" }).success).toBe(false);
    const row = (n: number) => ({ fanId: 1, fetchedAt: 1, items: Array.from({ length: n }, (_, i) => ({ key: `a${i}`, month: 202609 })), shared: 0, source: "explore" });
    expect(FeedToWorker.safeParse({ type: "graphWrite", fans: [row(100)] }).success).toBe(true);
    expect(FeedToWorker.safeParse({ type: "graphWrite", fans: [row(101)] }).success).toBe(false);
    expect(FeedToWorker.safeParse({ type: "graphWrite", items: [{ key: "t1", type: "t", id: 1, bandId: 2, artId: 3, title: "x", artist: "y", supporters: 4, seenAt: 1, albumId: 9, labelId: 8, labelName: "L", genreId: 10 }] }).success).toBe(true);
    expect(FeedToWorker.safeParse({ type: "graphWrite", follows: [{ fanId: 1, ids: Array.from({ length: 100 }, (_, i) => i), fetchedAt: 1 }] }).success).toBe(true);
    expect(FeedToWorker.safeParse({ type: "graphWrite", follows: [{ fanId: 1, ids: Array.from({ length: 101 }, (_, i) => i), fetchedAt: 1 }] }).success).toBe(false);
    const metric = { cases: 600, recall20: 0.18, recall100: 0.4, ndcg20: 0.1, se20: 0.01, reached: 0.7 };
    const score = { model: "albums", test: metric, close: metric, person: null, train: 1500, weights: [{ name: "walk", w: 0.9 }] };
    expect(OffscreenToWorker.safeParse({ type: "modelResult", result: { releases: [], fans: [], score, graph: { fans: 0, items: 0 } } }).success).toBe(true);
    expect(OffscreenToWorker.safeParse({ type: "modelResult", result: { releases: [], fans: [], score: { heldOut: 4, recovered: 0, k: 100 }, graph: { fans: 0, items: 0 } } }).success).toBe(false);
    const snap = { fanId: 1, owned: [], purchasedAt: {}, wished: [], followed: [], negatives: { items: [], fans: [] }, buyers: {}, fans: [], items: { t1: { key: "t1", type: "t", id: 1, bandId: 2, artId: 3, supporters: 4, albumId: 9, labelId: 8, genreId: 10 } }, follows: { 5: [6, 7] } };
    expect(SnapshotSchema.safeParse(snap).success).toBe(true);
  });
  it("010: a band record is admitted with an integer id, a kind from the enum, a bounded name and release keys of the story form; anything else is dropped", () => {
    const ok = { id: 1096119241, name: "Hyperdub", kind: "label", releases: [{ key: "a1263856049", releasedAt: 1_785_000_000_000 }, { key: "t5", releasedAt: null }] };
    expect(BandRecordSchema.safeParse(ok).success).toBe(true);
    expect(BandRecordSchema.safeParse({ ...ok, id: 1.5 }).success).toBe(false);
    expect(BandRecordSchema.safeParse({ ...ok, kind: "shop" }).success).toBe(false);
    expect(BandRecordSchema.safeParse({ ...ok, name: "x".repeat(401) }).success).toBe(false);
    expect(BandRecordSchema.safeParse({ ...ok, releases: [{ key: "x1", releasedAt: null }] }).success).toBe(false);
    expect(BandRecordSchema.safeParse({ ...ok, releases: [{ key: "a1", releasedAt: null, url: "https://x" }] }).success).toBe(false);
  });
});

describe("019 Like this messages", () => {
  it("a like carries ids, a kind and a bounded title, never an address; the model and its answer are bounded", async () => {
    const { FeedToWorker, WorkerToFeed, WorkerToOffscreen, OffscreenToWorker } = await import("./messages");
    const like = { kind: "release", key: "a12", bandId: 3, title: "Untrue", artist: "Burial" };
    expect(FeedToWorker.safeParse({ type: "like", fanId: 9, like }).success).toBe(true);
    expect(FeedToWorker.safeParse({ type: "like", fanId: 9, like: { ...like, kind: "band", key: null } }).success).toBe(true);
    expect(FeedToWorker.safeParse({ type: "like", fanId: 9, like: { ...like, key: "https://burial.bandcamp.com/album/untrue" } }).success).toBe(false);
    expect(FeedToWorker.safeParse({ type: "like", fanId: 9, like: { ...like, url: "https://burial.bandcamp.com/album/untrue" } }).success).toBe(false);
    expect(FeedToWorker.safeParse({ type: "like", fanId: 9, like: { ...like, title: "x".repeat(401) } }).success).toBe(false);
    expect(FeedToWorker.safeParse({ type: "like", fanId: 9, like: { ...like, kind: "fan" } }).success).toBe(false);
    expect(FeedToWorker.safeParse({ type: "cancelLike" }).success).toBe(true);
    expect(WorkerToFeed.safeParse({ type: "likeState", state: "refused", reason: "build-running" }).success).toBe(true);
    expect(WorkerToOffscreen.safeParse({ type: "model", command: "like", like, snapshot: { fanId: 1, owned: [], purchasedAt: {}, wished: [], followed: [], negatives: { items: [], fans: [] }, buyers: {}, fans: [], items: {} }, now: 1 }).success).toBe(true);
    expect(OffscreenToWorker.safeParse({ type: "likeResult", releases: [{ key: "a1", score: 0.1, fans: 2 }], graph: { fans: 1, items: 2 } }).success).toBe(true);
    expect(OffscreenToWorker.safeParse({ type: "likeResult", releases: Array.from({ length: 201 }, (_, i) => ({ key: `a${i}`, score: 0, fans: 0 })), graph: { fans: 1, items: 2 } }).success).toBe(false);
    expect(FeedToWorker.safeParse({ type: "graphWrite", fans: [{ fanId: 1, fetchedAt: 1, items: [], shared: 0, source: "like" }] }).success).toBe(true);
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
