import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { PLAYER_KEY, PlayerWorker, type PortLike } from "./player";
import type { Current, QueueItem, RunItem } from "../messages";


class FakePort implements PortLike {
  sent: unknown[] = [];
  private cbs: Array<(m: unknown) => void> = [];
  private dcs: Array<() => void> = [];
  disconnected = false;
  constructor(public name: string, public sender: { id?: string; url?: string }) {}
  postMessage(m: unknown) { this.sent.push(m); }
  onMessage = { addListener: (cb: (m: unknown) => void) => { this.cbs.push(cb); } };
  onDisconnect = { addListener: (cb: () => void) => { this.dcs.push(cb); } };
  disconnect() { this.disconnected = true; for (const cb of this.dcs) cb(); }
  receive(m: unknown) { for (const cb of this.cbs) cb(m); }
  types() { return this.sent.map((m) => (m as { type: string }).type); }
  last<T = unknown>(type: string): T | undefined { return this.sent.filter((m) => (m as { type: string }).type === type).at(-1) as T | undefined; }
  all<T = unknown>(type: string): T[] { return this.sent.filter((m) => (m as { type: string }).type === type) as T[]; }
}
const OWN = "ext-id";
const feedPort = () => new FakePort("bandpass/feed", { id: OWN, url: "https://bandcamp.com/fan/feed" });
const offPort = () => new FakePort("bandpass/offscreen", { id: OWN, url: "chrome-extension://ext-id/offscreen.html" });
const popupPort = () => new FakePort("bandpass/popup", { id: OWN, url: "chrome-extension://ext-id/popup.html" });

const track = (id: number, num = 1): QueueItem => ({ trackId: id, albumId: 900, bandId: 5, title: `Track ${id}`, artist: "Band", artId: 1, duration: 100, num });
const current = (trackId: number, storyKey: string, tracks: QueueItem[] = [track(trackId)]): Current => ({ storyKey, trackId, albumId: 900, bandId: 5, title: `Track ${trackId}`, artist: "Band", album: "Album", artId: 1, duration: 100, num: tracks.find((t) => t.trackId === trackId)?.num ?? 1, tracks });
const runItem = (key: string, type: "a" | "t", id: number, featured: number): RunItem => ({ key, type, id, bandId: 5, featuredTrackId: featured, title: "Item", artist: "Band", artId: 1 });
const stream = (id: number) => ({ trackId: id, url: `https://t4.bcbits.com/stream/${id}` });
const tick = (n = 3) => Promise.all(Array.from({ length: n }, () => new Promise((r) => setTimeout(r, 0))));

describe("PlayerWorker (004)", () => {
  let worker: PlayerWorker; let ensure: ReturnType<typeof vi.fn<() => Promise<void>>>; let close: ReturnType<typeof vi.fn<() => Promise<void>>>;
  let off: FakePort; let feed: FakePort; let target: () => PlayerWorker; let accepted: boolean;
  beforeEach(async () => {
    fakeBrowser.reset();
    off = offPort(); feed = feedPort(); accepted = false; target = () => worker;
    ensure = vi.fn<() => Promise<void>>(async () => { if (!accepted) { accepted = true; target().accept(off); } });
    close = vi.fn<() => Promise<void>>(async () => undefined);
    worker = new PlayerWorker({ ownId: OWN, ensureOffscreen: ensure, closeOffscreen: close, now: () => 1_000_000 });
    await worker.start();
    worker.accept(feed);
  });
  afterEach(() => vi.useRealTimers());

  it("019: with Bandpass off, the recommendations messages never reach the hub, Like's and the impressions included (AC-14)", async () => {
    const seen: string[] = [];
    worker.attachRecommend({ onFeed: (_p: unknown, m: { type: string }) => { seen.push(m.type); return true; } } as never);
    await fakeBrowser.storage.local.set({ settings: { enabled: false, background: true, recommend: true, recommendExplore: "normal", buyAtMinimum: true } });
    await tick();
    for (const m of [{ type: "like", fanId: 9, like: { kind: "release", key: "a1", bandId: 2, title: "T", artist: "A" } }, { type: "cancelLike" }, { type: "impressions", fanId: 9, rows: [] }, { type: "generate", fanId: 9, settings: { what: "albums", taste: 1, seed: "all" } }]) feed.receive(m);
    await tick();
    expect(seen).toEqual([]);
  });
  it("admits ports by extension id and context; refuses strangers", () => {
    const stranger = new FakePort("bandpass/feed", { id: "other", url: "https://bandcamp.com/x/feed" });
    worker.accept(stranger);
    expect(stranger.disconnected).toBe(true);
    const wrongPage = new FakePort("bandpass/offscreen", { id: OWN, url: "https://bandcamp.com/offscreen.html" });
    worker.accept(wrongPage);
    expect(wrongPage.disconnected).toBe(true);
    const artist = new FakePort("bandpass/feed", { id: OWN, url: "https://someband.bandcamp.com/music" });
    worker.accept(artist); // 011: a band's own grid page plays, so its subdomain is a feed port
    expect(artist.disconnected).toBe(false);
    for (const url of ["https://a.b.bandcamp.com/music", "http://someband.bandcamp.com/music", "https://someband.bandcamp.com.evil.test/music", "https://someband.bandcamp.com:8443/music"]) {
      const odd = new FakePort("bandpass/feed", { id: OWN, url });
      worker.accept(odd);
      expect(odd.disconnected, url).toBe(true);
    }
    const host = new FakePort("bandpass/host", { id: OWN, url: "https://someband.bandcamp.com/album/x" });
    worker.accept(host); // an artist page's watcher may say "Bandcamp's player started" and nothing else
    expect(host.disconnected).toBe(false);
    const elsewhere = new FakePort("bandpass/feed", { id: OWN, url: "https://bandcamp.example/feed" });
    worker.accept(elsewhere);
    expect(elsewhere.disconnected).toBe(true);
  });
  it("play loads the stream into the offscreen document, saves the record without the url, and answers ticks with positions (AC-1, AC-8, AC-16)", async () => {
    feed.receive({ type: "play", fanId: 1, run: [runItem("t1", "t", 1, 1)], cursor: 0, current: current(1, "t1"), streams: [stream(1)] });
    await tick();
    expect(ensure).toHaveBeenCalled();
    const load = off.last<{ stream: { url: string }; autoplay: boolean }>("load")!;
    expect(load.stream.url).toBe("https://t4.bcbits.com/stream/1");
    expect(load.autoplay).toBe(true);
    const stored = JSON.stringify((await fakeBrowser.storage.local.get(PLAYER_KEY))[PLAYER_KEY]);
    expect(stored).toContain('"trackId":1');
    expect(stored).not.toContain("bcbits");
    off.receive({ type: "playing", playing: true });
    off.receive({ type: "tick", position: 12, buffered: 0.5, duration: 100 });
    await tick();
    expect(feed.last<{ position: number }>("position")!.position).toBe(12);
    expect(JSON.stringify(feed.sent)).not.toContain("bcbits");
    expect(worker.view().playing).toBe(true);
  });
  it("a release whose details carry a streaming limit of 3 still plays a track the fourth time: Bandpass counts and refuses nothing (2026-12-16)", async () => {
    feed.receive({ type: "play", fanId: 1, run: [runItem("t1", "t", 1, 1)], cursor: 0, current: ({ ...current(1, "t1"), streamingLimit: 3 } as Current), streams: [stream(1)] });
    await tick();
    for (let i = 0; i < 3; i++) {
      feed.receive({ type: "command", command: { command: "queue", item: track(1) } }); await tick();
      off.receive({ type: "ended" }); await tick();
      const need = feed.last<{ key: string }>("needItem");
      if (need && worker.view().busy) feed.receive({ type: "item", key: need.key, current: ({ ...current(1, "t1b" + i), streamingLimit: 3 } as Current), streams: [stream(1)], startTrackId: 1 });
      await tick();
    }
    expect(off.all("load").length).toBe(4);
    expect(worker.view().note).toBeNull();
  });
  it("on end: the queue first, then the next run item; the rest of an album is never played on its own (AC-4, tweak 2026-09-08)", async () => {
    const album = current(10, "a900", [track(10, 1), track(11, 2)]);
    feed.receive({ type: "play", fanId: 1, run: [runItem("a900", "a", 900, 10), runItem("t2", "t", 2, 2)], cursor: 0, current: album, streams: [stream(10), stream(11)] });
    await tick();
    feed.receive({ type: "command", command: { command: "queue", item: track(50) } });
    await tick();
    expect(worker.view().queue.length).toBe(1);
    off.receive({ type: "ended" });
    await tick();
    const need = feed.last<{ key: string; id: number; startTrackId: number }>("needItem")!;
    expect(need.id).toBe(50); expect(need.startTrackId).toBe(50);
    expect(worker.view().busy).toBe(true);
    feed.receive({ type: "item", key: need.key, current: current(50, "t50"), streams: [stream(50)], startTrackId: 50 });
    await tick();
    expect(off.last<{ stream: { trackId: number } }>("load")!.stream.trackId).toBe(50);
    expect(worker.view().queue.length).toBe(0);
    // Then the next card, not track 11: the album's other tracks wait for "Queue all".
    off.receive({ type: "ended" });
    await tick();
    expect(feed.last<{ key: string }>("needItem")!.key).toBe("t2");
    expect(off.sent.some((m) => (m as { type: string; stream?: { trackId: number } }).type === "load" && (m as { stream: { trackId: number } }).stream.trackId === 11)).toBe(false);
  });
  it("a queued track already in the run is not replayed when the run reaches it; a load sent before the document's port arrives is delivered when it does", async () => {
    // The offscreen port connects late: ensure resolves without accepting; the port arrives afterwards.
    let late: FakePort | null = null;
    const w = new PlayerWorker({ ownId: OWN, ensureOffscreen: async () => { if (late) return; late = offPort(); setTimeout(() => w.accept(late!), 700); }, closeOffscreen: close, now: () => 1_000_000 });
    await w.start();
    const f = feedPort(); w.accept(f);
    f.receive({ type: "play", fanId: 1, run: [runItem("t1", "t", 1, 1), runItem("t2", "t", 2, 2), runItem("t3", "t", 3, 3)], cursor: 0, current: current(1, "t1"), streams: [stream(1)] });
    await new Promise((r) => setTimeout(r, 900));
    expect(late).not.toBeNull();
    expect(late!.types()).toContain("load");
    // Queue the run's third item, play it through the queue, then let the run pass it.
    f.receive({ type: "command", command: { command: "queue", item: track(3) } }); await tick();
    late!.receive({ type: "ended" }); await tick();
    const need = f.last<{ key: string }>("needItem")!;
    expect(need.key).toBe("t3");
    f.receive({ type: "item", key: "t3", current: current(3, "t3"), streams: [stream(3)], startTrackId: 3 }); await tick();
    late!.receive({ type: "ended" }); await tick();
    expect(f.last<{ key: string }>("needItem")!.key).toBe("t2");
    f.receive({ type: "item", key: "t2", current: current(2, "t2"), streams: [stream(2)], startTrackId: 2 }); await tick();
    late!.receive({ type: "ended" }); await tick();
    expect(w.view().note).toBe("End of the feed"); // t3 was played through the queue and is skipped
  });
  it("an album card plays its featured track only, then the run moves on and ends (AC-2, AC-4, tweak 2026-09-08); Queue all is what plays the rest", async () => {
    const album = current(10, "a900", [track(10, 1), track(11, 2)]);
    feed.receive({ type: "play", fanId: 1, run: [runItem("a900", "a", 900, 10), runItem("t2", "t", 2, 2)], cursor: 0, current: album, streams: [stream(10), stream(11)] });
    await tick();
    off.receive({ type: "ended" }); await tick();
    const need = feed.last<{ key: string; itemType: string; id: number }>("needItem")!;
    expect(need).toMatchObject({ key: "t2", itemType: "t", id: 2 });
    feed.receive({ type: "item", key: "t2", current: current(2, "t2"), streams: [stream(2)], startTrackId: 2 });
    await tick();
    off.receive({ type: "ended" }); await tick();
    expect(worker.view().note).toBe("End of the feed");
    expect(worker.view().playing).toBe(false);
    expect(off.types().at(-1)).toBe("pause");
    // Queue all (the drawer's action) queues the other tracks; they play from memory, no feed round trip.
    feed.receive({ type: "command", command: { command: "queue", item: track(11, 2) } });
    feed.receive({ type: "command", command: { command: "next" } });
    await tick();
    expect(off.last<{ stream: { trackId: number } }>("load")!.stream.trackId).toBe(11);
    expect(feed.types().filter((t) => t === "needItem").length).toBe(1);
  });
  it("skips items that fail or are not streamable, and stops after too many (AC-2)", async () => {
    feed.receive({ type: "play", fanId: 1, run: [runItem("t1", "t", 1, 1), runItem("t2", "t", 2, 2), runItem("t3", "t", 3, 3)], cursor: 0, current: current(1, "t1"), streams: [stream(1)] });
    await tick();
    off.receive({ type: "ended" }); await tick();
    feed.receive({ type: "itemFailed", key: "t2", reason: "not-streamable" }); await tick();
    expect(worker.view().note).toContain("does not stream");
    expect(feed.last<{ key: string }>("needItem")!.key).toBe("t3");
  });
  it("previous restarts after three seconds, else goes back; pause on host audio; popup gets a view without urls (AC-3, AC-6, AC-9)", async () => {
    const popup = popupPort(); worker.accept(popup);
    feed.receive({ type: "play", fanId: 1, run: [runItem("t1", "t", 1, 1), runItem("t2", "t", 2, 2)], cursor: 1, current: current(2, "t2"), streams: [stream(2)] });
    await tick();
    off.receive({ type: "playing", playing: true });
    off.receive({ type: "tick", position: 10, buffered: 0, duration: 100 }); await tick();
    feed.receive({ type: "command", command: { command: "prev" } }); await tick();
    expect(off.last<{ position: number }>("seek")!.position).toBe(0);
    off.receive({ type: "tick", position: 1, buffered: 0, duration: 100 }); await tick();
    feed.receive({ type: "command", command: { command: "prev" } }); await tick();
    expect(feed.last<{ key: string }>("needItem")!.key).toBe("t1");
    const host = new FakePort("bandpass/host", { id: OWN, url: "https://someband.bandcamp.com/album/x" });
    worker.accept(host);
    host.receive({ type: "hostPlaying" }); await tick();
    expect(off.types()).toContain("pause");
    expect(feed.types().filter((t) => t === "needItem").length).toBe(1); // the watcher was never mistaken for a feed tab
    popup.receive({ type: "subscribe" }); await tick();
    const pv = popup.last<{ view: { title: string } }>("state")!;
    expect(pv.view.title).toBe("Track 2");
    expect(JSON.stringify(popup.sent)).not.toContain("bcbits");
  });
  it("live pass 2026-11-19: Next and Previous on a paused bar move to the track and stay paused; while playing they play it", async () => {
    feed.receive({ type: "play", fanId: 1, run: [runItem("t1", "t", 1, 1), runItem("t2", "t", 2, 2), runItem("t3", "t", 3, 3)], cursor: 0, current: current(1, "t1"), streams: [stream(1), stream(2)] });
    await tick();
    off.receive({ type: "playing", playing: true }); await tick();
    off.receive({ type: "playing", playing: false }); await tick();               // the person paused
    feed.receive({ type: "command", command: { command: "next" } }); await tick();
    expect(feed.last<{ key: string }>("needItem")!.key).toBe("t2");
    feed.receive({ type: "item", key: "t2", current: current(2, "t2"), streams: [stream(2)], startTrackId: 2 }); await tick();
    expect(off.last<{ autoplay: boolean; stream: { trackId: number } }>("load")).toMatchObject({ autoplay: false, stream: { trackId: 2 } });
    // Live check: no audio starts, so nothing else ends the wait; the bar must not sit on "Loading…".
    expect(feed.last<{ view: { busy: boolean; playing: boolean } }>("state")!.view).toMatchObject({ busy: false, playing: false });
    feed.receive({ type: "command", command: { command: "prev" } }); await tick();     // back through what played, from memory
    expect(off.last<{ autoplay: boolean; stream: { trackId: number } }>("load")).toMatchObject({ autoplay: false, stream: { trackId: 1 } });
    feed.receive({ type: "command", command: { command: "resume" } }); await tick();
    off.receive({ type: "playing", playing: true }); await tick();
    feed.receive({ type: "command", command: { command: "next" } }); await tick();
    expect(off.last<{ autoplay: boolean; stream: { trackId: number } }>("load")).toMatchObject({ autoplay: true, stream: { trackId: 2 } });
  });
  it("the toolbar badge shows a play mark while playing and clears on pause and on stop (tweak 2026-09-09: the audio lives in no tab)", async () => {
    feed.receive({ type: "play", fanId: 1, run: [runItem("t1", "t", 1, 1)], cursor: 0, current: current(1, "t1"), streams: [stream(1)] });
    await tick();
    off.receive({ type: "playing", playing: true });
    await tick();
    expect(await fakeBrowser.action.getBadgeText({})).toBe("\u25B6");
    expect(await fakeBrowser.action.getBadgeBackgroundColor({})).toEqual([186, 117, 23, 255]); // the brand ochre, BP.ochre
    feed.receive({ type: "command", command: { command: "pause" } });
    await tick();
    expect(off.last("pause")).toBeDefined();
    off.receive({ type: "playing", playing: false });
    await tick();
    expect(await fakeBrowser.action.getBadgeText({})).toBe("");
    off.receive({ type: "playing", playing: true });
    await tick();
    expect(await fakeBrowser.action.getBadgeText({})).toBe("\u25B6");
    await worker.stop();
    expect(await fakeBrowser.action.getBadgeText({})).toBe("");
  });
  it("tracks Bandcamp does not stream are never queued by the album's rest and are passed over by Next, so a run of them cannot stop the player (the person, 2026-10-07)", async () => {
    const album = current(10, "a900", [track(10, 1), { ...track(11, 2), streamable: false }, { ...track(12, 3), streamable: false }, track(13, 4)]);
    feed.receive({ type: "play", fanId: 1, run: [runItem("a900", "a", 900, 10)], cursor: 0, current: album, streams: [stream(10), stream(13)], expand: true, featured: true }); await tick();
    expect(worker.view().queue.map((q) => q.trackId)).toEqual([13]);
    // Queued by hand all the same: Next passes over it without asking for a stream.
    feed.receive({ type: "command", command: { command: "queue", item: { ...track(50), albumId: 1, streamable: false } } });
    feed.receive({ type: "command", command: { command: "queue", item: { ...track(51), albumId: 1 } } }); await tick();
    off.receive({ type: "ended" }); await tick();
    expect(off.last<{ stream: { trackId: number } }>("load")!.stream.trackId).toBe(13);
    off.receive({ type: "ended" }); await tick();
    expect(feed.last<{ startTrackId: number }>("needItem")!.startTrackId).toBe(51); // 50 skipped, never asked
    expect(worker.view().note).toBeNull();
  });
  it("stepping to another card drops the queued tracks of the album being left, so the run does not fall back to it; a track queued by hand from elsewhere stays (the person, 2026-10-10)", async () => {
    const album = current(10, "a900", [track(10, 1), track(11, 2), track(12, 3)]);
    feed.receive({ type: "play", fanId: 1, run: [runItem("a900", "a", 900, 10), runItem("t2", "t", 2, 2), runItem("t3", "t", 3, 3)], cursor: 0, current: album, streams: [stream(10), stream(11), stream(12)] }); await tick();
    feed.receive({ type: "command", command: { command: "queue", item: { ...track(50), albumId: 1 } } }); await tick();
    feed.receive({ type: "command", command: { command: "playTrack", trackId: 11 } }); await tick(); // the album view: the rest rides along
    expect(worker.view().queue.map((q) => q.trackId)).toEqual([12, 50]);
    feed.receive({ type: "command", command: { command: "runStep", delta: 1 } }); await tick();
    expect(worker.view().queue.map((q) => q.trackId)).toEqual([50]); // the album's rest went with the album
    feed.receive({ type: "item", key: "t2", current: { ...current(2, "t2"), albumId: 901 }, streams: [stream(2)], startTrackId: 2 }); await tick();
    feed.receive({ type: "command", command: { command: "playRun", key: "t3" } }); await tick();
    expect(worker.view().queue.map((q) => q.trackId)).toEqual([]); // a run press passes over the queue as before
  });
  it("restores a saved record paused, marks it restored, and asks the feed for a fresh stream on resume (AC-10)", async () => {
    await fakeBrowser.storage.local.set({ [PLAYER_KEY]: { version: 1, fanId: 1, run: { items: [runItem("t1", "t", 1, 1)], cursor: 0 }, queue: [], current: current(1, "t1"), position: 33, playing: true, restored: false, updatedAt: 1 } });
    const w2 = new PlayerWorker({ ownId: OWN, ensureOffscreen: ensure, closeOffscreen: close });
    const seeded: number[] = [];
    w2.attachRecommend({ onFeed: () => false, track: () => undefined, seedHeard: (f) => { seeded.push(f); } });
    target = () => w2;
    await w2.start();
    expect(seeded).toEqual([1]); // 011 AC-9: the fan the record names gets the heard record's seed at start
    const v = w2.view();
    expect(v.playing).toBe(false); expect(v.restored).toBe(true); expect(v.position).toBe(33);
    const rec = (await fakeBrowser.storage.local.get(PLAYER_KEY))[PLAYER_KEY] as { played?: string[] };
    expect(rec.played === undefined || Array.isArray(rec.played)).toBe(true);
    expect(v.needsFeed).toBe(false);
    const f2 = feedPort(); w2.accept(f2);
    f2.receive({ type: "command", command: { command: "resume" } }); await tick();
    const need = f2.last<{ key: string; startTrackId: number }>("needItem")!;
    expect(need.startTrackId).toBe(1);
    f2.receive({ type: "item", key: need.key, current: current(1, "t1"), streams: [stream(1)], startTrackId: 1 }); await tick();
    expect(off.last<{ startAt: number }>("load")!.startAt).toBe(33);
  });
  it("ten seconds of playback writes seen; stop unloads, closes the document and keeps the record (AC-15, AC-17)", async () => {
    feed.receive({ type: "play", fanId: 7, run: [runItem("t1", "t", 1, 1)], cursor: 0, current: current(1, "t1"), streams: [stream(1)] });
    await tick();
    off.receive({ type: "playedSeen" }); await tick();
    const seen = (await fakeBrowser.storage.local.get("seen:7"))["seen:7"] as { keys: Record<string, number> };
    expect(seen.keys.t1).toBeDefined();
    // 011: the play-only heard record gets the card, the track and the album the track belongs to.
    const heard = (await fakeBrowser.storage.local.get("heard:7"))["heard:7"] as { keys: Record<string, number> };
    expect(Object.keys(heard.keys).sort()).toEqual(["a900", "t1"]);
    await worker.stop();
  });
  it("012: a run's origin (the algorithm that listed it) rides every listen event of its items; a track queued from elsewhere carries none", async () => {
    const events: unknown[] = [];
    worker.attachRecommend({ onFeed: () => false, track: (ev) => { events.push(ev); } });
    feed.receive({ type: "play", fanId: 7, run: [runItem("t1", "t", 1, 1), runItem("t2", "t", 2, 2)], cursor: 0, current: current(1, "t1"), streams: [stream(1), stream(2)], origin: "albums@012.1" });
    await tick();
    off.receive({ type: "tick", position: 4, buffered: 0, duration: 100, played: 4 }); await tick();
    off.receive({ type: "playedSeen" }); await tick();
    // 2026-11-20: the tick names the track, its album, its length and the seconds sounded.
    expect(events).toContainEqual({ kind: "tick", key: "t1", position: 4, trackId: 1, albumId: 900, duration: 100, played: 4, origin: "albums@012.1" });
    expect(events).toContainEqual({ kind: "seen", key: "t1", trackId: 1, origin: "albums@012.1" });
    feed.receive({ type: "command", command: { command: "queue", item: track(50) } }); await tick();
    off.receive({ type: "ended" }); await tick();
    off.receive({ type: "tick", position: 2, buffered: 0, duration: 100 }); await tick();
    const last = events.at(-1) as { kind: string; key: string; origin?: string };
    expect(last.kind).toBe("tick");
    expect(last.origin).toBeUndefined();
    await worker.stop();
  });
  it("a track queued from a list carries that list's origin, not the run's (2026-12-01: queued plays reached the listen log with none)", async () => {
    const events: unknown[] = [];
    worker.attachRecommend({ onFeed: () => false, track: (ev) => { events.push(ev); } });
    feed.receive({ type: "play", fanId: 7, run: [runItem("t1", "t", 1, 1), runItem("t2", "t", 2, 2)], cursor: 0, current: current(1, "t1"), streams: [stream(1), stream(2)], origin: "local@1" });
    await tick();
    feed.receive({ type: "command", command: { command: "queue", item: { ...track(50), origin: "feed" } } }); await tick();
    off.receive({ type: "ended" }); await tick();
    // The page answers with the track's release, as it does for a stream not in memory: the answer must not drop the list.
    feed.receive({ type: "item", key: "t50", current: current(50, "t50"), streams: [stream(50)], startTrackId: 50 }); await tick();
    off.receive({ type: "tick", position: 2, buffered: 0, duration: 100 }); await tick();
    off.receive({ type: "playedSeen" }); await tick();
    expect(events.at(-2)).toMatchObject({ kind: "tick", key: "t50", origin: "feed" });
    expect(events.at(-1)).toMatchObject({ kind: "seen", key: "t50", origin: "feed" });
    await worker.stop();
  });
  it("a track heard inside an album marks its own story heard too, whatever played it (bug 2026-10-06: the drawer's track stayed in the feed under Unheard only)", async () => {
    // An album story plays its second track from the drawer; that track is also a story of its own in the feed.
    feed.receive({ type: "play", fanId: 7, run: [runItem("a900", "a", 900, 10), runItem("t11", "t", 11, 11)], cursor: 0, current: current(11, "a900", [track(10, 1), track(11, 2)]), streams: [stream(10), stream(11)] });
    await tick();
    off.receive({ type: "playedSeen" }); await tick();
    const seen = (await fakeBrowser.storage.local.get("seen:7"))["seen:7"] as { keys: Record<string, number> };
    expect(seen.keys.a900).toBeDefined(); expect(seen.keys.t11).toBeDefined();
    await worker.stop();
    expect(off.types().at(-1)).toBe("unload");
    expect(close).toHaveBeenCalled();
    const rec = (await fakeBrowser.storage.local.get(PLAYER_KEY))[PLAYER_KEY] as { playing: boolean; current: unknown };
    expect(rec.playing).toBe(false); expect(rec.current).not.toBeNull();
  });
  it("the view carries the last five played and what comes next; skip drops an upcoming card, play jumps to one, clear empties the queue and the rest of the run (tweak 2026-09-08)", async () => {
    const run = [runItem("t1", "t", 1, 1), runItem("t2", "t", 2, 2), runItem("t3", "t", 3, 3), runItem("t4", "t", 4, 4), runItem("t5", "t", 5, 5), runItem("t6", "t", 6, 6), runItem("t7", "t", 7, 7), runItem("t8", "t", 8, 8)];
    feed.receive({ type: "play", fanId: 1, run, cursor: 0, current: current(1, "t1"), streams: [stream(1)] });
    await tick();
    let v = worker.view();
    expect(v.history).toEqual([]);
    expect(v.upcoming.map((u) => u.key)).toEqual(["t2", "t3", "t4", "t5", "t6", "t7", "t8"]);
    // Play through six cards: history keeps the last five, in order, oldest first.
    for (let i = 2; i <= 7; i++) {
      off.receive({ type: "ended" }); await tick();
      feed.receive({ type: "item", key: `t${i}`, current: current(i, `t${i}`), streams: [stream(i)], startTrackId: i }); await tick();
    }
    v = worker.view();
    expect(v.current!.trackId).toBe(7);
    expect(v.history.map((h) => h.trackId)).toEqual([2, 3, 4, 5, 6]);
    expect(v.upcoming.map((u) => u.key)).toEqual(["t8"]);
    // A queued track sits before the run's next card, and a queued track shows up in history too once played.
    feed.receive({ type: "command", command: { command: "queue", item: track(50) } }); await tick();
    v = worker.view();
    expect(v.queue.map((q) => q.trackId)).toEqual([50]);
    expect(v.upcoming.map((u) => u.key)).toEqual(["t8"]);
    // Skip the run's next card: it is gone from what comes next and never asked for.
    feed.receive({ type: "command", command: { command: "skipRun", key: "t8" } }); await tick();
    expect(worker.view().upcoming).toEqual([]);
    // Jump to a run card by key: the cursor moves there and the feed is asked for it.
    feed.receive({ type: "play", fanId: 1, run, cursor: 0, current: current(1, "t1"), streams: [stream(1)] }); await tick();
    feed.receive({ type: "command", command: { command: "playRun", key: "t4" } }); await tick();
    expect(feed.last<{ key: string }>("needItem")!.key).toBe("t4");
    feed.receive({ type: "item", key: "t4", current: current(4, "t4"), streams: [stream(4)], startTrackId: 4 }); await tick();
    expect(worker.view().run!.cursor).toBe(3);
    expect(worker.view().upcoming.map((u) => u.key)).toEqual(["t5", "t6", "t7", "t8"]);
    // Step the run by one (the shortcuts, 2026-09-09): the cursor moves and the feed is asked; past the ends nothing happens.
    feed.receive({ type: "command", command: { command: "runStep", delta: 1 } }); await tick();
    expect(feed.last<{ key: string }>("needItem")!.key).toBe("t5");
    feed.receive({ type: "item", key: "t5", current: current(5, "t5"), streams: [stream(5)], startTrackId: 5 }); await tick();
    expect(worker.view().run!.cursor).toBe(4);
    feed.receive({ type: "command", command: { command: "runStep", delta: -1 } }); await tick();
    expect(feed.last<{ key: string }>("needItem")!.key).toBe("t4");
    feed.receive({ type: "item", key: "t4", current: current(4, "t4"), streams: [stream(4)], startTrackId: 4 }); await tick();
    expect(worker.view().run!.cursor).toBe(3);
    const asked = feed.all("needItem").length;
    feed.receive({ type: "command", command: { command: "runStep", delta: -1 } }); await tick();
    feed.receive({ type: "command", command: { command: "runStep", delta: -1 } }); await tick();
    feed.receive({ type: "command", command: { command: "runStep", delta: -1 } }); await tick();
    feed.receive({ type: "command", command: { command: "runStep", delta: -1 } }); await tick();
    expect(worker.view().run!.cursor).toBe(0);
    expect(feed.all("needItem").length).toBe(asked + 3);
    feed.receive({ type: "item", key: "t1", current: current(1, "t1"), streams: [stream(1)], startTrackId: 1 }); await tick();
    feed.receive({ type: "command", command: { command: "playRun", key: "t4" } }); await tick();
    feed.receive({ type: "item", key: "t4", current: current(4, "t4"), streams: [stream(4)], startTrackId: 4 }); await tick();
    // Clear: the explicit queue and the rest of the run go; the current keeps playing and the end follows it.
    feed.receive({ type: "command", command: { command: "queue", item: track(51) } }); await tick();
    feed.receive({ type: "command", command: { command: "clear" } }); await tick();
    v = worker.view();
    expect(v.queue).toEqual([]); expect(v.upcoming).toEqual([]);
    expect(v.current!.trackId).toBe(4);
    off.receive({ type: "ended" }); await tick();
    expect(worker.view().note).toBe("End of the feed");
    // The record persists history and the shortened run.
    const saved = (await fakeBrowser.storage.local.get(PLAYER_KEY))[PLAYER_KEY] as { history: unknown[]; run: { items: unknown[] } };
    expect(saved.history.length).toBeGreaterThan(0);
    expect(saved.run.items.length).toBe(4);
    expect(JSON.stringify(saved)).not.toContain("http");
  });
  it("a run marked to expand releases plays the queue first, then the release's next track, then the next card, then the end; an unmarked run stays one track per card (005 AC-6, AC-7)", async () => {
    const album = current(10, "a900", [track(10, 1), track(11, 2)]);
    feed.receive({ type: "play", fanId: 1, run: [runItem("a900", "a", 900, 10), runItem("t2", "t", 2, 2)], cursor: 0, current: album, streams: [stream(10), stream(11)], expand: true });
    await tick();
    expect(worker.view().run).toMatchObject({ length: 2, cursor: 0, expand: true });
    feed.receive({ type: "command", command: { command: "queue", item: { ...track(50), albumId: 1 } } }); await tick();
    // The album's rest is queued at play (2026-09-09), so the person's queued item follows it.
    expect(worker.view().queue.map((q) => q.trackId)).toEqual([11, 50]);
    off.receive({ type: "ended" }); await tick();
    expect(off.last<{ stream: { trackId: number } }>("load")!.stream.trackId).toBe(11); // from memory, no release call
    expect(feed.types().filter((t) => t === "needItem").length).toBe(0);
    off.receive({ type: "ended" }); await tick();
    const need = feed.last<{ key: string }>("needItem")!;
    expect(need.key).toBe("t50");
    feed.receive({ type: "item", key: "t50", current: { ...current(50, "t50"), albumId: 1 }, streams: [stream(50)], startTrackId: 50 }); await tick();
    off.receive({ type: "ended" }); await tick();
    expect(feed.last<{ key: string }>("needItem")!.key).toBe("t2");
    feed.receive({ type: "item", key: "t2", current: current(2, "t2"), streams: [stream(2)], startTrackId: 2 }); await tick();
    off.receive({ type: "ended" }); await tick();
    expect(worker.view().note).toBe("End of the loaded list"); // AC-7: an expanded run is a grid, not the feed
    const saved = (await fakeBrowser.storage.local.get(PLAYER_KEY))[PLAYER_KEY] as { run: { expand?: boolean } };
    expect(saved.run.expand).toBe(true);
  });
  it("writes a browser-session id on startup and keeps it across worker restarts within the session (005 AC-10)", async () => {
    const first = (await fakeBrowser.storage.local.get("session")).session as { id: string; startedAt: number } | undefined;
    expect(first?.id).toMatch(/^[a-z0-9-]{8,}$/i);
    const again = new PlayerWorker({ ownId: OWN, ensureOffscreen: ensure, closeOffscreen: close, now: () => 2_000_000 });
    await again.start();
    const second = (await fakeBrowser.storage.local.get("session")).session as { id: string };
    expect(second.id).toBe(first!.id);
    await again.onStartup();
    const third = (await fakeBrowser.storage.local.get("session")).session as { id: string };
    expect(third.id).not.toBe(first!.id);
  });

describe("a track pressed in the album view queues the rest of the album (2026-09-09)", () => {
  const album = () => current(10, "a900", [track(10, 1), track(11, 2), track(12, 3)]);
  const startFeedRun = async () => {
    feed.receive({ type: "play", fanId: 1, run: [runItem("a900", "a", 900, 10), runItem("t2", "t", 2, 2)], cursor: 0, current: album(), streams: [stream(10), stream(11), stream(12)] });
    await tick();
  };
  it("playTrack puts the album's following tracks at the front of the queue; Next plays them from memory as the album, then the run moves on", async () => {
    await startFeedRun();
    feed.receive({ type: "command", command: { command: "playTrack", trackId: 11 } }); await tick();
    expect(worker.view().queue.map((q) => q.trackId)).toEqual([12]);
    expect(off.last<{ stream: { trackId: number } }>("load")!.stream.trackId).toBe(11);
    off.receive({ type: "ended" }); await tick();
    expect(off.last<{ stream: { trackId: number } }>("load")!.stream.trackId).toBe(12);
    expect(worker.view().current?.storyKey).toBe("a900"); // still the album, not a detour
    expect(worker.view().queue).toEqual([]);
    expect(feed.types().filter((t) => t === "needItem").length).toBe(0);
    off.receive({ type: "ended" }); await tick();
    expect(feed.last<{ key: string }>("needItem")!.key).toBe("t2"); // the run continues
  });
  it("pressing a later track that is already queued jumps the queue to it instead of queueing the rest again; pressing an earlier one re-queues from there without duplicates and keeps foreign items after", async () => {
    await startFeedRun();
    feed.receive({ type: "command", command: { command: "queue", item: { ...track(50), albumId: 1 } } }); await tick();
    feed.receive({ type: "command", command: { command: "playTrack", trackId: 10 } }); await tick();
    expect(worker.view().queue.map((q) => q.trackId)).toEqual([11, 12, 50]);
    feed.receive({ type: "command", command: { command: "playTrack", trackId: 12 } }); await tick();
    expect(worker.view().current?.trackId).toBe(12);
    expect(worker.view().queue.map((q) => q.trackId)).toEqual([50]); // jumped past 11 and 12
    feed.receive({ type: "command", command: { command: "playTrack", trackId: 11 } }); await tick();
    expect(worker.view().queue.map((q) => q.trackId)).toEqual([12, 50]);
  });
  it("a queued track of the playing album whose stream is not in memory is asked for inside that album, so its card stays lit (bug 2026-10-14)", async () => {
    feed.receive({ type: "play", fanId: 1, run: [runItem("t11", "t", 11, 11), runItem("t21", "t", 21, 21)], cursor: 0, current: { ...current(11, "t11"), releaseType: "t" }, streams: [stream(11)] });
    await tick();
    // The album lands without the rest's streams, and its next track is queued by hand.
    feed.receive({ type: "album", current: current(11, "t11", [track(10, 1), track(11, 2), track(12, 3)]) });
    feed.receive({ type: "command", command: { command: "queue", item: track(12, 3) } });
    await tick();
    expect(worker.view().queue.map((q) => q.trackId)).toEqual([12]);
    off.receive({ type: "ended" });
    await tick();
    expect(worker.view().current?.storyKey).toBe("t11");
    expect(worker.view().current?.trackId).toBe(12);
    expect(feed.last("needItem")).toMatchObject({ key: "t11", itemType: "a", id: 900, startTrackId: 12 });
  });
  it("playIn swaps a single track's current for its album under the same story key, queues the rest of the album after the pressed track and plays it from memory; a stale story key is ignored (tweak 2026-09-09)", async () => {
    feed.receive({ type: "play", fanId: 1, run: [runItem("t11", "t", 11, 11), runItem("t2", "t", 2, 2)], cursor: 0, current: { ...current(11, "t11"), album: "", releaseType: "t" }, streams: [stream(11)] }); await tick();
    const albumCurrent: Current = { ...current(12, "t11", [track(10, 1), track(11, 2), track(12, 3)]), releaseType: "a" };
    const streams = [stream(10), stream(11), stream(12)];
    feed.receive({ type: "playIn", current: { ...albumCurrent, storyKey: "t99" }, streams, startTrackId: 12 }); await tick();
    expect(worker.view().current?.trackId).toBe(11); // not what is playing: ignored
    feed.receive({ type: "playIn", current: albumCurrent, streams, startTrackId: 12 }); await tick();
    const v = worker.view();
    expect(v.current?.storyKey).toBe("t11");
    expect(v.current?.trackId).toBe(12);
    expect(v.current?.album).toBe("Album");
    expect(v.current?.tracks.length).toBe(3);
    expect(off.last<{ stream: { trackId: number } }>("load")!.stream.trackId).toBe(12);
    expect(v.queue).toEqual([]); // the last track: nothing after it
    expect(v.run).toEqual({ length: 2, cursor: 0 });
    feed.receive({ type: "playIn", current: { ...albumCurrent, trackId: 10, title: "Track 10", num: 1 }, streams, startTrackId: 10 }); await tick();
    expect(worker.view().queue.map((q) => q.trackId)).toEqual([11, 12]);
    expect(worker.view().history.map((q) => q.trackId)).toEqual([11, 12]);
    off.receive({ type: "ended" }); await tick();
    expect(off.last<{ stream: { trackId: number } }>("load")!.stream.trackId).toBe(11); // in the album, from memory
    expect(worker.view().current?.storyKey).toBe("t11");
    expect(feed.types().filter((t) => t === "needItem").length).toBe(0);
  });
  it("a new run from a card starts with an empty queue: the album's rest and the person's own queued items alike (the rule since 2026-09-10; before, only the album's rest went)", async () => {
    await startFeedRun();
    feed.receive({ type: "command", command: { command: "queue", item: { ...track(50), albumId: 1 } } }); await tick();
    feed.receive({ type: "command", command: { command: "playTrack", trackId: 10 } }); await tick();
    expect(worker.view().queue.map((q) => q.trackId)).toEqual([11, 12, 50]);
    feed.receive({ type: "play", fanId: 1, run: [runItem("t2", "t", 2, 2)], cursor: 0, current: { ...current(2, "t2"), albumId: 77 }, streams: [stream(2)] }); await tick();
    expect(worker.view().queue).toEqual([]);
  });
  it("in an expanded run the queued album tracks are not replayed by the release stepping afterwards", async () => {
    feed.receive({ type: "play", fanId: 1, run: [runItem("a900", "a", 900, 10), runItem("t2", "t", 2, 2)], cursor: 0, current: album(), streams: [stream(10), stream(11), stream(12)], expand: true }); await tick();
    feed.receive({ type: "command", command: { command: "playTrack", trackId: 11 } }); await tick();
    expect(worker.view().queue.map((q) => q.trackId)).toEqual([12]);
    off.receive({ type: "ended" }); await tick();
    expect(off.last<{ stream: { trackId: number } }>("load")!.stream.trackId).toBe(12);
    off.receive({ type: "ended" }); await tick();
    expect(feed.last<{ key: string }>("needItem")!.key).toBe("t2");
    expect(off.all<{ stream: { trackId: number } }>("load").filter((m) => m.stream.trackId === 12).length).toBe(1);
  });
});

describe("on the grids every release that becomes current carries its remaining tracks in the queue (2026-09-09)", () => {
  it("an expanded run's first release queues its rest at once, the next card is asked from its first track and queues its rest when it lands", async () => {
    feed.receive({ type: "play", fanId: 1, run: [runItem("a900", "a", 900, 10), runItem("a901", "a", 901, 21)], cursor: 0, current: current(10, "a900", [track(10, 1), track(11, 2), track(12, 3)]), streams: [stream(10), stream(11), stream(12)], expand: true }); await tick();
    expect(worker.view().queue.map((q) => q.trackId)).toEqual([11, 12]);
    off.receive({ type: "ended" }); await tick();
    off.receive({ type: "ended" }); await tick();
    expect(worker.view().queue).toEqual([]);
    off.receive({ type: "ended" }); await tick();
    const need = feed.last<{ key: string; startTrackId: number }>("needItem")!;
    expect(need.key).toBe("a901");
    expect(need.startTrackId).toBe(0); // the grid plays a release from its first track, not the featured one
    const t = (id: number, num: number) => ({ ...track(id, num), albumId: 901 });
    feed.receive({ type: "item", key: "a901", current: { ...current(20, "a901", [t(20, 1), t(21, 2), t(22, 3)]), albumId: 901 }, streams: [stream(20), stream(21), stream(22)], startTrackId: 20 }); await tick();
    expect(worker.view().queue.map((q) => q.trackId)).toEqual([21, 22]);
  });
  it("a plain feed run queues nothing on its own", async () => {
    feed.receive({ type: "play", fanId: 1, run: [runItem("a900", "a", 900, 10)], cursor: 0, current: current(10, "a900", [track(10, 1), track(11, 2)]), streams: [stream(10), stream(11)] }); await tick();
    expect(worker.view().queue).toEqual([]);
  });
});

describe("the feed walks albums too (the person, 2026-11-10): every card starts on its featured track, its album's rest plays next", () => {
  it("a featured run queues the rest after the featured track, then asks the next card from its own featured track and in its album; down skips the rest; the end is the feed's", async () => {
    feed.receive({ type: "play", fanId: 1, run: [runItem("a900", "a", 900, 11), runItem("t2", "t", 2, 2), runItem("a901", "a", 901, 21)], cursor: 0, current: current(11, "a900", [track(10, 1), track(11, 2), track(12, 3)]), streams: [stream(10), stream(11), stream(12)], expand: true, featured: true }); await tick();
    expect(worker.view().queue.map((q) => q.trackId)).toEqual([12]);
    off.receive({ type: "ended" }); await tick();
    expect(worker.view().current?.trackId).toBe(12);
    off.receive({ type: "ended" }); await tick();
    expect(feed.last<{ key: string; startTrackId: number; inAlbum?: boolean }>("needItem")).toMatchObject({ key: "t2", startTrackId: 2, inAlbum: true });
    const t = (id: number, num: number) => ({ ...track(id, num), albumId: 950 });
    feed.receive({ type: "item", key: "t2", current: { ...current(2, "t2", [t(1, 1), t(2, 2), t(3, 3)]), albumId: 950 }, streams: [stream(1), stream(2), stream(3)], startTrackId: 2 }); await tick();
    expect(worker.view().queue.map((q) => q.trackId)).toEqual([3]);
    feed.receive({ type: "command", command: { command: "runStep", delta: 1 } }); await tick();
    expect(worker.view().queue).toEqual([]);
    expect(feed.last<{ key: string; startTrackId: number }>("needItem")).toMatchObject({ key: "a901", startTrackId: 21 });
    feed.receive({ type: "itemFailed", key: "a901", reason: "failed" }); await tick();
    expect(worker.view().note).toBe("End of the feed");
  });
});

describe("the queue is a list with a cursor (2026-09-09): previous walks back through what played, a jump skips into the past", () => {
  const t = (id: number, num: number, albumId = 900): QueueItem => ({ ...track(id, num), albumId });
  it("previous from the first track of the next album returns to the last track of the one before, and the first track waits at the front of the queue; the queue is otherwise untouched", async () => {
    feed.receive({ type: "play", fanId: 1, run: [runItem("a900", "a", 900, 10), runItem("a901", "a", 901, 20)], cursor: 0, current: current(10, "a900", [t(10, 1), t(11, 2)]), streams: [stream(10), stream(11)], expand: true }); await tick();
    off.receive({ type: "ended" }); await tick(); // 11 from the queue
    expect(worker.view().current?.trackId).toBe(11);
    off.receive({ type: "ended" }); await tick(); // the next card
    feed.receive({ type: "item", key: "a901", current: { ...current(20, "a901", [t(20, 1, 901), t(21, 2, 901)]), albumId: 901 }, streams: [stream(20), stream(21)], startTrackId: 20 }); await tick();
    expect(worker.view().current?.trackId).toBe(20);
    expect(worker.view().queue.map((q) => q.trackId)).toEqual([21]);
    feed.receive({ type: "command", command: { command: "prev" } }); await tick();
    expect(worker.view().current?.trackId).toBe(11); // back to the last track of the first album, from memory
    expect(worker.view().current?.storyKey).toBe("a900"); // in its album, so the card and its row light up
    expect(worker.view().current?.tracks.length).toBe(2);
    expect(off.last<{ stream: { trackId: number } }>("load")!.stream.trackId).toBe(11);
    expect(worker.view().queue.map((q) => q.trackId)).toEqual([20, 21]); // the first track of the next album waits at the front
    expect(worker.view().history.map((h) => h.trackId)).toEqual([10]);
    off.receive({ type: "ended" }); await tick();
    expect(worker.view().current?.trackId).toBe(20);
    expect(worker.view().current?.storyKey).toBe("a901"); // forward again into the second album's context
    off.receive({ type: "ended" }); await tick();
    expect(worker.view().current?.trackId).toBe(21);
    expect(worker.view().history.map((h) => h.trackId)).toEqual([10, 11, 20]);
  });
  it("a press on an upcoming run card passes over what was queued above it: the queue joins the past and Next follows the run (the person, 2026-10-07)", async () => {
    const run = [1, 2, 3, 4].map((n) => runItem(`t${n}`, "t", n, n));
    feed.receive({ type: "play", fanId: 1, run, cursor: 0, current: current(1, "t1"), streams: [stream(1)] }); await tick();
    feed.receive({ type: "command", command: { command: "queue", item: { ...track(50), albumId: 1 } } });
    feed.receive({ type: "command", command: { command: "queue", item: { ...track(51), albumId: 1 } } }); await tick();
    expect(worker.view().queue.map((q) => q.trackId)).toEqual([50, 51]);
    feed.receive({ type: "command", command: { command: "playRun", key: "t3" } }); await tick();
    feed.receive({ type: "item", key: "t3", current: current(3, "t3"), streams: [stream(3)], startTrackId: 3 }); await tick();
    expect(worker.view().queue).toEqual([]); // the two queued tracks were above the pressed card: skipped
    expect(worker.view().history.map((h) => h.trackId)).toEqual([1, 50, 51]);
    off.receive({ type: "ended" }); await tick();
    expect(feed.last<{ key: string }>("needItem")!.key).toBe("t4"); // the run, not the skipped queue
  });
  it("a jump to the fifth queued track advances the queue past the four before it: they join the past, the rest of the queue stays; previous then returns to the skipped one", async () => {
    feed.receive({ type: "play", fanId: 1, run: [runItem("a900", "a", 900, 1)], cursor: 0, current: current(1, "a900", [1, 2, 3, 4, 5, 6].map((n) => t(n, n))), streams: [1, 2, 3, 4, 5, 6].map(stream), expand: true }); await tick();
    expect(worker.view().queue.map((q) => q.trackId)).toEqual([2, 3, 4, 5, 6]);
    feed.receive({ type: "command", command: { command: "playQueued", index: 3 } }); await tick();
    expect(worker.view().current?.trackId).toBe(5);
    expect(worker.view().queue.map((q) => q.trackId)).toEqual([6]);
    expect(worker.view().history.map((h) => h.trackId)).toEqual([1, 2, 3, 4]);
    feed.receive({ type: "command", command: { command: "prev" } }); await tick();
    expect(worker.view().current?.trackId).toBe(4);
    expect(worker.view().queue.map((q) => q.trackId)).toEqual([5, 6]);
    expect(worker.view().history.map((h) => h.trackId)).toEqual([1, 2, 3]);
  });
});
});

describe("volume is global and survives (2026-09-09)", () => {
  it("a volume command reaches the offscreen document, every feed tab's view, and storage; a new worker restores it and sends it when the offscreen document is ready", async () => {
    fakeBrowser.reset();
    const off = offPort(); let accepted = false;
    const ensure = vi.fn(async () => { if (!accepted) { accepted = true; worker.accept(off); } });
    const worker = new PlayerWorker({ ownId: OWN, ensureOffscreen: ensure, closeOffscreen: async () => undefined });
    await worker.start();
    const a = feedPort(); const b = feedPort();
    worker.accept(a); worker.accept(b);
    expect(worker.view().volume).toBe(1);
    a.receive({ type: "play", fanId: 1, run: [runItem("t1", "t", 1, 1)], cursor: 0, current: current(1, "t1"), streams: [stream(1)] }); await tick();
    a.receive({ type: "command", command: { command: "volume", level: 0.3 } }); await tick();
    expect(off.last<{ level: number }>("volume")!.level).toBe(0.3);
    expect(b.last<{ view: { volume: number } }>("state")!.view.volume).toBe(0.3);
    expect(worker.view().volume).toBe(0.3);
    expect((await fakeBrowser.storage.local.get("volume")).volume).toBe(0.3);
    // Out of range is clamped, never refused.
    a.receive({ type: "command", command: { command: "volume", level: 1.7 } }); await tick();
    expect(worker.view().volume).toBe(1);
    a.receive({ type: "command", command: { command: "volume", level: 0.3 } }); await tick();
    // A new worker (a restart) reads it back and tells a fresh offscreen document as soon as it is ready.
    const off2 = offPort(); let accepted2 = false;
    const w2 = new PlayerWorker({ ownId: OWN, ensureOffscreen: async () => { if (!accepted2) { accepted2 = true; w2.accept(off2); } }, closeOffscreen: async () => undefined });
    await w2.start();
    expect(w2.view().volume).toBe(0.3);
    const c = feedPort(); w2.accept(c);
    // A play creates the offscreen document; the real one answers "ready" first thing.
    c.receive({ type: "play", fanId: 1, run: [runItem("t1", "t", 1, 1)], cursor: 0, current: current(1, "t1"), streams: [stream(1)] }); await tick();
    off2.receive({ type: "ready" }); await tick();
    expect(off2.all<{ level: number }>("volume").at(-1)!.level).toBe(0.3);
  });
});

describe("a card press starts the run afresh (fix 2026-09-10)", () => {
  it("drops every queued track, whatever release it came from, so next follows the page's order", async () => {
    fakeBrowser.reset();
    const off = offPort(); let accepted = false;
    const worker = new PlayerWorker({ ownId: OWN, ensureOffscreen: async () => { if (!accepted) { accepted = true; worker.accept(off); } }, closeOffscreen: async () => undefined });
    await worker.start();
    const feed = feedPort(); worker.accept(feed);
    feed.receive({ type: "play", fanId: 1, run: [runItem("a900", "a", 900, 10)], cursor: 0, current: current(10, "a900", [track(10, 1), track(11, 2)]), streams: [stream(10), stream(11)], expand: true }); await tick();
    feed.receive({ type: "command", command: { command: "queue", item: { ...track(70), albumId: 777 } } }); await tick();
    expect(worker.view().queue.map((q) => q.trackId)).toEqual([11, 70]);
    feed.receive({ type: "play", fanId: 1, run: [runItem("t1", "t", 1, 1), runItem("t2", "t", 2, 2)], cursor: 0, current: current(1, "t1"), streams: [stream(1)] }); await tick();
    expect(worker.view().queue).toEqual([]);
    expect(worker.view().upcoming.map((u) => u.key)).toEqual(["t2"]);
    off.receive({ type: "ended" }); await tick();
    expect(feed.last<{ key: string }>("needItem")!.key).toBe("t2");
  });
});
