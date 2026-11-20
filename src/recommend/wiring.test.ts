// The recommendations feed on the feed page (009, 2026-09-10 rework): the tab hides Bandcamp's list
// and draws ours in a closed root from the stored result, twenty a page, releases and people mixed,
// acting through the page; the rail slice by tab; off with the switch. Fake page actions, real stores.
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { fireEvent } from "@testing-library/preact";
import { BLOCK_HOST_SELECTOR, reasonFor, reasonText, startRecommend, whatOptions, type RecommendDeps, type RecommendHandle } from "./wiring";
import { readNegatives } from "./stores";
import { MODEL_VERSION } from "./metrics";
import { LIKE, RECS } from "@kit/theme";
import type { StoryCard } from "../host/feed";
import { getRelease as cacheGet, onReleasesChanged as cacheChanged, putRelease } from "../feed/releaseCache";
import { onThumbsChanged as previewChanged, rememberThumbs, resetThumbs, thumbsOf as previewOf } from "../feed/supportersPreview";

const fixture = readFileSync(path.resolve(process.cwd(), "src/host/__fixtures__/feed.html"), "utf8");
const NOW = 1_757_500_000_000;
const settings = (over: Partial<{ recommend: boolean }> = {}) => ({ enabled: true, background: true, recommend: true, recommendExplore: "normal" as const, ...over });
const rel = (n: number) => ({ key: `a${n}`, score: 1 / n, neighbours: 3, shared: 2, item: { type: "a", id: n, bandId: 10 + n, artId: 100 + n, title: `Title ${n}`, artist: "Arc", supporters: 20 } });
const heardKeys = new Set<string>();
let heardCb: (() => void) | null = null;
const result = (releases = 30, fans = 3) => ({
  v: 3, generatedAt: NOW - 7_200_000, settings: { what: "albums", taste: 1, seed: "all" },
  graph: { fans: 1_240, items: 9_800, extendedAt: NOW - 3_600_000 }, score: null,
  releases: Array.from({ length: releases }, (_, i) => rel(i + 1)),
  fans: Array.from({ length: fans }, (_, i) => ({ fanId: 2_000_001 + i, ...(i === 0 ? { slug: "fantwo", imageId: 22536411 } : {}), score: 0.3, shared: 5, total: 900, unowned: 4, items: [{ key: `a${900 + i}`, type: "a", id: 900 + i, bandId: 1, artId: 1, title: `Fan pick ${i}`, artist: "X" }] })),
});

const slice0 = (h: RecommendHandle) => h.rail();
// The suite runs this file beside eighty others; storage round-trips under load need more than the default second.
const waitFor = <T,>(fn: () => T | Promise<T>) => vi.waitFor(fn, { timeout: 5_000 });

// Every test here mounts the whole tab on the fixture feed; the slowest sit past the 5 s default under a parallel run.
vi.setConfig({ testTimeout: 20_000 });

describe("startRecommend", () => {
  let deps: RecommendDeps; let handle: RecommendHandle | null; let states: Array<(s: { type: "generateState"; state: "running" | "done" | "failed" | "cancelled"; progress?: { done: number; of: number } }) => void>;
  const plays: Array<[StoryCard, StoryCard[], string | undefined, (number | undefined)?]> = []; const follows: unknown[] = []; const wishes: unknown[] = []; const announced: string[] = []; const generated: unknown[] = []; let sentinelCb: (() => void) | null = null;
  // The player's broadcast view, as the feed wiring hands it over: the key while it plays, and a change notice.
  let playingKey: string | undefined; let playingTrack = 0; let pauses = 0; const playingListeners = new Set<() => void>();
  const followed: Array<[number, boolean]> = []; const bandFollows = new Map<number, boolean>();
  const carted: unknown[] = []; const releasesAsked: unknown[] = [];
  const collectorsAsked: Array<{ type: "a" | "t"; tralbumId: number; bandId: number }> = []; const thumbs = new Map<string, Array<{ id: number; slug: string; imageId: number; name: string }>>(); const thumbListeners = new Set<(key: string) => void>();
  const viewChanged = () => { for (const cb of playingListeners) cb(); };
  const cached = new Map<string, { key: string; type: "a"; id: number; albumId: number; bandId: number; title: string; artist: string; trackCount: number; tracks: Array<{ id: number; title: string; duration: number; num: number }>; artId: number; label: string; releaseDate: number; purchasable?: boolean }>();
  beforeEach(async () => {
    fakeBrowser.reset(); document.body.innerHTML = fixture; plays.length = 0; follows.length = 0; wishes.length = 0; announced.length = 0; generated.length = 0; states = []; sentinelCb = null; cached.clear(); playingKey = undefined; playingTrack = 0; pauses = 0; playingListeners.clear(); carted.length = 0; releasesAsked.length = 0; collectorsAsked.length = 0; thumbs.clear(); thumbListeners.clear(); followed.length = 0; bandFollows.clear();
    cached.set("a1", { key: "a1", type: "a", id: 1, albumId: 1, bandId: 11, title: "Title 1", artist: "Arc", trackCount: 1, tracks: [{ id: 501, title: "One", duration: 100, num: 1 }], artId: 101, label: "", releaseDate: 0, purchasable: true });
    cached.set("a2", { key: "a2", type: "a", id: 2, albumId: 2, bandId: 12, title: "Title 2", artist: "Arc", trackCount: 1, tracks: [{ id: 502, title: "Two", duration: 100, num: 1 }], artId: 102, label: "", releaseDate: 0, purchasable: false });
    cached.set("a900", { key: "a900", type: "a", id: 900, albumId: 900, bandId: 1, title: "Fan pick 0", artist: "X", trackCount: 1, tracks: [{ id: 9001, title: "Pick", duration: 100, num: 1 }], artId: 1, label: "", releaseDate: 0 });
    await fakeBrowser.storage.local.set({ settings: settings(), "recommend:result:9": result(), "recommend:ui:9": { tab: "recs", unheard: false, purchasable: false, albumsOnly: false }, "collection:9": { writtenAt: Date.now(), owned: [], wishlisted: ["a2"], following: [2_000_003], purchasedAt: {} }, "seen:9": { writtenAt: NOW, keys: { a3: 1 } } });
    deps = {
      doc: document, fanId: 9, getURL: (p) => p, now: () => NOW, swapGuardMs: 0,
      play: async (card, source, origin, startTrackId) => { plays.push([card, source, origin, startTrackId]); }, playing: () => (playingKey ? { storyKey: playingKey, trackId: playingTrack, albumId: 0 } : undefined), pause: () => { pauses++; },
      onPlayingChange: (cb) => { playingListeners.add(cb); return () => { playingListeners.delete(cb); }; },
      bandFollowed: (id) => bandFollows.get(id) ?? false, followBand: async (id, on) => { followed.push([id, on]); bandFollows.set(id, on); return on; },
      enqueueCollectors: async (c) => { collectorsAsked.push(c); }, thumbsOf: (k) => thumbs.get(k), onThumbsChanged: (cb) => { thumbListeners.add(cb); return () => { thumbListeners.delete(cb); }; },
      getRelease: async (key) => cached.get(key) ?? null, enqueueRelease: async (c) => { releasesAsked.push(c); },
      cart: { add: async (item) => { carted.push(item); return { ok: true }; }, inCart: () => false, pending: () => false },
      wishlist: async (item, on) => { wishes.push([item, on]); return { ok: true, value: true }; },
      follow: async (t, on) => { follows.push([t, on]); return t.followId === 2_000_002 ? { ok: true, value: { following: !on, refused: "read_only" } } : { ok: true, value: { following: on } }; },
      client: { generate: (fanId, s) => { generated.push([fanId, s]); }, cancel: () => undefined, onState: (cb) => { states.push(cb); return () => undefined; }, read: async () => ({ type: "graph", requestId: 1, counts: { fans: 1_240, items: 9_800 } }), openOptions: () => undefined },
      announce: (t) => { announced.push(t.replace(/\u200B/g, "")); }, onRailChange: () => undefined, collecting: () => null, onCollecting: () => () => undefined,
      seen: async () => ({ a3: 1 }), onSeenChanged: () => () => undefined,
      heard: (k) => heardKeys.has(k), onHeardChange: (cb) => { heardCb = cb; return () => { heardCb = null; }; },
      observe: (_el, cb) => { sentinelCb = cb; return () => { sentinelCb = null; }; },
    };
    handle = null;
  });
  afterEach(() => { handle?.stop(); document.body.innerHTML = ""; heardKeys.clear(); });
  const host = () => document.querySelector<HTMLElement>(BLOCK_HOST_SELECTOR);
  const list = () => document.querySelector<HTMLElement>("ol#story-list")!;
  const root = () => handle!.root()!;
  const text = () => root().textContent ?? "";
  const buttons = (re: RegExp) => [...root().querySelectorAll("button")].filter((b) => re.test((b.textContent ?? "").trim()) || re.test(b.getAttribute("aria-label") ?? ""));
  /** The text of the smallest block around a control that names a card. */
  const around = (el: Element): string => { let e: Element | null = el; while (e && !/Title \d|Fan pick/.test(e.textContent ?? "")) e = e.parentElement; return e?.textContent ?? ""; };

  it("011: a release the person has heard carries the heard chip on its art; a change repaints", async () => {
    heardKeys.add("a1");
    handle = startRecommend(deps);
    await waitFor(() => expect(text()).toContain("Title 1"));
    expect(root().querySelectorAll("[aria-label='Heard']").length).toBe(1);
    heardKeys.add("a2"); heardCb?.();
    await waitFor(() => expect(root().querySelectorAll("[aria-label='Heard']").length).toBe(2));
  });
  it("2026-11-17: an unheard card offers Mark as heard on its art, which marks it; a heard card shows the chip", async () => {
    heardKeys.add("a1"); const marked: string[] = [];
    deps.markHeard = (k) => { marked.push(k); };
    handle = startRecommend(deps);
    await waitFor(() => expect(text()).toContain("Title 2"));
    expect(root().querySelectorAll("[aria-label='Heard']").length).toBe(1);
    const btns = [...root().querySelectorAll<HTMLButtonElement>("button[aria-label='Mark as heard']")];
    expect(btns.length).toBeGreaterThan(0);
    btns[0]!.click();
    expect(marked).toEqual(["a2"]);
  });
  it("tweak 2026-10-14: a track the person owns inside a recommended album is marked in the card's list, and the playing track is lit", async () => {
    cached.set("a1", { ...cached.get("a1")!, trackCount: 2, tracks: [{ id: 501, title: "One", duration: 100, num: 1 }, { id: 503, title: "Three", duration: 100, num: 2 }] });
    await fakeBrowser.storage.local.set({ "collection:9": { writtenAt: Date.now(), owned: ["t501"], wishlisted: [], following: [], purchasedAt: {} } });
    deps.playing = () => (playingKey ? { storyKey: playingKey, trackId: 503, albumId: 1 } : undefined);
    playingKey = "a1";
    handle = startRecommend(deps);
    await waitFor(() => expect(root().querySelector("[aria-label='1. One, 1:40, you own this']")).not.toBeNull());
    expect(root().querySelector("[aria-label='2. Three, 1:40']")!.getAttribute("aria-current")).toBe("true");
  });
  it("bug 2026-11-17: a track pressed in a playing album card plays that track, not play/pause on the card", async () => {
    cached.set("a1", { ...cached.get("a1")!, trackCount: 2, tracks: [{ id: 501, title: "One", duration: 100, num: 1 }, { id: 503, title: "Three", duration: 100, num: 2 }] });
    playingKey = "a1"; playingTrack = 501;
    handle = startRecommend(deps);
    await waitFor(() => expect(root().querySelector("[aria-label='2. Three, 1:40']")).not.toBeNull());
    (root().querySelector("[aria-label='2. Three, 1:40']") as HTMLElement).click();
    await waitFor(() => expect(plays.length).toBe(1));
    expect(plays[0]![3]).toBe(503);
  });
  it("tweak 2026-10-14: the card in the player but paused reads paused on its art, and its press resumes through play", async () => {
    deps.current = () => ({ storyKey: "a1", trackId: 501, albumId: 1 });
    handle = startRecommend(deps);
    const chip = (t: string) => [...root().querySelectorAll("span")].filter((e) => e.textContent === t).length;
    await waitFor(() => expect(chip("paused")).toBe(1));
    expect(chip("playing")).toBe(0);
    playingKey = "a1"; viewChanged();
    await waitFor(() => expect(chip("playing")).toBe(1));
    expect(chip("paused")).toBe(0);
  });
  it("a card's reason agrees in number: one fan owns, two fans own (usability run 3, 2026-09-14)", () => {
    expect(reasonFor(1, 9)).toBe("1 fan who owns 9 of yours");
    expect(reasonFor(2, 1)).toBe("2 fans who own 1 of yours");
  });
  it("006: a Local list is not the browser's model: no \"Early: n fans of the 100 it needs\" under it (the live pass, 2026-11-19)", async () => {
    await fakeBrowser.storage.local.set({ "recommend:result:9": { ...result(), settings: { what: "local", taste: 1, seed: "all" }, graph: { fans: 0, items: 0, extendedAt: 0 }, note: "Built on the server, 19 Nov" } });
    handle = startRecommend(deps);
    await waitFor(() => expect(slice0(handle!).recs?.built?.line).toBe("Built on the server, 19 Nov"));
    expect(slice0(handle!).recs?.built?.early).toBe(false);
  });
  it("006: a Local list from the server that is old, or kept because the server did not answer, says so where the build time is", async () => {
    await fakeBrowser.storage.local.set({ "recommend:result:9": { ...result(), note: "Last built 12 Nov, the server did not answer" } });
    handle = startRecommend(deps);
    await waitFor(() => expect(slice0(handle!).recs?.built?.line).toBe("Last built 12 Nov, the server did not answer"));
  });
  it("the recommendations controls carry no queue line: the queue's state is the popup's, the panel is not a debug view (the person, 2026-09-14 evening)", async () => {
    handle = startRecommend(deps);
    await waitFor(() => expect(slice0(handle!).recs).not.toBeNull());
    await new Promise((r) => setTimeout(r, 0));
    expect((slice0(handle!).recs as { queue?: unknown } | null)?.queue).toBeUndefined();
  });
  it("in the recommendations tab it hides Bandcamp's list with one inline style, draws twenty cards with a person after every fourth release, names no id in an attribute, and the rail slice carries the tabs, the controls and Build feed", async () => {
    handle = startRecommend(deps);
    await waitFor(() => expect(host()).not.toBeNull());
    expect(list().style.display).toBe("none");
    expect(host()!.nextElementSibling).toBe(list());
    expect(host()!.shadowRoot).toBeNull();
    const notForMe = buttons(/not for me/i);
    expect(notForMe.length).toBe(20);
    expect(text()).toContain("Title 1"); expect(text()).toContain("fantwo"); expect(text()).toContain("A fan");
    expect(text()).not.toContain("held back");
    expect(slice0(handle).recs?.built?.line).toBe("Built 2 h ago");
    expect(root().innerHTML).not.toMatch(/2000001|2000002|"a1"|data-key/);
    const slice = handle.rail();
    expect(slice.tabs?.active).toBe("recs"); expect(slice.recsActive).toBe(true); expect(slice.applyLabel).toBe("Build feed"); expect(slice.accent).not.toBeNull();
    expect(slice.filters.map((f) => f.id)).toEqual(["purchasable", "albumsOnly", "newToMe"]);
    expect(slice.shown).toBe(33); expect(slice.total).toBe(33);
  });
  it("the sentinel pages twenty more, and the end says so", async () => {
    handle = startRecommend(deps);
    await waitFor(() => expect(host()).not.toBeNull());
    expect(sentinelCb).not.toBeNull();
    sentinelCb!();
    await vi.waitFor(() => expect(buttons(/not for me/i).length).toBe(33), { timeout: 4_000 });
    expect(text()).toContain("That's all Bandpass can rank for now");
    // A result that lands while the person is reading (the stale build on open finishes minutes later) keeps the pages read: the list
    // must not collapse to its first page under them (the person, 2026-10-07: "the first page again").
    await fakeBrowser.storage.local.set({ "recommend:result:9": { ...result(), generatedAt: NOW + 1 } });
    await new Promise((r) => setTimeout(r, 50));
    await waitFor(() => expect(buttons(/not for me/i).length).toBe(33));
  });
  it("Unheard only keeps the playing card until play moves on, as the feed does (the person, 2026-10-07)", async () => {
    playingKey = "a3"; // a3 is seen
    handle = startRecommend(deps);
    await waitFor(() => expect(host()).not.toBeNull());
    handle.rail().onNewOnly!(true);
    await waitFor(async () => expect((await fakeBrowser.storage.local.get("recommend:ui:9"))["recommend:ui:9"]).toMatchObject({ unheard: true }));
    await waitFor(() => expect(handle!.rail().newOnly).toBe(true));
    expect(text()).toContain("Title 3"); // playing: stays
    playingKey = "a1"; viewChanged();
    await waitFor(() => expect(text()).not.toContain("Title 3")); // play moved on: hidden
  });
  it("Unheard only, Purchasable and Albums only filter the list and persist; the feed tab restores Bandcamp's list exactly and the slice reverts", async () => {
    list().style.display = "block";
    handle = startRecommend(deps);
    await waitFor(() => expect(host()).not.toBeNull());
    expect(list().style.display).toBe("none");
    handle.rail().onNewOnly!(true);
    await waitFor(() => expect(text()).not.toContain("Title 3"));
    handle.rail().onFilter("purchasable", true);
    await waitFor(() => expect(text()).not.toContain("Title 2"));
    expect((await fakeBrowser.storage.local.get("recommend:ui:9"))["recommend:ui:9"]).toMatchObject({ unheard: true, purchasable: true });
    handle.rail().tabs!.onSwitch("feed");
    await waitFor(() => expect(host()).toBeNull());
    expect(list().style.display).toBe("block");
    expect(handle.rail().recsActive).toBe(false); expect(handle.rail().applyLabel).toBe("Rebuild feed"); expect(handle.rail().tabs?.active).toBe("feed");
    expect(announced).toContain("Bandcamp's feed");
  });
  it("opening the tab with a stale feed builds on its own; a fresh one does not", async () => {
    await fakeBrowser.storage.local.set({ "recommend:ui:9": { tab: "feed", unheard: false, purchasable: false, albumsOnly: false } });
    handle = startRecommend(deps);
    await waitFor(() => expect(handle!.rail().tabs).not.toBeNull());
    handle.rail().tabs!.onSwitch("recs");
    await waitFor(() => expect(generated.length).toBe(1));
    handle.stop();
    generated.length = 0;
    await fakeBrowser.storage.local.set({ "recommend:result:9": { ...result(), generatedAt: NOW - 60_000 }, "recommend:ui:9": { tab: "feed", unheard: false, purchasable: false, albumsOnly: false } });
    handle = startRecommend(deps);
    await waitFor(() => expect(handle!.rail().tabs).not.toBeNull());
    handle.rail().tabs!.onSwitch("recs");
    await new Promise((r) => setTimeout(r, 30));
    expect(generated.length).toBe(0);
  }, 15_000);
  it("live pass 2026-11-19: a page that opens on the Recs tab draws the stored list, however old, and builds nothing until pressed", async () => {
    await fakeBrowser.storage.local.set({ "recommend:result:9": { ...result(), generatedAt: NOW - 3 * 3_600_000 }, "recommend:ui:9": { tab: "recs", unheard: false, purchasable: false, albumsOnly: false } });
    handle = startRecommend(deps);
    await waitFor(() => expect(host()).not.toBeNull());
    await new Promise((r) => setTimeout(r, 50));
    expect(generated.length).toBe(0);
    handle.stop(); await fakeBrowser.storage.local.remove("recommend:result:9");
    handle = startRecommend(deps);                                                 // no list at all: the rail offers Build feed
    await waitFor(() => expect(handle!.rail().tabs?.active).toBe("recs"));
    await new Promise((r) => setTimeout(r, 50));
    expect(generated.length).toBe(0);
  });
  it("while the tab is active a window scroll never reaches Bandcamp's handler; back in the Feed tab it does again", async () => {
    const heard = vi.fn();
    window.addEventListener("scroll", heard);
    handle = startRecommend(deps);
    await waitFor(() => expect(host()).not.toBeNull());
    document.dispatchEvent(new Event("scroll", { bubbles: true }));
    expect(heard).not.toHaveBeenCalled();
    // An element's own scroll (a drawer, the rail, the other extension's panel) still reaches its listeners: only the window's scroll is held (host-page and UX reviews 2026-09-10).
    const box = document.createElement("div"); document.body.append(box); const heardBox = vi.fn(); box.addEventListener("scroll", heardBox);
    box.dispatchEvent(new Event("scroll"));
    expect(heardBox).toHaveBeenCalledTimes(1); box.remove();
    handle.rail().tabs!.onSwitch("feed");
    await waitFor(() => expect(host()).toBeNull());
    expect(handle.rail().receipt).toBeNull();
    document.dispatchEvent(new Event("scroll", { bubbles: true }));
    expect(heard).toHaveBeenCalledTimes(1);
    window.removeEventListener("scroll", heard);
  });
  it("with recommendations off there are no tabs and nothing is drawn; turning off while in the tab restores the list", async () => {
    handle = startRecommend(deps);
    await waitFor(() => expect(host()).not.toBeNull());
    await fakeBrowser.storage.local.set({ settings: settings({ recommend: false }) });
    await waitFor(() => expect(host()).toBeNull());
    expect(list().style.display).toBe("");
    expect(handle.rail().tabs).toBeNull();
  });
  it("a press that lands just as the footer turns from Build feed to Cancel, or back, is not taken (the live pass, 2026-11-19)", async () => {
    await fakeBrowser.storage.local.set({ "recommend:result:9": { ...result(), generatedAt: NOW - 60_000 } });
    let t = NOW; let cancelled = 0;
    deps = { ...deps, now: () => t, swapGuardMs: 600, client: { ...deps.client, cancel: () => { cancelled++; } } };
    handle = startRecommend(deps);
    await waitFor(() => expect(host()).not.toBeNull());
    handle.rail().onApply(); expect(generated.length).toBe(1);                       // a settled Build feed is taken
    for (const cb of states) cb({ type: "generateState", state: "running" });
    expect(handle.rail().scanning).toMatchObject({ label: "Building" });               // the footer now reads Cancel
    t += 200; handle.rail().onCancel(); expect(cancelled).toBe(0);                     // aimed at Build feed a moment ago
    t += 600; handle.rail().onCancel(); expect(cancelled).toBe(1);
    for (const cb of states) cb({ type: "generateState", state: "done" });
    handle.rail();                                                                     // the footer reads Build feed again
    t += 200; handle.rail().onApply(); expect(generated.length).toBe(1);               // aimed at Cancel a moment ago
    t += 600; handle.rail().onApply(); expect(generated.length).toBe(2);
    // A build that ends while another tab is up is noted when it ends, not when the person comes back to this one.
    for (const cb of states) cb({ type: "generateState", state: "running" }); handle.rail();
    t += 5_000; handle.rail().tabs!.onSwitch("feed"); handle.rail();
    for (const cb of states) cb({ type: "generateState", state: "done" }); handle.rail();
    t += 5_000; handle.rail().tabs!.onSwitch("recs");
    handle.rail().onApply(); expect(generated.length).toBe(3);                         // the first press back on the tab is taken
  });
  it("Build feed sends the controls' settings; the slice reads Cancel while running; a person card plays their known purchases as a run", async () => {
    await fakeBrowser.storage.local.set({ "recommend:result:9": { ...result(), generatedAt: NOW - 60_000 } });
    handle = startRecommend(deps);
    await waitFor(() => expect(host()).not.toBeNull());
    // Build feed is always live (2026-09-10 night): a press with the feed's own settings rebuilds on today's graph, a changed setting rebuilds with it; each starts from the first twenty.
    expect(handle.rail().dirty).toBe(false); expect(handle.rail().applyDisabled).toBe(false);
    handle.rail().onApply();
    expect(generated[0]).toEqual([9, result().settings]);
    handle.rail().recs!.onChange!({ what: "fans", taste: 2, seed: "30d" });
    expect(handle.rail().dirty).toBe(true); expect(handle.rail().applyDisabled).toBe(false);
    handle.rail().onApply();
    expect(generated[1]).toEqual([9, { what: "fans", taste: 2, seed: "30d" }]);
    for (const cb of states) cb({ type: "generateState", state: "running" });
    expect(handle.rail().scanning).toMatchObject({ label: "Building" });
    expect(announced).toContain("Building the feed");
    for (const cb of states) cb({ type: "generateState", state: "done" });
    expect(handle.rail().scanning).toBeUndefined();
    await waitFor(() => expect(text()).toContain("Fan pick 0")); // their purchases are the card's list (2026-09-15)
    const plays0 = buttons(/^play$/i);
    // The fifth card is the first person (after four releases); its play queues their picks.
    plays0[4]!.click();
    await waitFor(() => expect(plays.length).toBe(1));
    expect(plays[0]![0]).toMatchObject({ key: "a900", featuredTrackId: 9001, title: "Fan pick 0" });
    expect(plays[0]![1].map((c) => c.key)).toEqual(["a900"]);
    expect(plays[0]![2]).toBe("fans@015");
    // A person whose purchases have not loaded still plays: the run keeps them and the player resolves each (2026-09-10 night: "20 of their tracks").
    // The first person's control now reads Pause, so the second person is the ninth Play (four releases, a person, four releases, a person).
    const plays1 = buttons(/^play$/i);
    plays1[8]!.click();
    await waitFor(() => expect(plays.length).toBe(2));
    expect(plays[1]![0]).toMatchObject({ key: "a901", featuredTrackId: 0 });
    expect(plays[1]![1].map((c) => c.key)).toEqual(["a901"]);
  });
  it("Not for me stores the negative with undo; Follow posts and reverts with the read-only line; Wishlist posts the item; release play carries the feed as its run", async () => {
    handle = startRecommend(deps);
    await waitFor(() => expect(host()).not.toBeNull());
    buttons(/not for me/i)[0]!.click();
    await waitFor(async () => expect((await readNegatives(9)).items).toEqual(["a1"]));
    expect(text()).not.toMatch(/Title 1\b/);
    // Undo lives in the rail's own row now (UX review 2026-09-10 night), always in view.
    expect(announced).toContain("Removed. Undo in the rail");
    expect(handle.rail().undo?.label).toBe("Release removed");
    handle.rail().undo!.onUndo();
    await waitFor(async () => expect((await readNegatives(9)).items).toEqual([]));
    expect(handle.rail().undo).toBeUndefined();
    // The person cards' Follow, not the release sidebars' (those are the host's block-level link, 2026-09-10 night).
    const follow = buttons(/^follow$/i).filter((b) => b.style.display !== "block");
    follow[0]!.click();
    await vi.waitFor(() => expect(follows[0]).toEqual([{ fanId: 9, followId: 2_000_001 }, true]));
    follow[1]!.click();
    await waitFor(() => expect(text()).toMatch(/read only/i));
    expect(text()).toContain("Following");
    buttons(/^wishlist$/i)[0]!.click();
    await vi.waitFor(() => expect(wishes[0]).toEqual([{ fanId: 9, itemId: 1, itemType: "a", bandId: 11 }, true]));
    buttons(/^play$/i)[0]!.click();
    await waitFor(() => expect(plays.length).toBe(1));
    expect(plays[0]![0]).toMatchObject({ key: "a1", featuredTrackId: 501 });
    expect(plays[0]![1].length).toBeGreaterThan(20);
    // 012: the run carries the algorithm that built the list, for the per-algorithm metrics.
    expect(plays[0]![2]).toBe(`albums@${MODEL_VERSION}`);
  });
  it("the rail's status reads the shared pass record when another tab holds the pass, so the counts move in every tab (2026-09-10 night)", async () => {
    await fakeBrowser.storage.local.set({ settings: { ...settings(), background: true }, pass: { holder: "other-tab", heartbeatAt: NOW - 1_000, startedAt: NOW - 60_000, fanId: 9, kind: "recommend", progress: { phase: "buyers", calls: 12, fans: 3, buyers: { done: 12, of: 40 } } } });
    handle = startRecommend(deps);
    await waitFor(() => expect(host()).not.toBeNull());
    await waitFor(() => expect(handle!.rail().recs?.collecting).toBe("collecting buyer lists · 12 of 40"));
    // The record moves on; the next poll picks it up without any event from this tab.
    await fakeBrowser.storage.local.set({ pass: { holder: "other-tab", heartbeatAt: NOW - 500, startedAt: NOW - 60_000, fanId: 9, kind: "recommend", progress: { phase: "fans", calls: 50, fans: 9 } } });
    await waitFor(() => expect(handle!.rail().recs?.collecting).toBe("collecting fan pages · 9 so far"));
  });
  it("a shown card asks for its buyer list once, draws the supporter thumbs the page session remembers, and the cached release's tags in the footer (2026-09-10 night)", async () => {
    cached.set("a1", { ...cached.get("a1")!, tags: [{ name: "electronic", slug: "electronic" }] } as never);
    handle = startRecommend(deps);
    await waitFor(() => expect(host()).not.toBeNull());
    await waitFor(() => expect(collectorsAsked.some((c) => c.tralbumId === 1)).toBe(true));
    expect(collectorsAsked.filter((c) => c.tralbumId === 1)).toEqual([{ type: "a", tralbumId: 1, bandId: 11 }]);
    await waitFor(() => expect(root().querySelector('a[href="https://bandcamp.com/discover/electronic"]')?.textContent).toBe("electronic"));
    thumbs.set("a1", [{ id: 5, slug: "five", imageId: 22536411, name: "Five" }]); for (const cb of thumbListeners) cb("a1");
    await waitFor(() => expect(root().querySelector('a[href="https://bandcamp.com/five"] img')?.getAttribute("src")).toBe("https://f4.bcbits.com/img/0022536411_42.jpg"));
  });
  it("the card's sidebar carries the band's avatar once the release is cached, Follow under it follows the band (2026-09-10 night)", async () => {
    cached.set("a1", { ...cached.get("a1")!, bandImageId: 22536411 } as never);
    handle = startRecommend(deps);
    await waitFor(() => expect(host()).not.toBeNull());
    expect(handle.rail().receipt).toEqual({ message: "Everything on this page was generated by a model trained only on your activity and in your browser. No data ever leaves your device or is used in anything other than your recommendations.", accent: expect.objectContaining({ ochre: expect.any(String) }) });
    await waitFor(() => expect(root().querySelector('img[src="https://f4.bcbits.com/img/0022536411_42.jpg"]')).not.toBeNull());
    const before = buttons(/^following$/i).length;
    buttons(/^follow$/i)[0]!.click();
    await waitFor(() => expect(followed).toEqual([[11, true]]));
    await waitFor(() => expect(buttons(/^following$/i).length).toBe(before + 1));
  });
  it("opening the page in the recommendations tab reads the graph's counts at once, so the status never reads Nothing collected yet over a built feed (2026-09-10 night)", async () => {
    handle = startRecommend(deps);
    await waitFor(() => expect(host()).not.toBeNull());
    await waitFor(() => expect(handle!.rail().recs?.graph).toEqual({ fans: 1_240, items: 9_800 }));
  });
  it("with the real release cache and the real supporters preview, a release landing in storage and a buyer list landing in memory reach the card (2026-09-10 night: the live page showed neither)", async () => {
    resetThumbs();
    cached.clear();
    handle = startRecommend({ ...deps, getRelease: (key) => cacheGet(key), onReleasesChanged: (cb) => cacheChanged(cb), thumbsOf: (key) => previewOf(key), onThumbsChanged: (cb) => previewChanged(cb) });
    await waitFor(() => expect(host()).not.toBeNull());
    expect(text()).toContain("Loading the rest of the tracks");
    await putRelease({ key: "a1", type: "a", id: 1, albumId: 1, bandId: 11, title: "Title 1", artist: "Arc", trackCount: 1, tracks: [{ id: 501, title: "One", duration: 100, num: 1 }], artId: 101, label: "", releaseDate: 0, purchasable: true, tags: [{ name: "Jazz", slug: "jazz" }], bandImageId: 37823501 });
    await waitFor(() => expect(root().querySelector('a[href="https://bandcamp.com/discover/jazz"]')).not.toBeNull());
    await waitFor(() => expect(root().querySelector('img[src="https://f4.bcbits.com/img/0037823501_42.jpg"]')).not.toBeNull());
    rememberThumbs("a1", [{ id: 5, slug: "five", imageId: 22536411, name: "Five" }]);
    await waitFor(() => expect(root().querySelector('a[href="https://bandcamp.com/five"] img')).not.toBeNull());
  });
  it("noteWishlisted from the bar's own heart flips the card's control (2026-09-10 night)", async () => {
    handle = startRecommend(deps);
    await waitFor(() => expect(host()).not.toBeNull());
    const before = buttons(/^in wishlist$/i).length;
    handle.noteWishlisted("a1", true);
    expect(buttons(/^in wishlist$/i).length).toBe(before + 1);
    handle.noteWishlisted("a1", false);
    expect(buttons(/^in wishlist$/i).length).toBe(before);
  });
  it("a track recommendation has no track list and adds the track from its row; an album's track list adds a track by its own control; buy now takes over nothing (2026-09-10 night)", async () => {
    const track = { ...rel(1), key: "t1", item: { ...rel(1).item, type: "t" } };
    await fakeBrowser.storage.local.set({ "recommend:result:9": { ...result(), releases: [track, rel(2)] } });
    cached.set("t1", { key: "t1", type: "t", id: 1, albumId: 1, bandId: 11, title: "Title 1", artist: "Arc", trackCount: 1, tracks: [{ id: 501, title: "One", duration: 100, num: 1, price: 2 }], artId: 101, label: "", releaseDate: 0, purchasable: true, price: 2, currency: "USD", pageUrl: "https://arc.bandcamp.com/track/one" } as never);
    cached.set("a2", { ...cached.get("a2")!, purchasable: true, price: 7, currency: "USD", tracks: [{ id: 502, title: "Two", duration: 100, num: 1, price: 1 }], pageUrl: "https://arc.bandcamp.com/album/two" } as never);
    handle = startRecommend(deps);
    await waitFor(() => expect(host()).not.toBeNull());
    await waitFor(() => expect(buttons(/^Add track \$2$/).length).toBe(1));
    expect(root().querySelector('[role="group"][aria-label="Tracks on Title 1"]')).toBeNull();
    expect([...root().querySelectorAll("a")].filter((a) => a.textContent === "buy now").map((a) => a.getAttribute("href"))).toEqual(["https://arc.bandcamp.com/track/one", "https://arc.bandcamp.com/album/two"]);
    expect([...root().querySelectorAll("a")].filter((a) => a.textContent === "by Arc").map((a) => a.getAttribute("href"))).toEqual(["https://arc.bandcamp.com", "https://arc.bandcamp.com"]);
    buttons(/^Add track \$2$/)[0]!.click();
    await waitFor(() => expect(carted[0]).toEqual({ key: "t1", itemType: "t", itemId: 1, bandId: 11, unitPrice: 2, currency: "USD" }));
    // The per-track control arms 150 ms after the pointer enters its row (the kit's dwell guard).
    const two = buttons(/Add Two to cart/)[0]!;
    fireEvent.mouseEnter(root().querySelector('[aria-label="1. Two, 1:40"]')!.closest("div")!);
    await new Promise((r) => setTimeout(r, 250));
    fireEvent.click(two);
    await waitFor(() => expect(carted[1]).toEqual({ key: "t502", itemType: "t", itemId: 502, bandId: 12, unitPrice: 1, currency: "USD" }));
  });
  it("every card in a run has its own identity, so the run's cursor is the pressed card and Next moves down the feed (2026-09-10 night: all cards shared one element and Next had nowhere to go)", async () => {
    handle = startRecommend(deps);
    await waitFor(() => expect(host()).not.toBeNull());
    buttons(/^play$/i)[1]!.click();
    await waitFor(() => expect(plays.length).toBe(1));
    const [pressed, source] = plays[0]!;
    expect(source.filter((c) => c.li === pressed.li).length).toBe(1);
    expect(new Set(source.map((c) => c.li)).size).toBe(source.length);
    expect(source.findIndex((c) => c.li === pressed.li)).toBe(1);
  });
  it("a person card shows the fan's photo from the result (2026-09-10 night)", async () => {
    handle = startRecommend(deps);
    await waitFor(() => expect(host()).not.toBeNull());
    expect(root().querySelector('img[src="https://f4.bcbits.com/img/0022536411_42.jpg"]')).not.toBeNull();
  });
  it("in the Feed tab, and with the switch off, nothing is asked of Bandcamp for the stored feed (host-page review 2026-09-10 night)", async () => {
    await fakeBrowser.storage.local.set({ "recommend:ui:9": { tab: "feed", unheard: false, purchasable: false, albumsOnly: false } });
    handle = startRecommend(deps);
    await waitFor(() => expect(handle!.rail().tabs).not.toBeNull());
    await new Promise((r) => setTimeout(r, 50));
    expect(releasesAsked.length).toBe(0); expect(collectorsAsked.length).toBe(0);
    handle.rail().tabs!.onSwitch("recs");
    await waitFor(() => expect(releasesAsked.length).toBeGreaterThan(0));
    handle.stop(); releasesAsked.length = 0; collectorsAsked.length = 0;
    await fakeBrowser.storage.local.set({ settings: settings({ recommend: false }), "recommend:ui:9": { tab: "recs", unheard: false, purchasable: false, albumsOnly: false } });
    handle = startRecommend(deps);
    await new Promise((r) => setTimeout(r, 100));
    expect(releasesAsked.length).toBe(0); expect(collectorsAsked.length).toBe(0);
  });
  it("the recommendations tab hides Bandcamp's heading with its list and restores both; a rebuild over a feed shows Building, not Loading more; collecting off is said in the rail (UX review 2026-09-10 night)", async () => {
    handle = startRecommend(deps);
    await waitFor(() => expect(host()).not.toBeNull());
    const heading = document.querySelector<HTMLElement>("#stories > h2")!;
    expect(heading.style.display).toBe("none");
    for (const cb of states) cb({ type: "generateState", state: "running", progress: { done: 1, of: 4 } });
    expect(text()).not.toContain("Loading more");
    expect(handle.rail().recs?.state).toBe("generating");
    for (const cb of states) cb({ type: "generateState", state: "done" });
    await fakeBrowser.storage.local.set({ settings: { ...settings(), background: false } });
    await waitFor(() => expect(handle!.rail().recs?.collecting).toBe("collecting needs Background fetching on"));
    handle.rail().tabs!.onSwitch("feed");
    await waitFor(() => expect(host()).toBeNull());
    expect(heading.style.display).toBe("block"); // the fixture's own inline value, restored exactly
  });
  it("when the page has no story list the tab falls back to the feed and says so, rather than a moss rail over Bandcamp's stories (UX review 2026-09-10 night)", async () => {
    document.querySelector("#story-list")!.remove();
    handle = startRecommend(deps);
    await waitFor(() => expect(handle!.rail().tabs).not.toBeNull());
    await waitFor(() => expect(handle!.rail().tabs!.active).toBe("feed"));
    expect(announced.some((a) => /could not draw/i.test(a))).toBe(true);
  });
  it("a play press reads Pause at once; Pause on it pauses the player; the view's own change re-renders the cards with no other event", async () => {
    handle = startRecommend(deps);
    await waitFor(() => expect(host()).not.toBeNull());
    expect(buttons(/^pause$/i).length).toBe(0);
    buttons(/^play$/i)[0]!.click();
    // Optimistic: the control flips before the player has answered.
    expect(buttons(/^pause$/i).length).toBe(1);
    expect(around(buttons(/^pause$/i)[0]!)).toMatch(/Title 1/);
    await waitFor(() => expect(plays.length).toBe(1));
    // A Pause press while it is still pending goes to the player and the control reads Play again.
    buttons(/^pause$/i)[0]!.click();
    expect(pauses).toBe(1);
    expect(buttons(/^pause$/i).length).toBe(0);
    expect(plays.length).toBe(1);
    // The view alone moves the control: first to the first card, then to the second, then away.
    playingKey = "a1"; viewChanged();
    expect(buttons(/^pause$/i).length).toBe(1);
    expect(around(buttons(/^pause$/i)[0]!)).toMatch(/Title 1/);
    playingKey = "a2"; viewChanged();
    expect(buttons(/^pause$/i).length).toBe(1);
    expect(around(buttons(/^pause$/i)[0]!)).toMatch(/Title 2/);
    buttons(/^pause$/i)[0]!.click();
    expect(pauses).toBe(2);
    playingKey = undefined; viewChanged();
    expect(buttons(/^pause$/i).length).toBe(0);
    // Play on a card the view has confirmed is a plain play, not a pause.
    playingKey = "a2"; viewChanged();
    buttons(/^play$/i)[0]!.click();
    await waitFor(() => expect(plays.length).toBe(2));
    expect(plays[1]![0]).toMatchObject({ key: "a1" });
    handle.stop();
    playingKey = "a1"; viewChanged();
  });

describe("015: Local", () => {
  it("the local model's reason reads as written, and Local is offered only in the development build", () => {
    expect(reasonText({ form: "local", text: "you own 2 from this band" })).toBe("you own 2 from this band");
    expect(whatOptions(true).map((o) => o.value)).toEqual(["albums", "labels", "fans", "local"]);
    expect(whatOptions(false).map((o) => o.value)).toEqual(["albums", "labels", "fans"]);
  });
});

describe("010: the tab", () => {
  // The same world as above, in short: the fixture feed, the stored result, fake deps.
  const setup = async (over: { releases?: unknown[]; fans?: unknown[]; graph?: object; newToMe?: unknown[]; bandStatus?: { lastAt: number | null; oldestAt: number | null; today: number; capped: boolean } } = {}) => {
    const rec = result(3, 1) as unknown as { releases: unknown[]; fans: unknown[]; graph: object; v: number };
    await fakeBrowser.storage.local.set({ "recommend:result:9": { ...rec, v: 3, ...(over.graph ? { graph: { ...rec.graph, ...over.graph } } : {}), ...(over.releases ? { releases: over.releases } : {}), ...(over.fans ? { fans: over.fans } : {}), ...(over.newToMe ? { newToMe: over.newToMe } : {}) } });
    (deps as RecommendDeps & { bandStatus?: () => Promise<{ lastAt: number | null; oldestAt: number | null; today: number; capped: boolean }> }).bandStatus = async () => over.bandStatus ?? { lastAt: null, oldestAt: null, today: 0, capped: false };
    handle = startRecommend(deps);
    await waitFor(() => expect(host()).not.toBeNull());
    return handle;
  };
  const item = (n: number, over: object = {}) => ({ type: "a", id: n, bandId: 10 + n, artId: 100 + n, title: `Title ${n}`, artist: "Arc", supporters: 20, ...over });
  it("a card's numbers are never ones the page contradicts: no \"0 supporters\", and never fewer supporters than the fans who bought it (the live pass, 2026-11-19)", async () => {
    await setup({ releases: [
      { key: "a1", score: 1, neighbours: 0, shared: 0, item: item(1, { supporters: 0 }), bandId: 11, reason: { form: "local", text: "you own 10 from this band" } },
      { key: "a2", score: 0.9, neighbours: 86, shared: 1, item: item(2, { supporters: 68 }), bandId: 12, reason: { form: "walk", fans: 86 } },
      { key: "a3", score: 0.8, neighbours: 1, shared: 1, item: item(3, { supporters: 5 }), bandId: 13, reason: { form: "band", name: "Hyperdub", fans: 40 } },
    ] });
    const text = root().textContent ?? "";
    expect(text).not.toContain("0 supporters");
    expect(text).toContain("You own 10 from this band");                 // with no count before it, the reason leads
    expect(text).toContain("86 supporters"); expect(text).not.toContain("68 supporters");
    expect(text).toContain("5 supporters");                              // a band reason's fans bought from the band, not this release
  });
  it("only fans who bought this very release raise its count: a label's, or tags, or a list with no reason of its own beyond its fans, each read as they are", async () => {
    await setup({ releases: [
      { key: "a1", score: 1, neighbours: 1, shared: 1, item: item(1, { supporters: 7 }), bandId: 11, reason: { form: "label", name: "Sacred Bones Records", fans: 300 } },
      { key: "a2", score: 0.9, neighbours: 0, shared: 0, item: item(2, { supporters: 9 }), bandId: 12, reason: { form: "tags", items: 400 } },
      { key: "a3", score: 0.8, neighbours: 31, shared: 3, item: item(3, { supporters: 4 }) },
    ] });
    const text = root().textContent ?? "";
    expect(text).toContain("7 supporters"); expect(text).not.toContain("300 supporters"); expect(text).not.toContain("400 supporters");
    expect(text).toContain("31 supporters");                             // no reason form: the card's fans own it, so they are supporters
  });
  it("the first cards on screen ask for their details ahead of whatever is already queued (the live pass, 2026-11-19)", async () => {
    await setup({ releases: Array.from({ length: 6 }, (_, k) => ({ key: `a${k + 1}`, score: 1 - k / 10, neighbours: 1, shared: 1, item: item(k + 1), bandId: 11 + k })) });
    await waitFor(() => expect(releasesAsked.length).toBeGreaterThanOrEqual(6));
    expect(releasesAsked.slice(0, 6).map((c) => Boolean((c as { first?: boolean }).first))).toEqual([true, true, true, false, false, false]);
  });
  it("T1: the reason reads by source and the story line follows it; a tags-only card carries no supporters note; a v1 reason still reads (AC-7)", async () => {
    await setup({ releases: [
      { key: "a1", score: 1, neighbours: 1, shared: 1, item: item(1), bandId: 11, reason: { form: "band", name: "Hyperdub", fans: 4 } },
      { key: "a2", score: 0.9, neighbours: 1, shared: 1, item: item(2), bandId: 12, reason: { form: "label", name: "Sacred Bones Records", fans: 1 } },
      { key: "a3", score: 0.8, neighbours: 1, shared: 1, item: item(3), bandId: 13, reason: { form: "walk", fans: 3 } },
      { key: "a4", score: 0.7, neighbours: 0, shared: 0, item: item(4), bandId: 14, reason: { form: "tags", items: 12 } },
      { key: "a5", score: 0.6, neighbours: 2, shared: 3, item: item(5), bandId: 15, reason: { form: "band", name: "Own Band", fans: 0 } },
      { key: "a6", score: 0.5, neighbours: 2, shared: 3, item: item(6) },
    ] });
    const text = root().textContent ?? "";
    expect(text).toContain("more from Hyperdub · 4 fans like you buy from them");
    expect(text).toContain("on Sacred Bones Records · 1 fan like you buys from it");
    expect(text).toContain("3 fans like you");
    expect(text).toContain("Shares tags with 12 of yours"); // a tags-only card has no count before the reason, so it leads with a capital
    expect(text).toContain("More from Own Band"); // no fan count before it, so it leads with a capital, like the tags line
    expect(text).toContain("2 fans who own 3 of yours");
    const cards = [...root().querySelectorAll("section > div")];
    const tagCard = cards.find((c) => c.textContent?.includes("Title 4"))!;
    expect(tagCard.textContent).toContain("Close to what you buy.");
    expect(tagCard.textContent).not.toContain("supporters");
    expect(tagCard.textContent).not.toContain("supported by");
    expect(cards.find((c) => c.textContent?.includes("Title 1"))!.textContent).toContain("Fans like you bought this.");
    expect(cards.find((c) => c.textContent?.includes("Title 5"))!.textContent).toContain("Close to what you buy."); // no fan behind it: the story line must not claim one (UX review 2026-09-15)
    // The name is text, never a link, never in an attribute (009 AC-18).
    const reasonEl = [...root().querySelectorAll("span")].find((e) => e.textContent === "more from Hyperdub · 4 fans like you buy from them");
    expect(reasonEl).toBeTruthy(); expect(reasonEl!.closest("a")).toBeNull(); expect(reasonEl!.hasAttribute("title")).toBe(false);
  });
  it("2026-09-15: the New to me filter hides releases from bands the person buys from or follows, counts the rest, and persists", async () => {
    // Dated by the real clock: the summary cache is six hours, and the fixture's NOW is a year back.
    await fakeBrowser.storage.local.set({ "collection:9": { writtenAt: Date.now(), owned: ["a9"], wishlisted: [], following: [], purchasedAt: {}, bandIds: { a9: 11 } } });
    bandFollows.set(12, true);
    await setup({ releases: [
      { key: "a1", score: 1, neighbours: 1, shared: 1, item: item(1), bandId: 11, reason: { form: "band", name: "Own", fans: 0 } },
      { key: "a2", score: 0.9, neighbours: 1, shared: 1, item: item(2), bandId: 12, reason: { form: "band", name: "Followed", fans: 2 } },
      { key: "a3", score: 0.8, neighbours: 1, shared: 1, item: item(3), bandId: 13, reason: { form: "walk", fans: 3 } },
    ] });
    // The count settles once the collection summary (the person's bands) has been read.
    await waitFor(() => expect(handle!.rail().filters.find((f) => f.id === "newToMe")).toMatchObject({ label: "New to me", count: 1, on: false }));
    handle!.rail().onFilter("newToMe", true);
    await waitFor(() => expect(root().textContent).not.toContain("Title 1"));
    expect(root().textContent).not.toContain("Title 2");
    expect(root().textContent).toContain("Title 3");
    expect((await fakeBrowser.storage.local.get("recommend:ui:9"))["recommend:ui:9"]).toMatchObject({ newToMe: true });
  });
  it("014 AC-8: with Albums, New to me draws the Build's own walk list (still hiding followed bands), counts what it draws, and its plays carry newtome@014; off, the Albums list again", async () => {
    await fakeBrowser.storage.local.set({ "collection:9": { writtenAt: Date.now(), owned: ["a9"], wishlisted: [], following: [], purchasedAt: {}, bandIds: { a9: 11 } } });
    bandFollows.set(16, true);
    cached.set("a5", { key: "a5", type: "a", id: 5, albumId: 5, bandId: 15, title: "Title 5", artist: "Arc", trackCount: 1, tracks: [{ id: 505, title: "Five", duration: 100, num: 1 }], artId: 105, label: "", releaseDate: 0, purchasable: true });
    await setup({ releases: [
      { key: "a1", score: 1, neighbours: 1, shared: 1, item: item(1), reason: { form: "walk", fans: 1 } },
      { key: "a3", score: 0.8, neighbours: 1, shared: 1, item: item(3), reason: { form: "walk", fans: 3 } },
    ], newToMe: [
      { key: "a5", score: 0.3, neighbours: 4, shared: 0, item: item(5), reason: { form: "walk", fans: 4 } },
      { key: "a6", score: 0.2, neighbours: 2, shared: 0, item: item(6), reason: { form: "walk", fans: 2 } },
      { key: "a4", score: 0.1, neighbours: 2, shared: 0, item: item(4), reason: { form: "walk", fans: 2 } },
    ] });
    await waitFor(() => expect(handle!.rail().filters.find((f) => f.id === "newToMe")).toMatchObject({ count: 2 }));
    handle!.rail().onFilter("newToMe", true);
    await waitFor(() => expect(text()).toContain("Title 5"));
    expect(text()).not.toContain("Title 1");
    expect(text()).not.toContain("Title 6");
    expect(text().indexOf("Title 5")).toBeLessThan(text().indexOf("Title 4"));
    await waitFor(() => expect(text()).toContain("Five"));
    buttons(/^play$/i)[0]!.click();
    await waitFor(() => expect(plays.length).toBe(1));
    expect(plays[0]![2]).toBe("newtome@014");
    handle!.rail().onFilter("newToMe", false);
    await waitFor(() => expect(text()).toContain("Title 1"));
  });
  it("014 AC-8: a record from before 014 has no New to me list: the chip filters the Albums list as before", async () => {
    await setup({ releases: [{ key: "a3", score: 0.8, neighbours: 1, shared: 1, item: item(3), reason: { form: "walk", fans: 3 } }] });
    handle!.rail().onFilter("newToMe", true);
    await waitFor(() => expect(text()).toContain("Title 3"));
  });
  it("014 AC-10: an album card plays from its lead track: most fans' own buys, then the featured track, then track 1; owned and unplayable tracks never lead; a start past track 1 is said aloud", async () => {
    const tracks = [{ id: 701, title: "A", duration: 100, num: 1 }, { id: 702, title: "B", duration: 100, num: 2 }, { id: 703, title: "C", duration: 100, num: 3 }, { id: 704, title: "D", duration: 100, num: 4, streamable: false as const }, { id: 705, title: "E", duration: 100, num: 5 }];
    cached.set("a1", { key: "a1", type: "a", id: 1, albumId: 1, bandId: 11, title: "Title 1", artist: "Arc", trackCount: 4, tracks, artId: 101, label: "", releaseDate: 0, purchasable: true, featuredTrackId: 702 } as never);
    await fakeBrowser.storage.local.set({ "collection:9": { writtenAt: Date.now(), owned: ["t703"], wishlisted: [], following: [], purchasedAt: {} } });
    await setup({ releases: [{ key: "a1", score: 1, neighbours: 1, shared: 1, item: item(1), reason: { form: "walk", fans: 1 }, trackBuyers: [[704, 9], [703, 5], [705, 1]] }] });
    await waitFor(() => expect(buttons(/^play$/i).length).toBeGreaterThan(0));
    // 704 has the most buyers but does not stream; 703 is owned: 705 is the one left with a buyer, ahead of the featured 702.
    buttons(/^play$/i)[0]!.click();
    await waitFor(() => expect(plays.length).toBe(1));
    expect(plays[0]![0]).toMatchObject({ key: "a1", featuredTrackId: 705 });
    // Said once the player reports the track it actually started on.
    expect(announced).not.toContain("Starting on track 5");
    playingKey = "a1"; playingTrack = 705; viewChanged();
    await waitFor(() => expect(announced).toContain("Starting on track 5"));
  });
  it("014 AC-10: with no buyers the featured track leads, and the start is said aloud; a featured id not on the album is ignored", async () => {
    const tracks = [{ id: 701, title: "A", duration: 100, num: 1 }, { id: 702, title: "B", duration: 100, num: 2 }];
    cached.set("a1", { key: "a1", type: "a", id: 1, albumId: 1, bandId: 11, title: "Title 1", artist: "Arc", trackCount: 2, tracks, artId: 101, label: "", releaseDate: 0, purchasable: true, featuredTrackId: 702 } as never);
    cached.set("a2", { key: "a2", type: "a", id: 2, albumId: 2, bandId: 12, title: "Title 2", artist: "Arc", trackCount: 2, tracks: [{ id: 801, title: "A", duration: 100, num: 1 }, { id: 802, title: "B", duration: 100, num: 2 }], artId: 102, label: "", releaseDate: 0, purchasable: true, featuredTrackId: 999 } as never);
    await setup({ releases: [{ key: "a1", score: 1, neighbours: 1, shared: 1, item: item(1), reason: { form: "walk", fans: 1 } }, { key: "a2", score: 0.5, neighbours: 1, shared: 1, item: item(2), reason: { form: "walk", fans: 1 } }], fans: [] });
    await waitFor(() => expect(buttons(/^play$/i).length).toBe(2));
    buttons(/^play$/i)[0]!.click();
    await waitFor(() => expect(plays.length).toBe(1));
    expect(plays[0]![0]).toMatchObject({ key: "a1", featuredTrackId: 702 });
    playingKey = "a1"; playingTrack = 702; viewChanged();
    await waitFor(() => expect(announced).toContain("Starting on track 2"));
    expect(plays[0]![1].find((c) => c.key === "a2")).toMatchObject({ featuredTrackId: 801 });
  });
  it("014 review: the announcement follows the track the player actually started on, and a resume of a paused card says nothing", async () => {
    const tracks = [{ id: 701, title: "A", duration: 100, num: 1 }, { id: 702, title: "B", duration: 100, num: 2 }];
    cached.set("a1", { key: "a1", type: "a", id: 1, albumId: 1, bandId: 11, title: "Title 1", artist: "Arc", trackCount: 2, tracks, artId: 101, label: "", releaseDate: 0, purchasable: true, featuredTrackId: 702 } as never);
    await setup({ releases: [{ key: "a1", score: 1, neighbours: 1, shared: 1, item: item(1), reason: { form: "walk", fans: 1 } }], fans: [] });
    await waitFor(() => expect(buttons(/^play$/i).length).toBe(1));
    // The fresh release call named another track than the cache: the player started on track 1, nothing is said.
    buttons(/^play$/i)[0]!.click();
    playingKey = "a1"; playingTrack = 701; viewChanged();
    await waitFor(() => expect(plays.length).toBe(1));
    await new Promise((r) => setTimeout(r, 30));
    expect(announced.some((a) => a.startsWith("Starting on track"))).toBe(false);
    // Paused on track 2 (played from its row), then the card's Play: a resume, not a start.
    playingKey = undefined; viewChanged();
    (deps as RecommendDeps).current = () => ({ storyKey: "a1", trackId: 702, albumId: 1 });
    handle!.stop(); handle = startRecommend(deps);
    await waitFor(() => expect(buttons(/^play$/i).length).toBe(1));
    buttons(/^play$/i)[0]!.click();
    await waitFor(() => expect(plays.length).toBe(2));
    playingKey = "a1"; playingTrack = 702; viewChanged();
    await new Promise((r) => setTimeout(r, 30));
    expect(announced.some((a) => a.startsWith("Starting on track"))).toBe(false);
  });
  it("014 review: Play on a card the per-visit release cap left unasked says the cap, not \"Loading the tracks\"", async () => {
    await setup({ releases: Array.from({ length: 140 }, (_, i) => rel(i + 1)), fans: [] });
    for (let k = 0; k < 6; k++) { sentinelCb!(); await new Promise((r) => setTimeout(r, 10)); }
    await waitFor(() => expect(releasesAsked.length).toBe(120));
    const plays140 = buttons(/^play$/i);
    plays140[plays140.length - 1]!.click();
    expect(announced).toContain("Bandpass has asked Bandcamp for as many releases as it will this visit");
    expect(announced).not.toContain("Loading the tracks");
  });
  it("2026-10-19: Play on a card whose release has not landed plays it once it lands (Local's cards start from ids alone)", async () => {
    let relCb: (() => void) | null = null;
    deps.onReleasesChanged = (cb) => { relCb = cb; return () => { relCb = null; }; };
    await setup({ releases: [rel(7)], fans: [] });
    await waitFor(() => expect(buttons(/^play$/i).length).toBe(1));
    buttons(/^play$/i)[0]!.click();
    expect(announced).toContain("Loading the tracks");
    expect(plays.length).toBe(0);
    cached.set("a7", { key: "a7", type: "a", id: 7, albumId: 7, bandId: 17, title: "Title 7", artist: "Arc", trackCount: 1, tracks: [{ id: 707, title: "Seven", duration: 100, num: 1 }], artId: 107, label: "", releaseDate: 0, purchasable: true });
    relCb!();
    await waitFor(() => expect(plays.length).toBe(1));
    expect(plays[0]![0].key).toBe("a7");
  });
  it("014 AC-3: each drawn release card is sent once with its position, time, origin and the Build's time; the next page sends the next cards", async () => {
    const sent: unknown[][] = [];
    (deps as RecommendDeps).impressions = (rows) => { sent.push(...rows); };
    await setup({ releases: Array.from({ length: 30 }, (_, i) => rel(i + 1)), fans: [] });
    await waitFor(() => expect(sent.length).toBe(20));
    const built = NOW - 7_200_000;
    expect(sent[0]).toEqual(["a1", 0, NOW, `albums@${MODEL_VERSION}`, built]);
    expect(sent[19]).toEqual(["a20", 19, NOW, `albums@${MODEL_VERSION}`, built]);
    handle!.rail().onFilter("albumsOnly", true);
    await new Promise((r) => setTimeout(r, 50));
    expect(sent.length).toBe(20);
    sentinelCb!();
    await waitFor(() => expect(sent.length).toBe(30));
    expect(sent[29]).toEqual(["a30", 29, NOW, `albums@${MODEL_VERSION}`, built]);
  });
  it("live check 2026-11-19: over the server's list the receipt does not say the list was made in this browser", async () => {
    const rec = result();
    await fakeBrowser.storage.local.set({ "recommend:result:9": { ...rec, settings: { ...rec.settings, what: "local" }, note: "Built on the server, 19 Nov" } });
    handle = startRecommend(deps);
    await waitFor(() => expect(handle!.rail().receipt).not.toBeNull());
    expect(handle.rail().receipt!.message).toBe("Built on the Bandpass server from purchases fans have made public on Bandcamp, yours among them. Your Bandcamp sign-in never leaves this browser.");
    expect(handle.rail().receipt!.message).not.toContain("in your browser");
  });
  it("live pass 2026-11-19: a running build names its step and counts it in the rail", async () => {
    handle = startRecommend(deps);
    await waitFor(() => expect(handle!.rail().recsActive).toBe(true));
    states.forEach((cb) => cb({ type: "generateState", state: "running", progress: { done: 0, of: 3 } }));
    await waitFor(() => expect(handle!.rail().recs!.step).toBe("Reading what Bandpass holds · 1 of 3"));
    states.forEach((cb) => cb({ type: "generateState", state: "running", progress: { done: 1, of: 3 } }));
    await waitFor(() => expect(handle!.rail().recs!.step).toBe("Ranking · 2 of 3"));
    expect(handle.rail().scanning).toEqual({ label: "Ranking", done: 1, of: 3 });
    states.forEach((cb) => cb({ type: "generateState", state: "running", progress: { done: 2, of: 3 } }));
    await waitFor(() => expect(handle!.rail().recs!.step).toBe("Saving the list · 3 of 3"));
  });
  it("live pass 2026-11-19: a Fans list has no Unheard only and no chips (they read 0 and did nothing there); an albums list keeps them", async () => {
    const rec = result(0, 3);
    await fakeBrowser.storage.local.set({ "recommend:result:9": { ...rec, settings: { ...rec.settings, what: "fans" } } });
    handle = startRecommend(deps);
    await waitFor(() => expect(host()).not.toBeNull());
    await waitFor(() => expect(handle!.rail().recsActive).toBe(true));
    expect(handle.rail().filters).toEqual([]); expect(handle.rail().onNewOnly).toBeUndefined();
    handle.stop();
    await fakeBrowser.storage.local.set({ "recommend:result:9": result() });
    handle = startRecommend(deps);
    await waitFor(() => expect(handle!.rail().filters.length).toBe(3));
    expect(handle.rail().onNewOnly).toBeDefined();
  });
  it("T2: a fan's line counts your labels and bands they buy from, a zero term dropped, the collection size after; 009's line stands without them", async () => {
    await setup({ fans: [
      { fanId: 2_000_001, slug: "fantwo", score: 0.3, shared: 5, total: 3918, unowned: 4, items: [], labels: 6, bands: 14 },
      { fanId: 2_000_002, slug: "fanthree", score: 0.2, shared: 2, total: 40, unowned: 1, items: [], labels: 0, bands: 3 },
      { fanId: 2_000_003, slug: "fanfour", score: 0.1, shared: 2, total: 40, unowned: 1, items: [] },
    ] });
    const text = root().textContent ?? "";
    expect(text).toContain("buys from 6 of your labels and 14 of your artists · 5 in common · 3,918 items");
    expect(text).toContain("buys from 3 of your artists · 2 in common · 40 items");
    expect(text).toContain("owns 2 of yours · 40 items");
  });
  it("2026-09-15: a fan card lists their purchases, a row plays the run from that item, Load 20 more pages with the cursor at the page's own size and appends, and the line counts artists and what is in common", async () => {
    const more: Array<[number, string | null]> = [];
    const pick = (i: number) => ({ key: `a${700 + i}`, type: "a" as const, id: 700 + i, bandId: 1, artId: 1, title: `Pick ${i}`, artist: "X" });
    // The first ask has no cursor and answers the page the record already knows plus its token; the token's page brings five new and no more.
    (deps as RecommendDeps & { fanPage?: (fanId: number, cursor: string | null) => Promise<{ items: Array<ReturnType<typeof pick>>; token: string | null; more: boolean } | null> }).fanPage = async (fanId, cursor) => { more.push([fanId, cursor]); return cursor === null ? { items: Array.from({ length: 20 }, (_, i) => pick(i)), token: "tok1", more: true } : { items: Array.from({ length: 5 }, (_, i) => pick(20 + i)), token: "tok2", more: false }; };
    await setup({ fans: [{ fanId: 2_000_001, slug: "fantwo", score: 0.3, shared: 5, total: 3918, unowned: 4, labels: 6, bands: 14, items: Array.from({ length: 20 }, (_, i) => ({ ...pick(i), type: i === 1 ? "t" : "a" })) }] });
    expect(root().textContent).toContain("buys from 6 of your labels and 14 of your artists · 5 in common · 3,918 items");
    const rows = () => [...root().querySelectorAll("button[aria-label^='Play Pick']")];
    expect(rows().length).toBe(20);
    expect(rows()[0]!.getAttribute("aria-label")).toBe("Play Pick 0 by X, album"); expect(rows()[1]!.getAttribute("aria-label")).toBe("Play Pick 1 by X");
    (rows()[2] as HTMLElement).click();
    await waitFor(() => expect(plays.length).toBe(1));
    expect(plays[0]![0].key).toBe("a702"); expect(plays[0]![1].map((c) => c.key).slice(0, 3)).toEqual(["a700", "a701", "a702"]);
    (buttons(/^Load 20 more$/)[0] as HTMLElement).click();
    await waitFor(() => expect(rows().length).toBe(25));
    expect(more).toEqual([[2_000_001, null], [2_000_001, "tok1"]]); // the known page once, then its token; never more than two calls a press
    expect(buttons(/^Load 20 more$/).length).toBe(0); // the page said there is no more
    playingKey = "a722"; viewChanged();
    await waitFor(() => expect(root().querySelector("button[aria-label='Pause']")).not.toBeNull()); // the card's own control follows a loaded row too
  });
  it("2026-09-15 evening: a fan row's heart wishlists that item and its cart adds it at the minimum, asking for the release first when the price is unknown", async () => {
    let relCb: (() => void) | null = null;
    deps.onReleasesChanged = (cb) => { relCb = cb; return () => { relCb = null; }; };
    cached.set("a701", { key: "a701", type: "a", id: 701, albumId: 701, bandId: 1, title: "Pick 1", artist: "X", trackCount: 1, tracks: [{ id: 7011, title: "P", duration: 100, num: 1 }], artId: 1, label: "", releaseDate: 0, purchasable: true, price: 5, currency: "EUR" } as never);
    cached.set("a703", { key: "a703", type: "a", id: 703, albumId: 703, bandId: 1, title: "Pick 3", artist: "X", trackCount: 1, tracks: [{ id: 7031, title: "P", duration: 100, num: 1 }], artId: 1, label: "", releaseDate: 0, purchasable: true } as never); // known, no price
    cached.set("a704", { key: "a704", type: "a", id: 704, albumId: 704, bandId: 1, title: "Pick 4", artist: "X", trackCount: 1, tracks: [{ id: 7041, title: "P", duration: 100, num: 1 }], artId: 1, label: "", releaseDate: 0, purchasable: true, price: 0, currency: "EUR" } as never); // a zero minimum
    await fakeBrowser.storage.local.set({ "collection:9": { writtenAt: Date.now(), owned: ["a700"], wishlisted: [], following: [], purchasedAt: {} } }); // by the real clock: the fixture's NOW is past the cache's window
    await setup({ fans: [{ fanId: 2_000_001, slug: "fantwo", score: 0.3, shared: 5, total: 40, unowned: 4, labels: 0, bands: 3, items: Array.from({ length: 5 }, (_, i) => ({ key: `a${700 + i}`, type: "a", id: 700 + i, bandId: 1, artId: 1, title: `Pick ${i}`, artist: "X" })) }] });
    // An owned item: the cart is there, disabled; the owned glyph on the row (2026-09-15 night). A known release without a price the same (UX review).
    expect(buttons(/^Pick 3 can't be added to cart$/)[0]!.getAttribute("aria-disabled")).toBe("true");
    expect(buttons(/^Pick 4 can't be added to cart$/)[0]!.getAttribute("aria-disabled")).toBe("true"); // a zero minimum (2026-10-08): Bandcamp hands it out as a download and refuses a $0 cart line
    await waitFor(() => expect(buttons(/^Pick 0 can't be added to cart$/)[0]!.getAttribute("aria-disabled")).toBe("true")); // the collection lands after the mount
    expect(root().querySelectorAll("[aria-label='You own this']").length).toBe(1);
    (buttons(/^Add Pick 0 to your wishlist$/)[0] as HTMLElement).click();
    await waitFor(() => expect(buttons(/^Pick 0 is in your wishlist$/).length).toBe(1));
    expect(wishes).toEqual([[{ fanId: 9, itemId: 700, itemType: "a", bandId: 1 }, true]]);
    // The price is known: one press adds at the minimum.
    (buttons(/^Add Pick 1 to cart$/)[0] as HTMLElement).click();
    await waitFor(() => expect(carted.length).toBe(1));
    expect(carted[0]).toMatchObject({ key: "a701", itemType: "a", itemId: 701, bandId: 1, unitPrice: 5, currency: "EUR" });
    // Unknown: the release is asked, the row waits, and the add follows the landing.
    (buttons(/^Add Pick 2 to cart$/)[0] as HTMLElement).click();
    await waitFor(() => expect(releasesAsked).toContainEqual({ type: "a", tralbumId: 702, bandId: 1 }));
    expect(buttons(/^Add Pick 2 to cart$/)[0]!.getAttribute("aria-busy")).toBe("true");
    cached.set("a702", { ...cached.get("a701")!, key: "a702", id: 702, albumId: 702, title: "Pick 2", price: 3 } as never);
    relCb!();
    await waitFor(() => expect(carted.length).toBe(2));
    expect(carted[1]).toMatchObject({ key: "a702", itemId: 702, unitPrice: 3 });
  });
  it("T3: the status row counts bands and labels, and the bands line reads the last call, the first-run state or the cap (AC-13)", async () => {
    // The bands held come from the worker's counts read; the labels from the last build's record.
    deps.client = { ...deps.client, read: async () => ({ type: "graph", requestId: 1, counts: { fans: 1_240, items: 9_800, bands: 412 } }) };
    const h = await setup({ graph: { bands: 412, labels: 96 }, bandStatus: { lastAt: NOW - 7_200_000, oldestAt: NOW - 8_000_000, today: 12, capped: false } });
    await waitFor(() => expect(slice0(h).recs?.bandsLine).toBe("Bands last asked 2 h ago"));
    expect(slice0(h).recs?.graph).toMatchObject({ bands: 412, labels: 96 });
    handle!.stop();
    const h2 = await setup({ bandStatus: { lastAt: null, oldestAt: null, today: 0, capped: false } });
    await waitFor(() => expect(slice0(h2).recs?.bandsLine).toBe("No band asked yet · reasons improve after the next pass"));
    handle!.stop();
    const h3 = await setup({ bandStatus: { lastAt: NOW - 60_000, oldestAt: NOW - 23 * 3_600_000 - 1_800_000, today: 300, capped: true } });
    await waitFor(() => expect(slice0(h3).recs?.bandsLine).toBe("Band limit reached for today · resumes in 1 h")); // the window frees when its oldest call ages out
  });
});

  describe("019 Like this", () => {
    const likeRecord = () => ({ v: 1, builtAt: NOW - 60_000, seed: { kind: "release", key: "a1", bandId: 11, title: "Untrue", artist: "Burial" }, graph: { fans: 40, items: 900 }, releases: [51, 52, 53].map((n) => ({ ...rel(n), shared: 0, reason: { form: "walk", fans: 4 } })) });
    let likeStates: Array<(s: { type: "likeState"; state: "running" | "done" | "failed" | "cancelled" | "refused"; reason?: string; seed?: string }) => void>;
    const liked: unknown[] = []; const lookups: unknown[] = []; const reads: unknown[] = [];
    let lookupAnswer: unknown;
    beforeEach(async () => {
      likeStates = []; liked.length = 0; lookups.length = 0; reads.length = 0;
      lookupAnswer = { ok: true, value: { kind: "release", key: "a7", bandId: 3, title: "Seven", artist: "Band" } };
      deps.client = { ...deps.client, like: (fanId, like) => { liked.push([fanId, like]); }, cancelLike: () => undefined, onLikeState: (cb) => { likeStates.push(cb); return () => undefined; } };
      deps.like = { lookup: async (link) => { lookups.push(link); return lookupAnswer as never; }, read: async (seed, o) => { reads.push(seed); o.report(6, 20); return { stopped: "done", calls: 7 }; } };
      await fakeBrowser.storage.local.set({ "recommend:like:9": likeRecord(), "recommend:ui:9": { tab: "like", unheard: false, purchasable: false, albumsOnly: false } });
    });
    it("draws the stored Like list in deep blue under the third tab, with the seed line; one block, the story list hidden once and restored once across the tabs", async () => {
      handle = startRecommend(deps);
      await waitFor(() => expect(text()).toContain("Title 51"));
      const r = slice0(handle);
      expect(r.tabs).toMatchObject({ active: "like", like: true });
      expect(r.recsActive).toBe(true); expect(r.accent).toEqual(LIKE); expect(r.applyLabel).toBe("Find similar");
      expect(r.receipt).toEqual({ message: "Like Untrue by Burial", accent: LIKE });
      expect(r.recs).toBeNull(); expect(r.like).toBeTruthy(); expect(r.filters).toEqual([]);
      expect(text()).toContain("Bought by 3 fans who bought Untrue");
      expect(document.querySelectorAll(BLOCK_HOST_SELECTOR).length).toBe(1); expect(list().style.display).toBe("none");
      r.tabs!.onSwitch("recs");
      await waitFor(() => expect(text()).toContain("Title 1"));
      expect(slice0(handle).accent).toEqual(RECS); expect(document.querySelectorAll(BLOCK_HOST_SELECTOR).length).toBe(1);
      slice0(handle).tabs!.onSwitch("like");
      await waitFor(() => expect(text()).toContain("Title 51"));
      slice0(handle).tabs!.onSwitch("feed");
      await waitFor(() => expect(host()).toBeNull());
      expect(list().style.display).toBe("");
      expect(liked).toEqual([]); expect(lookups).toEqual([]); // opening Like this never builds (Recs rebuilds a stale feed on open, as before)
    });
    it("a card plays as an album run with the Like origin", async () => {
      cached.set("a51", { ...cached.get("a1")!, key: "a51", id: 51, albumId: 51 });
      handle = startRecommend(deps);
      await waitFor(() => expect(text()).toContain("Title 51"));
      buttons(/^play$/i)[0]!.click();
      await waitFor(() => expect(plays.length).toBe(1));
      expect(plays[0]![2]).toBe(`like@${MODEL_VERSION}`);
      expect(plays[0]![1].map((c) => c.key)).toEqual(["a51", "a52", "a53"]);
    });
    it("Find similar: an empty field is aria-disabled; a link that is not a seed says so without a call; a miss, a moved answer and a refusal say theirs; a hit reads, counts, then asks the worker", async () => {
      handle = startRecommend(deps);
      await waitFor(() => expect(text()).toContain("Title 51"));
      expect(slice0(handle).applyDisabled).toBe(true);
      const go = async (draft: string) => { slice0(handle!).like!.onDraft!(draft); slice0(handle!).onApply(); await new Promise((r) => setTimeout(r, 0)); };
      await go("https://bandcamp.com/somefan");
      expect(slice0(handle).like!.status).toBe("Paste a link to an album, a track, an artist or a label.");
      expect(lookups).toEqual([]);
      lookupAnswer = { ok: true, value: null };
      await go("https://band.bandcamp.com/album/seven");
      await waitFor(() => expect(slice0(handle!).like!.status).toBe("Bandcamp's search did not find that page."));
      await go("https://band.bandcamp.com/music");
      await waitFor(() => expect(slice0(handle!).like!.status).toBe("Bandcamp's search did not find that artist. Paste one of their release links."));
      lookupAnswer = { ok: false, failure: { kind: "shape" } };
      await go("https://band.bandcamp.com/album/seven");
      await waitFor(() => expect(slice0(handle!).like!.status).toBe("Bandcamp's search changed; Like this cannot look links up until Bandpass is updated."));
      lookupAnswer = { ok: true, value: { kind: "release", key: "a7", bandId: 3, title: "Seven", artist: "Band" } };
      await go("https://band.bandcamp.com/album/seven");
      await waitFor(() => expect(liked).toEqual([[9, { kind: "release", key: "a7", bandId: 3, title: "Seven", artist: "Band" }]]));
      expect(reads).toEqual([{ kind: "release", key: "a7", bandId: 3, title: "Seven", artist: "Band" }]);
      for (const cb of likeStates) cb({ type: "likeState", state: "running" });
      expect(slice0(handle).like!.status).toBe("Finding similar…");
      expect(slice0(handle).applyDisabled).toBe(true);
      for (const cb of likeStates) cb({ type: "likeState", state: "failed", reason: "empty" });
      expect(slice0(handle).like!.status).toBe("Not enough fans who bought this are in Bandpass's data yet.");
      for (const cb of likeStates) cb({ type: "likeState", state: "refused", reason: "build-running" });
      expect(slice0(handle).like!.status).toBe("A Recs build is running.");
      expect(text()).toContain("Title 51");
    });
    it("2026-11-17: a feed opened from More like this switches to Like this and finds similar to the seed in its fragment, with no search; the fragment stays, naming the tab's list", async () => {
      await fakeBrowser.storage.local.set({ "recommend:ui:9": { tab: "recs", unheard: false, purchasable: false, albumsOnly: false } });
      history.replaceState(null, "", `/fan/feed#bandpass-like=${encodeURIComponent(new URLSearchParams({ k: "t8", b: "3", t: "Eight", a: "Band" }).toString())}`);
      handle = startRecommend(deps);
      const seed = { kind: "release", key: "t8", bandId: 3, title: "Eight", artist: "Band" };
      await waitFor(() => expect(liked).toEqual([[9, seed]]));
      expect(reads).toEqual([seed]); expect(lookups).toEqual([]);
      expect(slice0(handle).tabs).toMatchObject({ active: "like" });
      expect(location.hash).toContain("bandpass-like="); expect(location.pathname).toBe("/fan/feed");
      history.replaceState(null, "", "/fan/feed");
    });
    it("live pass 2026-11-19: leaving Like this for Feed drops the fragment, so the page reloads on the tab chosen and not on Like this", async () => {
      await fakeBrowser.storage.local.set({ "recommend:like:9": [likeRecord()] });
      history.replaceState(null, "", `/fan/feed#bandpass-like=${encodeURIComponent(new URLSearchParams({ k: "a1", b: "11", t: "Untrue", a: "Burial" }).toString())}`);
      handle = startRecommend(deps);
      await waitFor(() => expect(slice0(handle!).tabs).toMatchObject({ active: "like" }));
      slice0(handle).tabs!.onSwitch("feed");
      expect(location.hash).toBe(""); expect(location.pathname).toBe("/fan/feed");
      handle.stop();
      handle = startRecommend(deps);                                                    // the reload
      await waitFor(() => expect(slice0(handle!).tabs).toMatchObject({ active: "feed" }));
      history.replaceState(null, "", "/fan/feed");
    });
    it("2026-11-17: several Like lists; each tab keeps its own seed's list when another tab's lands, and its fragment reopens it with no new search", async () => {
      const other = { ...likeRecord(), builtAt: NOW, seed: { kind: "release", key: "a7", bandId: 3, title: "Seven", artist: "Band" }, releases: [61, 62].map((n) => ({ ...rel(n), shared: 0, reason: { form: "walk", fans: 4 } })) };
      await fakeBrowser.storage.local.set({ "recommend:like:9": [other, likeRecord()] });
      history.replaceState(null, "", `/fan/feed#bandpass-like=${encodeURIComponent(new URLSearchParams({ k: "a1", b: "11", t: "Untrue", a: "Burial" }).toString())}`);
      handle = startRecommend(deps);
      await waitFor(() => expect(text()).toContain("Title 51"));
      expect(slice0(handle).receipt?.message).toBe("Like Untrue by Burial");
      expect(liked).toEqual([]); expect(location.hash).toContain("bandpass-like=");
      // Another tab's list lands first in the store: this tab stays on its own.
      const third = { ...other, seed: { ...other.seed, key: "a9", title: "Nine" } };
      await fakeBrowser.storage.local.set({ "recommend:like:9": [third, other, likeRecord()] });
      await new Promise((r) => setTimeout(r, 10));
      expect(text()).toContain("Title 51"); expect(slice0(handle).receipt?.message).toBe("Like Untrue by Burial");
      handle.stop(); history.replaceState(null, "", "/fan/feed");
      // With no fragment a tab opens on the newest list and keeps it too.
      handle = startRecommend(deps);
      await waitFor(() => expect(slice0(handle!).receipt?.message).toBe("Like Nine by Band"));
      await fakeBrowser.storage.local.set({ "recommend:like:9": [likeRecord(), third, other] });
      await new Promise((r) => setTimeout(r, 10));
      expect(slice0(handle).receipt?.message).toBe("Like Nine by Band");
    });
    it("2026-11-17: a search's list replaces this tab's own and names it in the fragment; Reset forgets only this tab's list", async () => {
      const other = { ...likeRecord(), seed: { kind: "release", key: "a2", bandId: 12, title: "Two", artist: "Other" } };
      await fakeBrowser.storage.local.set({ "recommend:like:9": [likeRecord(), other] });
      handle = startRecommend(deps);
      await waitFor(() => expect(text()).toContain("Title 51"));
      slice0(handle).like!.onDraft!("https://band.bandcamp.com/album/seven"); slice0(handle).onApply();
      await waitFor(() => expect(liked.length).toBe(1));
      const seven = { ...likeRecord(), builtAt: NOW, seed: { kind: "release", key: "a7", bandId: 3, title: "Seven", artist: "Band" } };
      await fakeBrowser.storage.local.set({ "recommend:like:9": [seven, likeRecord(), other] });
      for (const cb of likeStates) cb({ type: "likeState", state: "done" });
      await waitFor(() => expect(slice0(handle!).receipt?.message).toBe("Like Seven by Band"));
      expect(decodeURIComponent(location.hash)).toContain("k=a7");
      slice0(handle).onReset();
      await waitFor(() => expect(text()).toContain("Paste a link to find music like it."));
      await waitFor(async () => expect(((await fakeBrowser.storage.local.get("recommend:like:9"))["recommend:like:9"] as Array<{ seed: { key: string } }>).map((r) => r.seed.key)).toEqual(["a1", "a2"]));
      expect(location.hash).toBe("");
    });
    it("2026-11-17: a card carries More like this to the person's feed, seeded by the card", async () => {
      document.body.insertAdjacentHTML("afterbegin", `<menu-bar page-context="${JSON.stringify({ identity: { fanUsername: "fan" } }).replace(/"/g, "&quot;")}"></menu-bar>`);
      handle = startRecommend(deps);
      await waitFor(() => expect(text()).toContain("Title 51"));
      const link = root().querySelector<HTMLAnchorElement>("a[aria-label='More like Title 51']")!;
      expect(link.target).toBe("_blank");
      expect(decodeURIComponent(link.getAttribute("href")!.split("#bandpass-like=")[1]!)).toContain("k=a51&b=");
    });
    it("the read's count is the footer's scanning line, and Cancel stops it", async () => {
      let release: () => void = () => undefined; let signal: AbortSignal | null = null;
      deps.like!.read = async (_seed, o) => { o.report(6, 20); signal = o.signal; await new Promise<void>((r) => { release = r; }); return { stopped: signal!.aborted ? "cancelled" : "done", calls: 6 }; };
      handle = startRecommend(deps);
      await waitFor(() => expect(text()).toContain("Title 51"));
      slice0(handle).like!.onDraft!("https://band.bandcamp.com/album/seven"); slice0(handle).onApply();
      await waitFor(() => expect(slice0(handle!).scanning).toEqual({ label: "Reading fans who bought it", done: 6, of: 20 }));
      expect(slice0(handle).like!.status).toBe("Reading fans who bought it · 6 of 20");
      slice0(handle).onCancel();
      expect(signal!.aborted).toBe(true);
      release();
      await waitFor(() => expect(liked.length).toBe(1));
    });
    it("review fixes: Reset during a read builds nothing; Cancel is offered while the worker builds; a lost answer frees the tab after five minutes; the seed line names the seed being found; a new draft clears an old error; a failure reads as one", async () => {
      let release: () => void = () => undefined; let reported: (() => void) | null = null;
      const cancels: number[] = [];
      deps.client.cancelLike = () => { cancels.push(1); };
      deps.like!.read = async (_seed, o) => { reported = () => o.report(0, 20); await new Promise<void>((r) => { release = r; }); return { stopped: o.signal.aborted ? "cancelled" : "done", calls: 1 }; };
      handle = startRecommend(deps);
      await waitFor(() => expect(text()).toContain("Title 51"));
      const go = () => { slice0(handle!).like!.onDraft!("https://band.bandcamp.com/album/seven"); slice0(handle!).onApply(); };
      go();
      await waitFor(() => expect(reported).not.toBeNull());
      // Before the read reports its plan there is no count and no Cancel yet; the seed line already names the new seed.
      expect(slice0(handle).scanning).toBeUndefined();
      expect(slice0(handle).receipt?.message).toBe("Finding music like Seven");
      reported!();
      expect(slice0(handle).scanning).toEqual({ label: "Reading fans who bought it", done: 0, of: 20 });
      slice0(handle).onReset();
      release();
      await new Promise((r) => setTimeout(r, 10));
      expect(liked).toEqual([]);
      expect(slice0(handle).like!.status ?? null).toBeNull();
      // A build in flight: Cancel in the footer reaches the worker; Reset does too.
      deps.like!.read = async () => ({ stopped: "done", calls: 0 });
      go();
      await waitFor(() => expect(liked.length).toBe(1));
      expect(slice0(handle).scanning).toEqual({ label: "Finding similar", done: 0, of: 1 });
      slice0(handle).onCancel();
      expect(cancels.length).toBe(1);
      // A lost answer: five minutes later the tab is free again and says so.
      vi.useFakeTimers();
      try {
        for (const cb of likeStates) cb({ type: "likeState", state: "running" });
        vi.advanceTimersByTime(5 * 60_000 + 1);
        expect(slice0(handle).like!.status).toBe("Finding similar failed. The previous list is kept.");
        expect(slice0(handle).like!.tone).toBe("error");
      } finally { vi.useRealTimers(); }
      slice0(handle).like!.onDraft!("https://other.bandcamp.com/album/x");
      expect(slice0(handle).like!.status ?? null).toBeNull();
      expect(slice0(handle).applyDisabled).toBe(false);
    });
    it("live pass 2026-11-10: no Unheard only on this tab; while a first search runs, the page shows its progress and Cancel, and the line above names the search", async () => {
      await fakeBrowser.storage.local.remove("recommend:like:9");
      let release: () => void = () => undefined; let reported: (() => void) | null = null; let signal: AbortSignal | null = null;
      deps.like!.read = async (_seed, o) => { signal = o.signal; reported = () => o.report(6, 20); await new Promise<void>((r) => { release = r; }); return { stopped: "done", calls: 6 }; };
      handle = startRecommend(deps);
      await waitFor(() => expect(text()).toContain("Paste a link to find music like it."));
      expect(slice0(handle).onNewOnly).toBeUndefined();
      slice0(handle).like!.onDraft!("https://band.bandcamp.com/album/seven"); slice0(handle).onApply();
      await waitFor(() => expect(reported).not.toBeNull());
      reported!();
      await waitFor(() => expect(text()).toContain("Reading fans who bought it · 6 of 20"));
      expect(text()).not.toContain("Paste a link to find music like it.");
      expect(slice0(handle).receipt?.message).toBe("Finding music like Seven · 6 of 20");
      buttons(/^cancel$/i)[0]!.click();
      expect(signal!.aborted).toBe(true);
      release();
      await waitFor(() => expect(liked.length).toBe(1));
    });
    describe("020: a connected device asks the server", () => {
      const seed = { kind: "release", key: "a7", bandId: 3, title: "Seven", artist: "Band" };
      const sent: Array<[number, unknown, unknown]> = []; let buyersRead: () => Promise<{ stopped: string; calls: number; keys?: string[]; buyers?: number[]; waitMs?: number }>;
      const LINK = "https://band.bandcamp.com/album/seven";
      const state = (s: "running" | "done" | "failed" | "cancelled" | "refused", reason?: string, of = "a7") => { for (const cb of likeStates) cb({ type: "likeState", state: s, ...(reason ? { reason } : {}), ...(of ? { seed: of } : {}) }); };
      const go = async (draft = LINK) => { slice0(handle!).like!.onDraft!(draft); slice0(handle!).onApply(); await new Promise((r) => setTimeout(r, 0)); };
      const open = async () => { handle = startRecommend(deps); await waitFor(() => expect(text()).toContain("Title 51")); };
      const pressed = async () => { await go(); await waitFor(() => expect(sent.length).toBeGreaterThan(0)); };
      // A list that lands names itself in the address; the next test must not open on it.
      afterEach(() => { history.replaceState(null, "", "/fan/feed"); });
      beforeEach(() => {
        sent.length = 0; buyersRead = async () => ({ stopped: "done", calls: 1, keys: ["a7"], buyers: [5, 6, 7] });
        deps.client = { ...deps.client, like: (fanId, like, o) => { sent.push([fanId, like, o ?? {}]); } };
        deps.like = { ...deps.like!, connected: async () => true, read: async (s, o) => { reads.push([s, o.upTo ?? "fans"]); return (o.upTo === "keys" ? { stopped: "done", calls: 0, keys: ["a7"] } : o.upTo === "buyers" ? await buyersRead() : { stopped: "done", calls: 7 }) as never; } };
      });

      it("a press sends the worker the seed's keys and reads no buyer and no fan page; a device that is not connected reads as 019 does", async () => {
        await open(); await pressed();
        expect(sent).toEqual([[9, seed, { seeds: ["a7"] }]]); expect(reads).toEqual([[seed, "keys"]]);
        expect(slice0(handle!).like!.status).toBe("Finding similar…");
        // The ask cannot be recalled, so nothing offers to: the footer stays Find similar, greyed, with no Cancel in the column either.
        state("running");
        expect(slice0(handle!).scanning).toBeUndefined(); expect(slice0(handle!).applyDisabled).toBe(true); expect(buttons(/^cancel$/i)).toEqual([]);
        state("done");
        sent.length = 0; reads.length = 0; deps.like!.connected = async () => false;      // disconnected: the next press is 019's
        await pressed();
        expect(sent).toEqual([[9, seed, {}]]); expect(reads).toEqual([[seed, "fans"]]);
      });

      it("T12: a thin seed has its buyer list read once and the ids sent in a second ask; the return to Finding similar is not announced", async () => {
        let release: () => void = () => undefined; buyersRead = async () => { await new Promise<void>((r) => { release = r; }); return { stopped: "done", calls: 1, keys: ["a7"], buyers: [5, 6, 7] }; };
        await open();
        state("running", "thin", "a9");                                                   // another tab's press: nothing of it is read here
        expect(reads).toEqual([]); expect(sent).toEqual([]);
        await pressed(); state("running"); state("running", "thin");
        await waitFor(() => expect(reads).toEqual([[seed, "keys"], [seed, "buyers"]]));
        expect(slice0(handle!).like!.status).toBe("This one is new to Bandpass. Reading who bought it…");
        release();
        await waitFor(() => expect(sent.length).toBe(2));
        expect(sent[1]).toEqual([9, seed, { seeds: ["a7"], buyers: [5, 6, 7] }]);
        expect(slice0(handle!).like!.status).toBe("Finding similar…");
        expect(announced.filter((a) => a === "Finding similar…")).toEqual([]);            // the first line and the last, never the way to or back from this one
        expect(announced[0]).toBe("Looking it up…"); expect(announced).toContain("This one is new to Bandpass. Reading who bought it…");
        // Still thin after the read: 019's sentence, and the list that was there stays.
        state("failed", "empty");
        expect(slice0(handle!).like!.status).toBe("Not enough fans who bought this are in Bandpass's data yet.");
        expect(slice0(handle!).like!.action ?? null).toBeNull();
        expect(text()).toContain("Title 51");
      });

      it("T12: a buyer list that could not be read still asks, with none; its own reason is what the person is left with", async () => {
        await open();
        for (const [read, line] of [[{ stopped: "rate-limited", calls: 0, waitMs: 4 * 60_000 }, "Bandcamp asked Bandpass to slow down · resumes in 4 min"], [{ stopped: "changed", calls: 1 }, "Bandcamp's buyer list changed; Like this cannot read who bought this until Bandpass is updated."], [{ stopped: "band-cap", calls: 0 }, "Band limit reached for today · asking with what Bandpass has"]] as const) {
          sent.length = 0; buyersRead = async () => read;
          await pressed(); state("running", "thin");
          await waitFor(() => expect(sent.length).toBe(2));
          expect(sent[1]).toEqual([9, seed, { seeds: ["a7"], buyers: [] }]);
          expect(slice0(handle!).like!.status).toBe(line);
          announced.length = 0;
          state("failed", "empty");
          expect(slice0(handle!).like!.status).toBe(line); expect(slice0(handle!).like!.tone).toBe("error");
          expect(announced).toEqual([]);                                                  // said once, at the read; not again as the last line
        }
      });

      it("host-page review: another tab's ask is not this tab's. Its thin reads nothing here, its failure and its list leave this press running", async () => {
        await open(); await pressed(); state("running");
        state("running", "thin", "a9");
        await new Promise((r) => setTimeout(r, 10));
        expect(reads).toEqual([[seed, "keys"]]); expect(sent.length).toBe(1);             // no buyer list read for a seed the server did not call thin
        state("failed", "server-away", "a9");
        expect(slice0(handle!).like!.status).toBe("Finding similar…"); expect(slice0(handle!).like!.action ?? null).toBeNull();
        expect(slice0(handle!).applyDisabled).toBe(true);                                // still this tab's press
        state("done", undefined, "a9");
        expect(slice0(handle!).applyDisabled).toBe(true); expect(slice0(handle!).like!.status).toBe("Finding similar…");
        expect(announced).not.toContain("Found similar music");
        state("running", "thin");                                                        // this tab's own
        await waitFor(() => expect(sent.length).toBe(2));
        // A tab with no press of its own shows nothing of another tab's failure.
        state("failed", "empty"); state("failed", "too-many", "a9");
        expect(slice0(handle!).like!.status).toBe("Not enough fans who bought this are in Bandpass's data yet.");
      });

      it("host-page review: a refused token asks nothing, of Bandcamp or the server, and still offers the browser; the build guard reads the connection before the lookup", async () => {
        await open();
        deps.like!.connected = async () => "refused" as const;
        await go();
        await waitFor(() => expect(slice0(handle!).like!.status).toBe("This device is no longer connected. Check Sync on the options page."));
        expect(reads).toEqual([]); expect(sent).toEqual([]); expect(slice0(handle!).like!.action?.label).toBe("Use this browser instead");
        slice0(handle!).like!.action!.onPress();
        expect(sent).toEqual([[9, seed, { source: "browser" }]]);
        state("failed", "empty", "");
        // Connected at load, disconnected since, a Recs build running: refused before a single search call.
        deps.like!.connected = async () => false; lookups.length = 0;
        for (const cb of states) cb({ type: "generateState", state: "running" });
        slice0(handle!).like!.onDraft!(LINK); slice0(handle!).onApply();
        await waitFor(() => expect(slice0(handle!).like!.status).toBe("A Recs build is running."));
        expect(lookups).toEqual([]);
      });

      it("a seed with nothing to ask by says why and sends nothing", async () => {
        await open();
        const none = async (r: object, line: string) => { deps.like!.read = async () => r as never; await go(); await waitFor(() => expect(slice0(handle!).like!.status).toBe(line)); expect(sent).toEqual([]); expect(slice0(handle!).applyDisabled).toBe(false); };
        await none({ stopped: "band-cap", calls: 0 }, "Band limit reached for today");
        await none({ stopped: "rate-limited", calls: 0, waitMs: 2 * 60_000 }, "Bandcamp asked Bandpass to slow down · resumes in 2 min");
        await none({ stopped: "done", calls: 1, keys: [] }, "Bandcamp lists no releases for this artist or label. Paste one of their release links.");
        await none({ stopped: "network", calls: 1 }, "Could not look it up. Try again.");
      });

      it("T13: each code draws its own sentence once, with Use this browser instead after it where there is another way", async () => {
        await open();
        const cases: Array<[string, string, boolean]> = [
          ["server-away", "The server did not answer.", true], ["not-connected", "This device is no longer connected. Check Sync on the options page.", true],
          ["too-many", "Too many requests just now. Try again in a minute.", true], ["no-data", "No data yet. The server builds it overnight.", true],
          ["busy", "A Find similar is already running.", false], ["empty", "Not enough fans who bought this are in Bandpass's data yet.", false], ["all-yours", "Everything similar is already yours or hidden.", false],
        ];
        for (const [code, line, button] of cases) {
          announced.length = 0; sent.length = 0;
          await pressed(); state("running"); state("failed", code);
          const like = slice0(handle!).like!;
          expect(like.status, code).toBe(line); expect(like.tone).toBe("error");
          expect(like.action?.label ?? null, code).toBe(button ? "Use this browser instead" : null);
          expect(announced.filter((a) => a === line).length, code).toBe(1);
          expect(slice0(handle!).applyDisabled).toBe(false); expect(text()).toContain("Title 51");   // the tab is free and the list stays
        }
      });

      it("T13: the button runs the browser's own walk for the same seed with no read, replaces the sentence, and is gone", async () => {
        await open(); await pressed(); state("failed", "server-away");
        reads.length = 0; sent.length = 0;
        expect(slice0(handle!).like!.action!.onPress()).toBe(true);
        expect(sent).toEqual([[9, seed, { source: "browser" }]]); expect(reads).toEqual([]);
        expect(slice0(handle!).like!.status).toBe("Using this browser's own data."); expect(slice0(handle!).like!.tone ?? null).toBeNull();
        expect(slice0(handle!).like!.action ?? null).toBeNull();
        state("running", undefined, "");                                                  // the browser's walk names no seed, as 019's
        expect(slice0(handle!).like!.status).toBe("Using this browser's own data.");
        // AC-14: no Cancel for this walk: the footer stays Find similar under the focus the press handed it.
        expect(slice0(handle!).scanning).toBeUndefined(); expect(buttons(/^cancel$/i)).toEqual([]);
        state("failed", "empty", "");
        expect(slice0(handle!).like!.status).toBe("Not enough fans who bought this are in Bandpass's data yet.");
        // Under a Recs build the button says 019's refusal, sends nothing, and stays (the press was not taken).
        await pressed(); state("failed", "no-data"); sent.length = 0;
        for (const cb of states) cb({ type: "generateState", state: "running" });
        expect(slice0(handle!).like!.action!.onPress()).toBe(false);
        expect(sent).toEqual([]); expect(slice0(handle!).like!.status).toBe("A Recs build is running."); expect(slice0(handle!).like!.action).toBeTruthy();
        // The offer is for the seed that was refused: a new draft, or a press that goes nowhere, withdraws it.
        slice0(handle!).like!.onDraft!("not a link");
        expect(slice0(handle!).like!.action ?? null).toBeNull();
        for (const cb of states) cb({ type: "generateState", state: "done" });
        await pressed(); state("failed", "too-many"); expect(slice0(handle!).like!.action).toBeTruthy();
        await go("https://bandcamp.com/somefan");
        expect(slice0(handle!).like!.status).toBe("Paste a link to an album, a track, an artist or a label."); expect(slice0(handle!).like!.action ?? null).toBeNull();
      });

      it("T13: an answer that never comes ends on the server's sentence, by the page's own clock", async () => {
        await open(); await pressed();
        vi.useFakeTimers();
        try {
          state("running");
          vi.advanceTimersByTime(20_001);
          expect(slice0(handle!).like!.status).toBe("The server did not answer."); expect(slice0(handle!).like!.action?.label).toBe("Use this browser instead");
        } finally { vi.useRealTimers(); }
      });

      it("AC-19: a Recs build never disables Find similar on a connected device, nor a Find similar the build", async () => {
        await open();
        for (const cb of states) cb({ type: "generateState", state: "running" });
        slice0(handle!).like!.onDraft!(LINK);
        expect(slice0(handle!).applyDisabled).toBe(false);
        await pressed();
        expect(sent).toEqual([[9, seed, { seeds: ["a7"] }]]);
        for (const cb of states) cb({ type: "generateState", state: "done" });
        slice0(handle!).tabs!.onSwitch("recs");
        expect(slice0(handle!).applyDisabled).toBe(false);
        generated.length = 0; slice0(handle!).onApply();
        expect(generated.length).toBe(1);
        // And while the link is still being looked up (UX review).
        state("failed", "too-many"); for (const cb of states) cb({ type: "generateState", state: "done" });
        let found: (v: unknown) => void = () => undefined; deps.like!.lookup = () => new Promise((r) => { found = r; }) as never;
        slice0(handle!).tabs!.onSwitch("like"); slice0(handle!).like!.onDraft!(LINK); slice0(handle!).onApply();
        await waitFor(() => expect(slice0(handle!).like!.status).toBe("Looking it up…"));
        slice0(handle!).tabs!.onSwitch("recs");
        expect(slice0(handle!).applyDisabled).toBe(false);
        found({ ok: true, value: null });
      });

      it("AC-17: a tab opened by More like this opens on Finding similar… in the column, and a first press shows the status there", async () => {
        await fakeBrowser.storage.local.remove("recommend:like:9");
        history.replaceState(null, "", `/fan/feed#bandpass-like=${encodeURIComponent(new URLSearchParams({ k: "t8", b: "3", t: "Eight", a: "Band" }).toString())}`);
        try {
          handle = startRecommend(deps);
          await waitFor(() => expect(sent.length).toBe(1));
          expect(text()).toContain("Finding similar…"); expect(text()).not.toContain("Paste a link to find music like it."); expect(text()).not.toContain("Looking it up");
          expect(announced.filter((a) => a === "Finding similar…").length).toBe(1);      // a seed already known: this is the press's first line
          state("running", "thin", "t8");
          await waitFor(() => expect(sent.length).toBe(2));
          state("failed", "server-away", "t8");
          expect(text()).toContain("Paste a link to find music like it.");               // the press is over: the column is the empty state again, the sentence is in the rail
        } finally { history.replaceState(null, "", "/fan/feed"); }
      });

      describe("the list the server built", () => {
        const NIGHT = Date.UTC(2025, 8, 9, 12);
        const serverRecord = (o: object = {}) => ({ ...likeRecord(), source: "server", nightAt: NIGHT, version: "like@020.1", graph: { fans: 37, items: 3 }, releases: [{ ...rel(51), shared: 0, reason: { form: "bought", fans: 3, of: 37 } }, { ...rel(52), neighbours: 0, shared: 0, reason: { form: "bought" } }], ...o });
        it("a card's reason reads k of n, or the plain form for a set walk; plays carry the server's version; a fresh night says it was built on the server", async () => {
          await fakeBrowser.storage.local.set({ "recommend:like:9": [serverRecord()] });
          cached.set("a51", { ...cached.get("a1")!, key: "a51", id: 51, albumId: 51 });
          await open();
          expect(text()).toContain("3 of 37 fans who bought it also bought this"); expect(text()).toContain("Fans who bought it also bought this");
          expect(text()).not.toContain("Bought by");
          // Live pass 2026-11-19: the story line names the seed; "Fans like you" is the Recs tab's.
          expect(text()).toContain("Fans of Untrue also bought this."); expect(text()).not.toContain("Fans like you");
          expect(slice0(handle!).receipt).toEqual({ message: "Like Untrue by Burial", accent: LIKE });
          expect(slice0(handle!).like!.note).toBe("Built on the server, 9 Sep");           // a fresh night says where, as the Recs tab's list does
          buttons(/^play$/i)[0]!.click();
          await waitFor(() => expect(plays.length).toBe(1));
          expect(plays[0]![2]).toBe("like@020.1");
          expect(reasonText({ form: "bought", fans: 1, of: 5 })).toBe("1 of 5 fans who bought it also bought this");
        });
        it("a night more than three days old is said, and a kept list under a server that did not answer says both", async () => {
          await fakeBrowser.storage.local.set({ "recommend:like:9": [serverRecord({ nightAt: Date.UTC(2025, 8, 4, 12) })] });
          await open();
          expect(slice0(handle!).like!.note).toBe("Last built 4 Sep");
          await pressed(); state("failed", "server-away");
          // Never the same sentence twice, one over the other: while the status line says it, the note does not.
          expect(slice0(handle!).like!.status).toBe("The server did not answer."); expect(slice0(handle!).like!.note).toBe("Last built 4 Sep");
          slice0(handle!).like!.onDraft!(`${LINK}/`);
          expect(slice0(handle!).like!.status ?? null).toBeNull(); expect(slice0(handle!).like!.note).toBe("Last built 4 Sep, the server did not answer");
          await pressed(); state("failed", "too-many");
          expect(slice0(handle!).like!.note).toBe("Last built 4 Sep");
        });
        it("a list built by the button says so on the seed line and in the freshness line's place, and still does after a reload", async () => {
          await fakeBrowser.storage.local.set({ "recommend:like:9": [{ ...likeRecord(), source: "browser" }] });
          for (let i = 0; i < 2; i++) {
            await open();
            expect(slice0(handle!).receipt).toEqual({ message: "Like Untrue by Burial · from this browser", accent: LIKE });
            expect(slice0(handle!).like!.note).toBe("Built here, not on the server.");
            expect(text()).toContain("Bought by 3 fans who bought Untrue");
            handle!.stop(); handle = null; document.body.innerHTML = fixture;
          }
        });
      });
    });
    it("Reset clears the field, the seed and the list; Recommendations off takes the tabs away", async () => {
      handle = startRecommend(deps);
      await waitFor(() => expect(text()).toContain("Title 51"));
      slice0(handle).like!.onDraft!("https://x.bandcamp.com/album/y");
      slice0(handle).onReset();
      await waitFor(() => expect(text()).toContain("Paste a link to find music like it."));
      await waitFor(async () => expect((await fakeBrowser.storage.local.get("recommend:like:9"))["recommend:like:9"]).toBeUndefined());
      expect(slice0(handle).like!.draft).toBe("");
      await fakeBrowser.storage.local.set({ settings: settings({ recommend: false }) });
      await waitFor(() => expect(slice0(handle!).tabs).toBeNull());
      expect(host()).toBeNull(); expect(list().style.display).toBe("");
    });
  });
});
