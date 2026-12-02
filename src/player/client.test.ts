import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { findStoryList, stories } from "../host/feed";
import type { ReleaseStreams } from "../host/streams";
import type { Current } from "../messages";
import { readState } from "../scheduler/store";
import { PlayerClient, type ClientPort } from "./client";

const fixture = readFileSync(path.resolve(process.cwd(), "src/host/__fixtures__/feed.html"), "utf8");
class FakePort implements ClientPort {
  sent: unknown[] = [];
  cbs: Array<(m: unknown) => void> = [];
  dcs: Array<() => void> = [];
  postMessage(m: unknown) { this.sent.push(m); }
  onMessage = { addListener: (cb: (m: unknown) => void) => { this.cbs.push(cb); } };
  onDisconnect = { addListener: (cb: () => void) => { this.dcs.push(cb); } };
  receive(m: unknown) { for (const cb of this.cbs) cb(m); }
  types() { return this.sent.map((m) => (m as { type: string }).type); }
  last<T>(t: string) { return this.sent.filter((m) => (m as { type: string }).type === t).at(-1) as T; }
}
const release = (id: number, type: "a" | "t" = "t"): ReleaseStreams => ({ type, id, albumId: type === "a" ? id : 900, bandId: 5, title: "R", artist: "Band", artId: 3, label: "", releaseDate: 0, featuredTrackId: id, streamingLimit: 0, releaseUrl: null, tracks: [{ id, num: 1, title: "T", duration: 100, streamable: true, url: `https://t4.bcbits.com/s/${id}` }] });
const tick = async (n = 30) => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0)); };

describe("PlayerClient (004 AC-1, AC-4, AC-16)", () => {
  let port: FakePort; let client: PlayerClient; let views: unknown[]; let fetcher: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    fakeBrowser.reset();
    document.body.innerHTML = fixture;
    port = new FakePort(); views = [];
    fetcher = vi.fn(async (type: "a" | "t", id: number) => ({ ok: true, value: release(id, type) }));
    client = new PlayerClient({ fanId: 1, holder: "h", connect: () => port, cards: () => stories(findStoryList(document)!), fetchStreams: fetcher as never, onView: (v) => views.push(v), onPosition: () => undefined });
    client.start();
  });
  afterEach(() => { client.stop(); document.body.innerHTML = ""; });

  it("play from a sidebar tile builds the run from the tiles handed over, not the story list (AC-20)", async () => {
    const { newReleases, isShown } = await import("../host/feed");
    const tiles = newReleases(document);
    document.querySelectorAll<HTMLElement>("li.new-release").forEach((li, i) => { if (i >= 4) li.style.display = "none"; });
    const shown = tiles.filter((t) => isShown(t.li));
    expect(shown.length).toBe(4);
    await client.play(shown[1]!, shown);
    const play = port.last<{ run: Array<{ key: string }>; cursor: number; current: { storyKey: string; title: string } }>("play");
    expect(play.cursor).toBe(1);
    expect(play.run.map((r) => r.key)).toEqual(shown.map((t) => t.key));
    expect(play.current.storyKey).toBe(shown[1]!.key);
  });
  it("play can mark the run to expand releases and start at a chosen track (005 AC-6)", async () => {
    const cards = stories(findStoryList(document)!);
    const withTwo = cards[0]!;
    fetcher.mockImplementationOnce(async () => ({ ok: true, value: { ...release(withTwo.tralbumId, "a"), tracks: [{ id: 1, num: 1, title: "A", duration: 10, streamable: true, url: "https://t4.bcbits.com/s/1" }, { id: withTwo.featuredTrackId, num: 2, title: "B", duration: 10, streamable: true, url: `https://t4.bcbits.com/s/${withTwo.featuredTrackId}` }] } }));
    await client.play(withTwo, cards, { expand: true, startTrackId: 1 });
    const play = port.last<{ expand?: boolean; current: { trackId: number } }>("play");
    expect(play.expand).toBe(true);
    expect(play.current.trackId).toBe(1);
  });
  it("a featured play marks the run and plays a track card inside its album, from that track, under the card's key (2026-11-10)", async () => {
    const cards = stories(findStoryList(document)!);
    const track = cards.find((c) => c.type === "t")!;
    fetcher.mockImplementation(async (type: "a" | "t", id: number) => ({ ok: true, value: type === "t" ? release(id) : { ...release(900, "a"), tracks: [{ id: 1, num: 1, title: "A", duration: 10, streamable: true, url: "https://t4.bcbits.com/s/1" }, { id: track.tralbumId, num: 2, title: "B", duration: 10, streamable: true, url: `https://t4.bcbits.com/s/${track.tralbumId}` }] } }));
    await client.play(track, cards, { expand: true, featured: true });
    const play = port.last<{ expand?: boolean; featured?: boolean; current: Current }>("play");
    expect(play).toMatchObject({ expand: true, featured: true });
    expect(play.current).toMatchObject({ storyKey: track.key, trackId: track.tralbumId, albumId: 900 });
    expect(play.current.tracks.map((t) => t.trackId)).toEqual([1, track.tralbumId]);
    expect(fetcher.mock.calls.map((c) => c[0])).toEqual(["t", "a"]);
  });
  it("needItem with inAlbum answers a track card with its album; a single with no album stays itself", async () => {
    fetcher.mockImplementation(async (type: "a" | "t", id: number) => ({ ok: true, value: type === "t" ? (id === 8 ? { ...release(8), albumId: 0 } : release(id)) : { ...release(900, "a"), tracks: [{ id: 1, num: 1, title: "A", duration: 10, streamable: true, url: "https://t4.bcbits.com/s/1" }, { id: 7, num: 2, title: "B", duration: 10, streamable: true, url: "https://t4.bcbits.com/s/7" }] } }));
    port.receive({ type: "needItem", key: "t7", itemType: "t", id: 7, bandId: 5, startTrackId: 7, inAlbum: true }); await tick();
    const item = port.last<{ key: string; current: Current; startTrackId: number }>("item");
    expect(item).toMatchObject({ key: "t7", startTrackId: 7, current: { storyKey: "t7", albumId: 900 } });
    expect(item.current.tracks.length).toBe(2);
    vi.useFakeTimers();
    port.receive({ type: "needItem", key: "t8", itemType: "t", id: 8, bandId: 5, startTrackId: 8, inAlbum: true });
    await vi.advanceTimersByTimeAsync(3_000);
    vi.useRealTimers();
    expect(port.last<{ key: string; current: Current }>("item").current.tracks.map((t) => t.trackId)).toEqual([8]);
  });
  it("012: play carries the origin it was given (the algorithm that listed the run), and none when given none", async () => {
    const cards = stories(findStoryList(document)!);
    await client.play(cards[0]!, cards, { origin: "albums@012.1" });
    expect(port.last<{ origin?: string }>("play").origin).toBe("albums@012.1");
    await client.play(cards[1]!, cards);
    expect(port.last<{ origin?: string }>("play").origin).toBeUndefined();
  });
  it("queue carries the list the card was queued from, and none when given none (2026-12-01)", async () => {
    const cards = stories(findStoryList(document)!);
    await client.queue(cards[1]!, "feed");
    expect(port.last<{ command: { item: { origin?: string } } }>("command").command.item.origin).toBe("feed");
    await client.queue(cards[1]!);
    expect(port.last<{ command: { item: { origin?: string } } }>("command").command.item.origin).toBeUndefined();
  });
  it("says hello, then play builds the run and sends the item with its streams after one release call under the lease", async () => {
    expect(port.types()).toEqual(["hello"]);
    const cards = stories(findStoryList(document)!);
    await client.play(cards[2]!);
    const play = port.last<{ run: unknown[]; cursor: number; current: { storyKey: string }; streams: unknown[] }>("play");
    expect(play.cursor).toBe(2);
    expect(play.run.length).toBe(10);
    expect(play.current.storyKey).toBe(cards[2]!.key);
    expect(play.streams.length).toBe(1);
    expect(fetcher).toHaveBeenCalledTimes(1);
    const s = await readState();
    expect(s.runs.length).toBe(1); // counted against the budget
    expect(s.lease).toBeNull();
  });
  it("answers needItem with the release, or itemFailed when it cannot", async () => {
    const cards = stories(findStoryList(document)!);
    port.receive({ type: "needItem", key: cards[4]!.key, itemType: "t", id: cards[4]!.tralbumId, bandId: cards[4]!.bandId, startTrackId: cards[4]!.tralbumId });
    await tick();
    const item = port.last<{ key: string; current: { title: string }; streams: unknown[] }>("item");
    expect(item.key).toBe(cards[4]!.key);
    expect(item.streams.length).toBe(1);
    // The second request waits for the lease's two-second interval; fake timers step over it.
    vi.useFakeTimers();
    fetcher.mockResolvedValueOnce({ ok: false, failure: { kind: "http", status: 500 } });
    port.receive({ type: "needItem", key: "t999", itemType: "t", id: 999, bandId: 1, startTrackId: 999 });
    await vi.advanceTimersByTimeAsync(3_000);
    vi.useRealTimers();
    expect(port.last<{ key: string; reason: string }>("itemFailed")).toEqual({ type: "itemFailed", key: "t999", reason: "failed" });
  });
  it("play on the current card toggles instead of restarting; queue sends a queue command; state and positions flow to the callbacks", async () => {
    const cards = stories(findStoryList(document)!);
    port.receive({ type: "state", view: { current: { storyKey: cards[0]!.key, trackId: 1, albumId: 2, bandId: 3, title: "", artist: "", album: "", artId: 0, duration: 0, num: 1, tracks: [] }, position: 0, duration: 0, buffered: 0, playing: true, busy: false, restored: false, needsFeed: false, note: null, queue: [], run: null, history: [], upcoming: [] } });
    await tick();
    expect(views.length).toBe(1);
    await client.play(cards[0]!);
    expect(port.last<{ command: { command: string } }>("command").command.command).toBe("pause");
    await client.queue(cards[1]!);
    expect(port.last<{ command: { command: string; item: { trackId: number } } }>("command").command).toMatchObject({ command: "queue", item: { trackId: cards[1]!.featuredTrackId } });
    client.hostPlaying();
    expect(port.types().at(-1)).toBe("hostPlaying");
  });
  it("play on an album's card while another card's track of that album plays pauses, the album's card being lit too (bug 2026-10-14)", async () => {
    const album = { ...stories(findStoryList(document)!)[0]!, key: "a900", type: "a" as const, tralbumId: 900 };
    port.receive({ type: "state", view: { current: { storyKey: "t1", trackId: 1, albumId: album.tralbumId, bandId: 3, title: "", artist: "", album: "", artId: 0, duration: 0, num: 1, tracks: [] }, position: 0, duration: 0, buffered: 0, playing: true, busy: false, restored: false, needsFeed: false, note: null, queue: [], run: null, history: [], upcoming: [] } });
    await tick();
    await client.play(album);
    expect(port.types()).not.toContain("play");
    expect(port.last<{ command: { command: string } }>("command").command.command).toBe("pause");
  });
  it("a page going away frees the lease its player held, so the next page's press is not kept waiting (2026-10-08)", async () => {
    const { writeState } = await import("../scheduler/store");
    await writeState({ ...(await readState()), lease: { holder: "h", until: Date.now() + 15_000 } });
    window.dispatchEvent(new Event("pagehide"));
    await new Promise((r) => setTimeout(r, 0));
    expect((await readState()).lease).toBeNull();
  });
  it("loadAlbum fetches a single track's album once under the lease and keeps it without urls; playIn fetches fresh and sends the album under the track's story key; a failed load is not kept (tweak 2026-09-09)", async () => {
    const t = (id: number, num: number, title: string) => ({ id, num, title, duration: 100, streamable: true, url: `https://t4.bcbits.com/s/${id}` });
    const lp: ReleaseStreams = { ...release(900, "a"), title: "LP", releaseUrl: "https://band.bandcamp.com/album/lp", tracks: [t(10, 1, "A"), t(11, 2, "B"), t(12, 3, "C")] };
    fetcher.mockImplementation(async (type: "a" | "t", id: number) => ({ ok: true, value: type === "a" ? lp : release(id, "t") }));
    const cur: Current = { storyKey: "t11", trackId: 11, albumId: 900, bandId: 5, title: "B", artist: "Band", album: "", artId: 3, duration: 100, num: 2, releaseType: "t", tracks: [{ trackId: 11, albumId: 900, bandId: 5, title: "B", artist: "Band", artId: 3, duration: 100, num: 2 }] };
    expect(client.albumOf(cur)).toBeNull();
    const [a, b] = await Promise.all([client.loadAlbum(cur), client.loadAlbum(cur)]);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher).toHaveBeenCalledWith("a", 900, 5);
    expect(b).toBe(a);
    expect(a?.storyKey).toBe("t11");
    expect(a?.trackId).toBe(11);
    expect(a?.album).toBe("LP");
    expect(a?.tracks.map((x) => x.trackId)).toEqual([10, 11, 12]);
    expect(JSON.stringify(a)).not.toContain("bcbits");
    expect(client.albumOf(cur)).toBe(a);
    expect(client.releaseUrl("t11")).toBe("https://band.bandcamp.com/album/lp");
    // The worker learns the album too (bug 2026-10-06): fresh streams with the load, none from the cache.
    const told = port.last<{ type: string; current: Current; streams?: Array<{ trackId: number }> }>("album");
    expect(told.current.storyKey).toBe("t11"); expect(told.current.tracks.map((x) => x.trackId)).toEqual([10, 11, 12]);
    expect(told.streams!.map((x) => x.trackId)).toEqual([10, 11, 12]);
    await client.loadAlbum(cur);
    expect(fetcher).toHaveBeenCalledTimes(1); // cached for the page session
    expect(port.sent.filter((m) => (m as { type: string }).type === "album").length).toBe(2);
    expect(port.last<{ streams?: unknown }>("album").streams).toBeUndefined();
    await client.playIn(cur, 12);
    expect(fetcher).toHaveBeenCalledTimes(2); // fresh streams for the play
    const m = port.last<{ type: string; current: Current; streams: Array<{ trackId: number }>; startTrackId: number }>("playIn");
    expect(m.startTrackId).toBe(12);
    expect(m.current.storyKey).toBe("t11");
    expect(m.current.trackId).toBe(12);
    expect(m.streams.map((x) => x.trackId)).toEqual([10, 11, 12]);
    const other: Current = { ...cur, storyKey: "t21", trackId: 21, albumId: 901 };
    fetcher.mockResolvedValueOnce({ ok: false, failure: { kind: "http", status: 500 } });
    expect(await client.loadAlbum(other)).toBeNull();
    expect(client.albumOf(other)).toBeNull();
    await client.loadAlbum(other);
    expect(fetcher).toHaveBeenCalledTimes(4); // a failure is asked again next time
  });
  it("gives up and reports a dead extension context instead of retrying forever", async () => {
    vi.useFakeTimers();
    const onDead = vi.fn();
    let attempts = 0;
    const c2 = new PlayerClient({ fanId: 1, holder: "h", connect: () => { attempts++; if (attempts === 1) return port; throw new Error("Extension context invalidated."); }, alive: () => attempts < 2, onDead, cards: () => [], onView: () => undefined, onPosition: () => undefined });
    c2.start();
    for (const cb of port.dcs) cb();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(onDead).toHaveBeenCalledTimes(1);
    expect(attempts).toBe(2);
    c2.stop();
    vi.useRealTimers();
  });
  it("reconnects after a disconnect", async () => {
    vi.useFakeTimers();
    const p2 = new FakePort();
    let n = 0;
    const c2 = new PlayerClient({ fanId: 1, holder: "h", connect: () => (n++ === 0 ? port : p2), cards: () => [], onView: () => undefined, onPosition: () => undefined });
    c2.start();
    for (const cb of port.dcs) cb();
    await vi.advanceTimersByTimeAsync(600);
    expect(p2.types()).toEqual(["hello"]);
    c2.stop();
    vi.useRealTimers();
  });
  it("play with anyTrack keeps cards without a track id in the run and starts a pressed one at its first streamable track (the recommendations, 2026-09-10 night)", async () => {
    const cards = stories(findStoryList(document)!);
    cards[3]!.li.querySelector<HTMLElement>(".story-innards")!.removeAttribute("data-trackid");
    const fresh = stories(findStoryList(document)!);
    expect(fresh[3]!.featuredTrackId).toBe(0);
    await client.play(fresh[3]!, fresh, { anyTrack: true });
    await tick();
    const play = port.last<{ run: Array<{ key: string; featuredTrackId: number }>; cursor: number; current: { storyKey: string; trackId: number } }>("play");
    expect(play).toBeTruthy();
    expect(play.run[play.cursor]!.key).toBe(fresh[3]!.key);
    expect(play.run[play.cursor]!.featuredTrackId).toBe(0);
    expect(play.current.storyKey).toBe(fresh[3]!.key);
    expect(play.current.trackId).toBe(release(fresh[3]!.tralbumId, fresh[3]!.type).tracks[0]!.id);
  });
});
