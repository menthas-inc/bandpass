// The feed's album-of-a-track wiring (tweak 2026-09-09): a single track keeps the
// Album pill; opening it fetches the track's album once, the drawer lists it with the
// track highlighted and its own cart rows, and a press plays in the album under the
// track's story key. Everything else about startFeedData is covered elsewhere.
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { readPageData } from "../host/pagedata";
import { findStoryList, stories } from "../host/feed";
import { fetchStreams } from "../host/streams";
import { BAR_HOST_SELECTOR, barShadow } from "../player/bar";
import { startFeedData, type FeedDataHandles } from "./wiring";
import { markHeard } from "./heardStore";
import { MARKS_HOST_SELECTOR, markShadow } from "../marks/artMarks";

const fixture = readFileSync(path.resolve(process.cwd(), "src/host/__fixtures__/feed.html"), "utf8");
const getURL = (p: string) => p;

class FakePort {
  sent: unknown[] = [];
  private cbs: Array<(m: unknown) => void> = [];
  onMessage = { addListener: (cb: (m: unknown) => void) => { this.cbs.push(cb); } };
  onDisconnect = { addListener: () => undefined };
  postMessage(m: unknown) { this.sent.push(m); }
  disconnect() { /* noop */ }
  receive(m: unknown) { for (const cb of this.cbs) cb(m); }
  last<T>(type: string) { return this.sent.filter((m) => (m as { type: string }).type === type).at(-1) as T; }
  all<T>(type: string) { return this.sent.filter((m) => (m as { type: string }).type === type) as T[]; }
}

// The track story's own release call answers with the one track and its album id; the album's call with three tracks, the story's among them.
const seen = { trackId: 0 };
const ALBUM = 500;
const t = (id: number, num: number, title: string) => ({ id, num, title, duration: 100 - num, streamable: true, url: `https://t4.bcbits.com/stream/x/mp3-128/${id}`, price: 1 });
vi.mock("../host/streams", async (orig) => ({
  ...(await orig<typeof import("../host/streams")>()),
  fetchStreams: vi.fn(async (type: "a" | "t", id: number, bandId: number) => {
    if (type === "t") { seen.trackId = id; return { ok: true, value: { type, id, albumId: ALBUM, bandId, title: "Two", artist: "Band", artId: 1, label: "", releaseDate: 0, featuredTrackId: id, streamingLimit: 0, releaseUrl: null, price: 1, currency: "USD", purchasable: true, tracks: [t(id, 2, "Two")] } }; }
    return { ok: true, value: { type, id, albumId: id, bandId, title: "LP", artist: "Band", artId: 1, label: "", releaseDate: 0, featuredTrackId: 101, streamingLimit: 0, releaseUrl: "https://band.bandcamp.com/album/lp", price: 7, currency: "USD", purchasable: true, tracks: [t(101, 1, "One"), t(seen.trackId, 2, "Two"), t(103, 3, "Three")] } };
  }),
}));

const tick = (n = 4) => Array.from({ length: n }).reduce<Promise<void>>((p) => p.then(() => new Promise((r) => setTimeout(r, 0))), Promise.resolve());

function addPageData() {
  const blob = JSON.stringify({ fan_info: { fan_id: 1 }, feed: { oldest_story_date: 1, newest_story_date: 2, following_bands: {} }, track_list: [] });
  const pd = document.createElement("div"); pd.id = "pagedata"; pd.setAttribute("data-blob", blob);
  document.body.prepend(pd);
}

describe("startFeedData: the album of a single track (tweak 2026-09-09)", () => {
  let port: FakePort;
  let handles: FeedDataHandles | null = null;

  beforeEach(async () => {
    fakeBrowser.reset();
    vi.mocked(fetchStreams).mockClear();
    await fakeBrowser.storage.local.set({ session: { id: "s1", startedAt: 1 } });
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    vi.stubGlobal("IntersectionObserver", class { observe() {} unobserve() {} disconnect() {} });
    document.body.innerHTML = fixture;
    addPageData();
    port = new FakePort();
    vi.spyOn(fakeBrowser.runtime, "connect").mockReturnValue(port as never);
  });
  afterEach(() => { handles?.stop(); handles = null; document.body.innerHTML = ""; });

  it("keeps the Album pill on a track story, loads the album on open, lists it with the track lit and cart rows, and a press plays in the album under the story's key", async () => {
    const data = readPageData(document)!;
    handles = startFeedData(document, { enabled: true, background: false }, data, getURL, { trusted: () => true });
    const list = findStoryList(document)!;
    const card = stories(list).find((c) => c.type === "t")!;
    card.li.querySelector<HTMLElement>(".tralbum-art-container .play-icon")!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    await tick(6);
    const play = port.last<{ current: { storyKey: string; trackId: number; albumId: number; bandId: number; tracks: unknown[] } }>("play");
    expect(play.current.albumId).toBe(ALBUM);
    expect(play.current.tracks.length).toBe(1);
    const state = (current: unknown) => ({ type: "state", view: { current, position: 0, duration: 100, buffered: 0, playing: true, busy: false, restored: false, needsFeed: false, note: null, queue: [], run: { length: 1, cursor: 0 }, history: [], upcoming: [] } });
    port.receive(state(play.current));
    await tick(4);

    const sr = barShadow(document.querySelector<HTMLElement>(BAR_HOST_SELECTOR)!)!;
    const pill = () => Array.from(sr.querySelectorAll("button")).find((b) => /^Albm/.test(b.textContent ?? ""))!;
    // The album loads the moment the track starts (fix 2026-09-10), so the pill already carries the count; opening asks nothing more.
    await tick(8);
    expect(pill().textContent).toBe("Albm · 3");
    pill().click();
    await tick(12);
    expect(vi.mocked(fetchStreams)).toHaveBeenCalledWith("a", ALBUM, play.current.bandId);
    expect(vi.mocked(fetchStreams).mock.calls.filter(([type]) => type === "a").length).toBe(1);
    expect(pill().textContent).toBe("Albm · 3");
    const drawer = sr.querySelector("#bp-drawer")!;
    expect(drawer.textContent).toContain("LP");
    expect(drawer.querySelector("[aria-current='true']")!.textContent).toContain("Two");
    expect(drawer.querySelector("button[aria-label='Add One to cart · $1']")).not.toBeNull();
    // The drawer's release link is the album's page.
    expect(drawer.querySelector("button")!.textContent).toBe("Open on Bandcamp");

    (drawer.querySelector("[aria-label='Play One']") as HTMLElement).click();
    await tick(12);
    const playIn = port.last<{ current: { storyKey: string; trackId: number; tracks: unknown[] }; streams: unknown[]; startTrackId: number }>("playIn");
    expect(playIn.startTrackId).toBe(101);
    expect(playIn.current.storyKey).toBe(play.current.storyKey);
    expect(playIn.current.trackId).toBe(101);
    expect(playIn.current.tracks.length).toBe(3);
    expect(playIn.streams.length).toBe(3);
    const commands = () => port.all<{ command: { command: string; on?: boolean } }>("command").map((m) => m.command);
    expect(commands().filter((c) => c.command !== "expand").length).toBe(0); // not a playTrack: the worker's current has one track
    // The open drawer told the worker to expand the album ahead of the run (2026-09-14); Escape closes it and takes that back.
    expect(commands().at(-1)).toEqual({ command: "expand", on: true });
    sr.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await tick(2);
    expect(commands().at(-1)).toEqual({ command: "expand", on: false });
  });

  it("loads a single track's album the moment it starts, so the pill has its count and an open drawer fills without a press (fix 2026-09-10)", async () => {
    const data = readPageData(document)!;
    handles = startFeedData(document, { enabled: true, background: false }, data, getURL, { trusted: () => true });
    const list = findStoryList(document)!;
    const card = stories(list).find((c) => c.type === "t")!;
    card.li.querySelector<HTMLElement>(".tralbum-art-container .play-icon")!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    await tick(6);
    const play = port.last<{ current: { storyKey: string; trackId: number; albumId: number; bandId: number; tracks: unknown[] } }>("play");
    const state = (current: unknown) => ({ type: "state", view: { current, position: 0, duration: 100, buffered: 0, playing: true, busy: false, restored: false, needsFeed: false, note: null, queue: [], run: { length: 1, cursor: 0 }, history: [], upcoming: [] } });
    port.receive(state(play.current));
    await tick(12);
    expect(vi.mocked(fetchStreams)).toHaveBeenCalledWith("a", ALBUM, play.current.bandId);
    const sr = barShadow(document.querySelector<HTMLElement>(BAR_HOST_SELECTOR)!)!;
    const pill = Array.from(sr.querySelectorAll("button")).find((b) => /^Albm/.test(b.textContent ?? ""))!;
    expect(pill.textContent).toBe("Albm · 3");
  });
  it("the bar's heart follows a wishlist toggled on Bandcamp's own card (fix 2026-09-10)", async () => {
    const data = readPageData(document)!;
    handles = startFeedData(document, { enabled: true, background: false }, data, getURL, { trusted: () => true });
    const list = findStoryList(document)!;
    const card = stories(list).find((c) => c.type === "t" && c.collect)!;
    card.li.querySelector<HTMLElement>(".tralbum-art-container .play-icon")!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    await tick(6);
    const play = port.last<{ current: { storyKey: string } }>("play");
    port.receive({ type: "state", view: { current: play.current, position: 0, duration: 100, buffered: 0, playing: true, busy: false, restored: false, needsFeed: false, note: null, queue: [], run: { length: 1, cursor: 0 }, history: [], upcoming: [] } });
    await tick(6);
    const sr = barShadow(document.querySelector<HTMLElement>(BAR_HOST_SELECTOR)!)!;
    expect(sr.querySelector("[aria-label='Add to wishlist']")).not.toBeNull();
    card.collect!.classList.add("wishlisted");
    await tick(6);
    expect(sr.querySelector("[aria-label='In your wishlist']")).not.toBeNull();
    card.collect!.classList.remove("wishlisted");
    await tick(6);
    expect(sr.querySelector("[aria-label='Add to wishlist']")).not.toBeNull();
  });
  it("011: a story the person has heard carries the heard chip; three seconds of Bandcamp's own player on the feed mark the story heard", async () => {
    const data = readPageData(document)!;
    const [first, second] = stories(findStoryList(document)!);
    await markHeard(data.fanId, [first!.key], 1);
    handles = startFeedData(document, { enabled: true, background: false }, data, getURL, { trusted: () => true });
    await vi.waitFor(() => {
      const host = first!.art!.querySelector<HTMLElement>(MARKS_HOST_SELECTOR);
      expect(host && markShadow(host)!.querySelector("[aria-label='Heard']")).toBeTruthy();
    });
    expect(second!.art!.querySelector(MARKS_HOST_SELECTOR)).toBeNull();
    // Bandcamp's own player on the second story: its row class says what plays (fan_dash.js), its audio ticks.
    second!.li.querySelector(".story-innards")!.classList.add("track_play_hilite", "playing");
    const audio = document.querySelector<HTMLAudioElement>("body > audio") ?? document.body.appendChild(document.createElement("audio"));
    await new Promise((r) => setTimeout(r, 0));
    for (const t of [0, 1.5, 3.4]) { Object.defineProperty(audio, "currentTime", { configurable: true, value: t }); audio.dispatchEvent(new Event("timeupdate")); }
    await vi.waitFor(async () => {
      const rec = (await fakeBrowser.storage.local.get(`heard:${data.fanId}`))[`heard:${data.fanId}`] as { keys: Record<string, number> };
      expect(rec.keys[second!.key]).toBeDefined();
    });
  });
});

