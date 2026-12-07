// The recommendations feed on the feed page (009, 2026-09-10 rework): the tab hides Bandcamp's list
// and draws ours in a closed root from the stored result, twenty a page (027: releases only, the person
// cards went with the browser's graph), acting through the page; the rail slice by tab; off with the switch. Fake page actions, real stores.
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { fireEvent } from "@testing-library/preact";
import { BLOCK_HOST_SELECTOR, reasonFor, reasonText, startRecommend, type RecommendDeps, type RecommendHandle } from "./wiring";
import { readNegatives } from "./stores";
import { LIKE, RECS } from "@kit/theme";
import type { StoryCard } from "../host/feed";
import { getRelease as cacheGet, onReleasesChanged as cacheChanged, putRelease } from "../feed/releaseCache";
import { onThumbsChanged as previewChanged, rememberThumbs, resetThumbs, thumbsOf as previewOf } from "../feed/supportersPreview";

const fixture = readFileSync(path.resolve(process.cwd(), "src/host/__fixtures__/feed.html"), "utf8");
const NOW = 1_757_500_000_000;
const settings = (over: Partial<{ recommend: boolean }> = {}) => ({ enabled: true, background: true, recommend: true, buyAtMinimum: true, ...over });
const rel = (n: number) => ({ key: `a${n}`, score: 1 / n, neighbours: 3, shared: 2, item: { type: "a", id: n, bandId: 10 + n, artId: 100 + n, title: `Title ${n}`, artist: "Arc", supporters: 20 } });
const heardKeys = new Set<string>();
let heardCb: (() => void) | null = null;
const result = (releases = 30, fans = 3) => ({
  // 023: the one list, the server's (What "local"). A record written before 027 may still list person cards: they are stored here and never drawn.
  v: 3, generatedAt: NOW - 7_200_000, settings: { what: "local" },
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
  const plays: Array<[StoryCard, StoryCard[], string | undefined, (number | undefined)?]> = []; const wishes: unknown[] = []; const announced: string[] = []; const generated: unknown[] = []; let sentinelCb: (() => void) | null = null;
  // The player's broadcast view, as the feed wiring hands it over: the key while it plays, and a change notice.
  let playingKey: string | undefined; let playingTrack = 0; let pauses = 0; const playingListeners = new Set<() => void>();
  const followed: Array<[number, boolean]> = []; const bandFollows = new Map<number, boolean>();
  const carted: unknown[] = []; const releasesAsked: unknown[] = [];
  const collectorsAsked: Array<{ type: "a" | "t"; tralbumId: number; bandId: number }> = []; const thumbs = new Map<string, Array<{ id: number; slug: string; imageId: number; name: string }>>(); const thumbListeners = new Set<(key: string) => void>();
  const viewChanged = () => { for (const cb of playingListeners) cb(); };
  const cached = new Map<string, { key: string; type: "a"; id: number; albumId: number; bandId: number; title: string; artist: string; trackCount: number; tracks: Array<{ id: number; title: string; duration: number; num: number }>; artId: number; label: string; releaseDate: number; purchasable?: boolean }>();
  beforeEach(async () => {
    fakeBrowser.reset(); document.body.innerHTML = fixture; plays.length = 0; wishes.length = 0; announced.length = 0; generated.length = 0; states = []; sentinelCb = null; cached.clear(); playingKey = undefined; playingTrack = 0; pauses = 0; playingListeners.clear(); carted.length = 0; releasesAsked.length = 0; collectorsAsked.length = 0; thumbs.clear(); thumbListeners.clear(); followed.length = 0; bandFollows.clear();
    cached.set("a1", { key: "a1", type: "a", id: 1, albumId: 1, bandId: 11, title: "Title 1", artist: "Arc", trackCount: 1, tracks: [{ id: 501, title: "One", duration: 100, num: 1 }], artId: 101, label: "", releaseDate: 0, purchasable: true });
    cached.set("a2", { key: "a2", type: "a", id: 2, albumId: 2, bandId: 12, title: "Title 2", artist: "Arc", trackCount: 1, tracks: [{ id: 502, title: "Two", duration: 100, num: 1 }], artId: 102, label: "", releaseDate: 0, purchasable: false });
    cached.set("a900", { key: "a900", type: "a", id: 900, albumId: 900, bandId: 1, title: "Fan pick 0", artist: "X", trackCount: 1, tracks: [{ id: 9001, title: "Pick", duration: 100, num: 1 }], artId: 1, label: "", releaseDate: 0 });
    await fakeBrowser.storage.local.set({ settings: settings(), "recommend:result:9": result(), "recommend:ui:9": { tab: "recs", unheard: false, purchasable: false, albumsOnly: false }, "collection:9": { writtenAt: Date.now(), owned: [], wishlisted: ["a2"], following: [2_000_003], purchasedAt: {} }, "seen:9": { writtenAt: NOW, keys: { a3: 1 } } });
    deps = {
      doc: document, fanId: 9, getURL: (p) => p, now: () => NOW, connected: async () => true,
      play: async (card, source, origin, startTrackId) => { plays.push([card, source, origin, startTrackId]); }, playing: () => (playingKey ? { storyKey: playingKey, trackId: playingTrack, albumId: 0 } : undefined), pause: () => { pauses++; },
      onPlayingChange: (cb) => { playingListeners.add(cb); return () => { playingListeners.delete(cb); }; },
      bandFollowed: (id) => bandFollows.get(id) ?? false, followBand: async (id, on) => { followed.push([id, on]); bandFollows.set(id, on); return on; },
      enqueueCollectors: async (c) => { collectorsAsked.push(c); }, thumbsOf: (k) => thumbs.get(k), onThumbsChanged: (cb) => { thumbListeners.add(cb); return () => { thumbListeners.delete(cb); }; },
      getRelease: async (key) => cached.get(key) ?? null, enqueueRelease: async (c) => { releasesAsked.push(c); },
      cart: { add: async (item) => { carted.push(item); return { ok: true }; }, inCart: () => false, pending: () => false },
      wishlist: async (item, on) => { wishes.push([item, on]); return { ok: true, value: true }; },
      client: { generate: (fanId, s) => { generated.push([fanId, s]); }, onState: (cb) => { states.push(cb); return () => undefined; } },
      announce: (t) => { announced.push(t.replace(/\u200B/g, "")); }, onRailChange: () => undefined,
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
    expect(slice0(handle!).recs?.built).toEqual({ line: "Built on the server, 19 Nov" });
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
  it("in the recommendations tab it hides Bandcamp's list with one inline style, draws twenty release cards and no person card (027), names no id in an attribute, and the rail slice carries the tabs, the controls and Refresh list", async () => {
    handle = startRecommend(deps);
    await waitFor(() => expect(host()).not.toBeNull());
    expect(list().style.display).toBe("none");
    expect(host()!.nextElementSibling).toBe(list());
    expect(host()!.shadowRoot).toBeNull();
    const notForMe = buttons(/not for me/i);
    expect(notForMe.length).toBe(20);
    expect(text()).toContain("Title 1"); expect(text()).toContain("Title 20"); expect(text()).not.toContain("Title 21");
    expect(text()).not.toContain("fantwo"); expect(text()).not.toContain("A fan"); expect(text()).not.toContain("Fan pick");
    expect(text()).not.toContain("held back");
    expect(slice0(handle).recs?.built?.line).toBe("Built 2 h ago");
    expect(root().innerHTML).not.toMatch(/2000001|2000002|"a1"|data-key/);
    const slice = handle.rail();
    expect(slice.tabs?.active).toBe("recs"); expect(slice.recsActive).toBe(true); expect(slice.applyLabel).toBe("Refresh list"); expect(slice.accent).not.toBeNull();
    expect(slice.filters.map((f) => f.id)).toEqual(["purchasable", "albumsOnly", "newToMe"]);
    expect(slice.shown).toBe(30); expect(slice.total).toBe(30);
  });
  it("033: For you asks its list's keys, draws Your scenes, a scene keeps only its albums, and the receipt says so", async () => {
    const asks: string[][] = [];
    deps.scenes = { offered: () => true, load: async (keys, onCuts, onMine) => { asks.push([...keys]); onMine([{ id: 100, name: "Deep house" }]); onCuts(new Map(keys.map((k) => [k, ["a1", "a3", "a5"].includes(k) ? 100 : 0]))); return "done"; } };
    handle = startRecommend(deps);
    await waitFor(() => expect(handle!.rail().scenes?.rows[0]).toMatchObject({ id: "s100", label: "Deep house", count: 3 }));
    expect(asks.length).toBe(1); expect(asks[0]).toContain("a30");
    handle.rail().onScene!("s100", true, new Event("click"));
    await waitFor(() => expect(handle!.rail().shown).toBe(3));
    expect(handle.rail().receipt!.message).toContain("3 of 30 in Deep house");
    handle.rail().onScene!("clear", false, new Event("click"));
    await waitFor(() => expect(handle!.rail().shown).toBe(30));
  });
  it("033: not offered, For you draws no Your scenes and asks nothing", async () => {
    const load = vi.fn(); deps.scenes = { offered: () => false, load };
    handle = startRecommend(deps);
    await waitFor(() => expect(handle!.rail().shown).toBe(30));
    expect(handle.rail().scenes).toBeUndefined(); expect(load).not.toHaveBeenCalled();
  });
  it("the sentinel pages twenty more, and the end says so", async () => {
    handle = startRecommend(deps);
    await waitFor(() => expect(host()).not.toBeNull());
    expect(sentinelCb).not.toBeNull();
    sentinelCb!();
    await vi.waitFor(() => expect(buttons(/not for me/i).length).toBe(30), { timeout: 4_000 });
    expect(text()).toContain("That's all Bandpass can rank for now");
    // A result that lands while the person is reading (the stale build on open finishes minutes later) keeps the pages read: the list
    // must not collapse to its first page under them (the person, 2026-10-07: "the first page again").
    await fakeBrowser.storage.local.set({ "recommend:result:9": { ...result(), generatedAt: NOW + 1 } });
    await new Promise((r) => setTimeout(r, 50));
    await waitFor(() => expect(buttons(/not for me/i).length).toBe(30));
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
  it("bug 2026-12-05: Unheard only hides what the heard record held at load (another device, a release page), not only the seen record; a mark that arrives later moves nothing (006 AC-18)", async () => {
    await fakeBrowser.storage.local.set({ "heard:9": { writtenAt: NOW, keys: { a5: 1 } } });
    handle = startRecommend(deps);
    await waitFor(() => expect(host()).not.toBeNull());
    handle.rail().onNewOnly!(true);
    await waitFor(() => expect(handle!.rail().newOnly).toBe(true));
    await waitFor(() => expect(text()).not.toMatch(/Title 5(?!\d)/));
    expect(text()).toMatch(/Title 6(?!\d)/);
    await fakeBrowser.storage.local.set({ "heard:9": { writtenAt: NOW, keys: { a5: 1, a6: 1 }, from: "sync" } });
    await new Promise((r) => setTimeout(r, 50));
    expect(text()).toMatch(/Title 6(?!\d)/);
  });
  it("Unheard only, Purchasable and Albums only filter the list and persist; the feed tab restores Bandcamp's list exactly and the slice reverts", async () => {
    list().style.display = "block";
    handle = startRecommend(deps);
    await waitFor(() => expect(host()).not.toBeNull());
    expect(list().style.display).toBe("none");
    handle.rail().onNewOnly!(true);
    await waitFor(() => expect(text()).not.toMatch(/Title 3(?!\d)/));
    handle.rail().onFilter("purchasable", true);
    await waitFor(() => expect(text()).not.toMatch(/Title 2(?!\d)/));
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
  it("live pass 2026-11-19: a page that opens on the For you tab draws the kept list, however old, and asks nothing until pressed; with nothing kept it asks once", async () => {
    await fakeBrowser.storage.local.set({ "recommend:result:9": { ...result(), generatedAt: NOW - 3 * 3_600_000 }, "recommend:ui:9": { tab: "recs", unheard: false, purchasable: false, albumsOnly: false } });
    handle = startRecommend(deps);
    await waitFor(() => expect(host()).not.toBeNull());
    await new Promise((r) => setTimeout(r, 50));
    expect(generated.length).toBe(0);
    handle.stop(); await fakeBrowser.storage.local.remove("recommend:result:9");
    handle = startRecommend(deps);                                                 // 023: nothing kept at all: the tab reads the server's list once, on its own
    await waitFor(() => expect(handle!.rail().tabs?.active).toBe("recs"));
    await waitFor(() => expect(generated.length).toBe(1));
    await new Promise((r) => setTimeout(r, 50));
    expect(generated.length).toBe(1);
  });
  describe("023 tweak (2026-12-03): the tab says when a newer list is ready", () => {
    let checks: number[]; let newerCbs: Array<(m: { type: "recsNewer"; newer: boolean }) => void>;
    const kept = (over: object = {}) => ({ "recommend:result:9": { ...result(), generatedAt: NOW - 5 * 86_400_000 }, "recommend:ui:9": { tab: "recs", unheard: false, purchasable: false, albumsOnly: false }, ...over });
    beforeEach(() => { checks = []; newerCbs = []; deps.client = { ...deps.client, check: (fanId) => { checks.push(fanId); }, onNewer: (cb) => { newerCbs.push(cb); return () => undefined; } }; });
    const say = (newer: boolean) => { for (const cb of newerCbs) cb({ type: "recsNewer", newer }); };

    it("a page that opens on the tab draws the kept list, asks the worker once, quietly, and with a newer one says so beside Refresh list, which it fills; Refresh list reads it and the line goes", async () => {
      await fakeBrowser.storage.local.set(kept());
      handle = startRecommend(deps);
      await waitFor(() => expect(host()).not.toBeNull());
      await waitFor(() => expect(checks).toEqual([9]));
      await new Promise((r) => setTimeout(r, 50));
      expect(checks).toEqual([9]); expect(generated.length).toBe(0);              // one ask a draw, and the list is not read again
      expect(slice0(handle).recs!.newer).toBeUndefined(); expect(slice0(handle).dirty).toBe(false);
      expect(announced).toEqual([]);                                               // quiet: nothing is said while it looks
      say(false);
      expect(slice0(handle).recs!.newer).toBeUndefined(); expect(announced).toEqual([]);
      say(true);
      expect(slice0(handle).recs).toMatchObject({ newer: "A newer list is ready.", state: "idle" });
      expect(slice0(handle).dirty).toBe(true); expect(slice0(handle).applyLabel).toBe("Refresh list");
      expect(announced).toEqual(["A newer list is ready."]);
      expect(text()).toContain("Title 1");                                         // the kept list is still what is drawn
      say(true);
      expect(announced).toEqual(["A newer list is ready."]);                       // said once
      slice0(handle).onApply();
      expect(generated.length).toBe(1);
      for (const cb of states) cb({ type: "generateState", state: "running" });
      expect(slice0(handle).recs!.newer).toBeUndefined(); expect(slice0(handle).dirty).toBe(false);
      for (const cb of states) cb({ type: "generateState", state: "done" });
      expect(slice0(handle).recs!.newer).toBeUndefined();
      expect(checks).toEqual([9]);
    });
    it("each time the tab is drawn anew it looks once more; a switch to a list over half an hour old reads it instead, as before; the Feed tab, a tab with nothing kept and a browser that is not connected ask nothing", async () => {
      await fakeBrowser.storage.local.set(kept({ "recommend:result:9": { ...result(), generatedAt: NOW - 60_000 } }));
      handle = startRecommend(deps);
      await waitFor(() => expect(checks.length).toBe(1));
      say(true);
      slice0(handle).tabs!.onSwitch("feed");
      expect(slice0(handle).dirty).toBe(false);                                    // the Feed tab's own footer is not filled by For you's news
      slice0(handle).tabs!.onSwitch("recs");
      expect(checks.length).toBe(2); expect(generated.length).toBe(0);
      expect(slice0(handle).recs!.newer).toBe("A newer list is ready.");           // still true until the list is read
      handle.stop(); checks.length = 0;
      // Opened on the Feed tab with an old list: nothing until the tab is pressed, and then the read itself (2026-09-10), not a check.
      await fakeBrowser.storage.local.set(kept({ "recommend:ui:9": { tab: "feed", unheard: false, purchasable: false, albumsOnly: false } }));
      handle = startRecommend(deps);
      await waitFor(() => expect(handle!.rail().tabs).not.toBeNull());
      await new Promise((r) => setTimeout(r, 30));
      expect(checks).toEqual([]);
      handle.rail().tabs!.onSwitch("recs");
      await waitFor(() => expect(generated.length).toBe(1));
      expect(checks).toEqual([]);
      handle.stop(); generated.length = 0;
      // Nothing kept: the tab reads the list (AC-7); no check beside it.
      await fakeBrowser.storage.local.set(kept()); await fakeBrowser.storage.local.remove("recommend:result:9");
      handle = startRecommend(deps);
      await waitFor(() => expect(generated.length).toBe(1));
      expect(checks).toEqual([]);
      handle.stop(); generated.length = 0;
      // Not connected: no tab, no ask.
      await fakeBrowser.storage.local.set(kept());
      deps.connected = async () => false;
      handle = startRecommend(deps);
      await new Promise((r) => setTimeout(r, 80));
      expect(checks).toEqual([]); expect(generated.length).toBe(0);
    });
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
  it("023: Refresh list asks for the one list; while it is read the footer is disabled with no Cancel (an ask of the server cannot be recalled) and a second press asks nothing", async () => {
    await fakeBrowser.storage.local.set({ "recommend:result:9": { ...result(), generatedAt: NOW - 60_000 } });
    handle = startRecommend(deps);
    await waitFor(() => expect(host()).not.toBeNull());
    expect(handle.rail().dirty).toBe(false); expect(handle.rail().applyDisabled).toBe(false);
    handle.rail().onApply();
    expect(generated).toEqual([[9, { what: "local" }]]);
    for (const cb of states) cb({ type: "generateState", state: "running" });
    expect(handle.rail().applyDisabled).toBe(true); expect(handle.rail().recs?.state).toBe("generating");
    expect(announced).toContain("Reading the list");
    handle.rail().onApply();
    expect(generated.length).toBe(1);
    for (const cb of states) cb({ type: "generateState", state: "done" });
    expect(handle.rail().applyDisabled).toBe(false); expect(announced).toContain("List read");
  });
  it("Not for me stores the negative with undo; Wishlist posts the item; release play carries the feed as its run", async () => {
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
    buttons(/^wishlist$/i)[0]!.click();
    await vi.waitFor(() => expect(wishes[0]).toEqual([{ fanId: 9, itemId: 1, itemType: "a", bandId: 11 }, true]));
    buttons(/^play$/i)[0]!.click();
    await waitFor(() => expect(plays.length).toBe(1));
    expect(plays[0]![0]).toMatchObject({ key: "a1", featuredTrackId: 501 });
    expect(plays[0]![1].length).toBeGreaterThan(20);
    // 012: the run carries the list's origin, for the per-source metrics (023: For you's one code).
    expect(plays[0]![2]).toBe("local@1");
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
    expect(handle.rail().receipt).toEqual({ message: "Built on the Bandpass server from purchases fans have made public on Bandcamp, yours among them. Your Bandcamp sign-in never leaves this browser.", accent: expect.objectContaining({ ochre: expect.any(String) }) });
    await waitFor(() => expect(root().querySelector('img[src="https://f4.bcbits.com/img/0022536411_42.jpg"]')).not.toBeNull());
    const before = buttons(/^following$/i).length;
    buttons(/^follow$/i)[0]!.click();
    await waitFor(() => expect(followed).toEqual([[11, true]]));
    await waitFor(() => expect(buttons(/^following$/i).length).toBe(before + 1));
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
  it("025 4.1 (AC-19): a For you item that is a track sold on its own draws as a track card: it plays the track, and More like this, Not for me, the heard chip and the owned mark all use its t<id> key", async () => {
    const single = { key: "t77", score: 0.9, neighbours: 0, shared: 0, bandId: 6, reason: { form: "local", text: "from your list" }, item: { type: "t", id: 77, bandId: 6, artId: 9, title: "Single", artist: "Other", supporters: 0 } };
    await fakeBrowser.storage.local.set({ "recommend:result:9": { ...result(), releases: [single, rel(2)] }, "collection:9": { writtenAt: Date.now(), owned: [], wishlisted: [], following: [], purchasedAt: {} } });
    cached.set("t77", { key: "t77", type: "t", id: 77, albumId: 0, bandId: 6, title: "Single", artist: "Other", trackCount: 1, tracks: [{ id: 77, title: "Single", duration: 100, num: 1, price: 2 }], artId: 9, label: "", releaseDate: 0, purchasable: true, price: 2, currency: "USD" } as never);
    const linked: string[] = [];
    deps.like = { connected: async () => true, lookup: async () => ({ ok: true, value: null }), read: async () => ({ stopped: "done", calls: 0 }) };
    deps.likeLinks = { href: (_doc, key) => { linked.push(key); return `https://bandcamp.com/fan/feed#bandpass-like=${key.replace(/\D/g, "").padStart(16, "0")}`; }, press: () => undefined };
    heardKeys.add("t77");
    handle = startRecommend(deps);
    await waitFor(() => expect(text()).toContain("Single"));
    await waitFor(() => expect(buttons(/^Add track \$2$/).length).toBe(1));         // a track card: its own cart control in the row, no track list
    expect(root().querySelector('[role="group"][aria-label="Tracks on Single"]')).toBeNull();
    expect(root().querySelector<HTMLAnchorElement>("a[aria-label='More like Single']")!.getAttribute("href")).toBe("https://bandcamp.com/fan/feed#bandpass-like=0000000000000077");
    expect(linked).toContain("t77");
    expect(root().querySelectorAll("[aria-label='Heard']").length).toBe(1);        // t77 is heard; a2 is not
    buttons(/^play$/i)[0]!.click();
    await waitFor(() => expect(plays.length).toBe(1));
    expect(plays[0]![0]).toMatchObject({ key: "t77", type: "t", tralbumId: 77, bandId: 6, featuredTrackId: 77 });
    expect(plays[0]![2]).toBe("local@1");
    buttons(/not for me/i)[0]!.click();
    await waitFor(async () => expect((await readNegatives(9)).items).toEqual(["t77"]));
    handle.stop(); document.body.innerHTML = fixture;
    // Owned: the mark is by the same key.
    await fakeBrowser.storage.local.set({ "recommend:negatives:9": { writtenAt: NOW, items: [], fans: [] }, "collection:9": { writtenAt: Date.now(), owned: ["t77"], wishlisted: [], following: [], purchasedAt: {} } });
    handle = startRecommend(deps);
    await waitFor(() => expect(text()).toContain("You own this"));
    expect(buttons(/^Add track/)).toEqual([]);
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
  it("the recommendations tab hides Bandcamp's heading with its list and restores both; a read over a kept list shows no Loading more (UX review 2026-09-10 night)", async () => {
    handle = startRecommend(deps);
    await waitFor(() => expect(host()).not.toBeNull());
    const heading = document.querySelector<HTMLElement>("#stories > h2")!;
    expect(heading.style.display).toBe("none");
    for (const cb of states) cb({ type: "generateState", state: "running", progress: { done: 1, of: 4 } });
    expect(text()).not.toContain("Loading more");
    expect(handle.rail().recs?.state).toBe("generating");
    for (const cb of states) cb({ type: "generateState", state: "done" });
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

describe("023: For you", () => {
  const SERVER_RECEIPT = "Built on the Bandpass server from purchases fans have made public on Bandcamp, yours among them. Your Bandcamp sign-in never leaves this browser.";
  const forYou = (releases: unknown[] = [rel(1), rel(2), rel(3)]) => ({ v: 3, generatedAt: NOW - 60_000, settings: { what: "local" }, graph: { fans: 0, items: 0, extendedAt: 0 }, note: "Built on the server, 27 Nov", releases, fans: [] });
  const uiTab = async () => ((await fakeBrowser.storage.local.get("recommend:ui:9"))["recommend:ui:9"] as { tab: string }).tab;
  beforeEach(async () => { deps.connected = async () => true; await fakeBrowser.storage.local.set({ "recommend:result:9": forYou() }); });

  it("the list's reason reads as written", () => {
    expect(reasonText({ form: "local", text: "you own 2 from this band" })).toBe("you own 2 from this band");
  });
  it("AC-1: the tab is offered only while this browser is connected; a refused token leaves Feed and Like this (027 AC-4: not connected, neither is there, so no tab row), draws Bandcamp's feed and asks nothing; the stored choice comes back with the connection", async () => {
    deps.like = { lookup: async () => ({ ok: true, value: null }), read: async () => ({ stopped: "done", calls: 0 }) };
    deps.connected = async () => "refused";
    handle = startRecommend(deps);
    await waitFor(() => expect(handle!.rail().tabs).not.toBeNull());
    expect(handle.rail().tabs).toMatchObject({ active: "feed", recs: false, like: true });
    expect(handle.rail().recsActive).toBe(false); expect(handle.rail().recs).toBeNull(); expect(handle.rail().receipt).toBeNull();
    expect(host()).toBeNull(); expect(list().style.display).toBe("");
    handle.stop();
    deps.connected = async () => false;
    handle = startRecommend(deps);
    await new Promise((r) => setTimeout(r, 100));
    expect(handle.rail().tabs).toBeNull(); expect(handle.rail().recsActive).toBe(false);
    expect(host()).toBeNull(); expect(list().style.display).toBe("");
    handle.stop();
    expect(generated).toEqual([]); expect(releasesAsked).toEqual([]);
    expect(await uiTab()).toBe("recs");
    deps.connected = async () => true;
    handle = startRecommend(deps);
    await waitFor(() => expect(host()).not.toBeNull());
    expect(handle.rail().tabs).toMatchObject({ active: "recs", recs: true, like: true });
  });
  it("AC-1: with no connection to ask about and no Like this there are no tabs at all", async () => {
    delete deps.connected;
    handle = startRecommend(deps);
    await new Promise((r) => setTimeout(r, 100));
    expect(handle.rail().tabs).toBeNull(); expect(host()).toBeNull(); expect(generated).toEqual([]);
  });
  it("AC-3, AC-9: the rail's block is the list's own: the built line, no source, knob or graph line; the footer reads Refresh list and asks for the one list; the receipt is the server's", async () => {
    handle = startRecommend(deps);
    await waitFor(() => expect(slice0(handle!).recs?.built).toEqual({ line: "Built on the server, 27 Nov" }));
    const recs = slice0(handle).recs as unknown as Record<string, unknown>;
    for (const gone of ["whatOptions", "settings", "onChange", "graph", "collecting", "explore", "bandsLine", "onOpenOptions", "step"]) expect(recs[gone], gone).toBeUndefined();
    expect(slice0(handle).applyLabel).toBe("Refresh list"); expect(slice0(handle).dirty).toBe(false);
    expect(slice0(handle).receipt!.message).toBe(SERVER_RECEIPT);
    expect(slice0(handle).filters.map((f) => f.label)).toEqual(["Purchasable", "Albums only", "New to me"]);
    slice0(handle).onApply();
    expect(generated).toEqual([[9, { what: "local" }]]);
    for (const cb of states) cb({ type: "generateState", state: "running" });
    expect(slice0(handle).applyDisabled).toBe(true);
    expect(announced).toContain("Reading the list");
  });
  it("AC-4, AC-6: New to me filters the list itself: bands the person owns, wished or follows go, the count is what it draws, a stored list of its own is ignored, and a play carries local@1", async () => {
    await fakeBrowser.storage.local.set({ "collection:9": { writtenAt: Date.now(), owned: ["a91"], wishlisted: ["a94"], following: [], purchasedAt: {}, bandIds: { a91: 11, a94: 14 } },
      "recommend:result:9": { ...forYou([rel(1), rel(2), rel(3), rel(4), rel(5)]), newToMe: [rel(6)] } });
    bandFollows.set(12, true);
    cached.set("a3", { key: "a3", type: "a", id: 3, albumId: 3, bandId: 13, title: "Title 3", artist: "Arc", trackCount: 1, tracks: [{ id: 503, title: "Three", duration: 100, num: 1 }], artId: 103, label: "", releaseDate: 0, purchasable: true });
    handle = startRecommend(deps);
    await waitFor(() => expect(handle!.rail().filters.find((f) => f.id === "newToMe")).toMatchObject({ count: 2, on: false }));
    handle.rail().onFilter("newToMe", true);
    await waitFor(() => expect(text()).not.toContain("Title 1"));
    for (const gone of ["Title 2", "Title 4", "Title 6"]) expect(text()).not.toContain(gone);
    expect(text()).toContain("Title 3"); expect(text()).toContain("Title 5");
    await waitFor(() => expect(text()).toContain("Three"));
    buttons(/^play$/i)[0]!.click();
    await waitFor(() => expect(plays.length).toBe(1));
    expect(plays[0]![2]).toBe("local@1");
  });
  it("States: with nothing kept the tab reads the list on its own and says so; no list yet is said in the column; a list all filtered away says it is rebuilt every night", async () => {
    await fakeBrowser.storage.local.remove("recommend:result:9");
    handle = startRecommend(deps);
    await waitFor(() => expect(generated).toEqual([[9, { what: "local" }]]));
    for (const cb of states) cb({ type: "generateState", state: "running" });
    await waitFor(() => expect(text()).toContain("Reading your list from the Bandpass server."));
    for (const cb of states) (cb as (s: object) => void)({ type: "generateState", state: "failed", reason: "No list yet. The server builds one each night." });
    await waitFor(() => expect(text()).toContain("No list yet. The server builds one each night."));
    expect(slice0(handle).recs).toMatchObject({ state: "failed", failedReason: "No list yet. The server builds one each night." });
    await fakeBrowser.storage.local.set({ "recommend:result:9": forYou([rel(3)]) });   // a3 is heard
    await waitFor(() => expect(text()).toContain("Title 3"));
    handle.rail().onNewOnly!(true);
    await waitFor(() => expect(text()).toContain("Nothing left in this list. It is rebuilt every night."));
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
  it("014 AC-10, 027: an album card plays from its lead track: the featured track, then the lowest number; owned and unplayable tracks never lead; the fans' own buys of a track (the browser's walk named them) no longer count; a start past track 1 is said aloud", async () => {
    const tracks = [{ id: 701, title: "A", duration: 100, num: 1, streamable: false as const }, { id: 702, title: "B", duration: 100, num: 2 }, { id: 703, title: "C", duration: 100, num: 3 }, { id: 704, title: "D", duration: 100, num: 4 }, { id: 705, title: "E", duration: 100, num: 5 }];
    cached.set("a1", { key: "a1", type: "a", id: 1, albumId: 1, bandId: 11, title: "Title 1", artist: "Arc", trackCount: 4, tracks, artId: 101, label: "", releaseDate: 0, purchasable: true, featuredTrackId: 702 } as never);
    await fakeBrowser.storage.local.set({ "collection:9": { writtenAt: Date.now(), owned: ["t702"], wishlisted: [], following: [], purchasedAt: {} } });
    // A record written before 027 still carries the walk's per-track buyers; they are dropped on read and lead nothing.
    await setup({ releases: [{ key: "a1", score: 1, neighbours: 1, shared: 1, item: item(1), reason: { form: "walk", fans: 1 }, trackBuyers: [[705, 9], [704, 5]] }] });
    await waitFor(() => expect(buttons(/^play$/i).length).toBeGreaterThan(0));
    // 701 does not stream; the featured 702 is owned: 703 is the lowest number left, whatever 705's buyers were.
    buttons(/^play$/i)[0]!.click();
    await waitFor(() => expect(plays.length).toBe(1));
    expect(plays[0]![0]).toMatchObject({ key: "a1", featuredTrackId: 703 });
    // Said once the player reports the track it actually started on.
    expect(announced).not.toContain("Starting on track 3");
    playingKey = "a1"; playingTrack = 703; viewChanged();
    await waitFor(() => expect(announced).toContain("Starting on track 3"));
  });
  it("014 AC-10: the featured track leads, and the start is said aloud; a featured id not on the album is ignored", async () => {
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
    expect(sent[0]).toEqual(["a1", 0, NOW, "local@1", built]);
    expect(sent[19]).toEqual(["a20", 19, NOW, "local@1", built]);
    handle!.rail().onFilter("albumsOnly", true);
    await new Promise((r) => setTimeout(r, 50));
    expect(sent.length).toBe(20);
    sentinelCb!();
    await waitFor(() => expect(sent.length).toBe(30));
    expect(sent[29]).toEqual(["a30", 29, NOW, "local@1", built]);
  });
  it("live check 2026-11-19: over the server's list the receipt does not say the list was made in this browser", async () => {
    const rec = result();
    await fakeBrowser.storage.local.set({ "recommend:result:9": { ...rec, settings: { ...rec.settings, what: "local" }, note: "Built on the server, 19 Nov" } });
    handle = startRecommend(deps);
    await waitFor(() => expect(handle!.rail().receipt).not.toBeNull());
    expect(handle.rail().receipt!.message).toBe("Built on the Bandpass server from purchases fans have made public on Bandcamp, yours among them. Your Bandcamp sign-in never leaves this browser.");
    expect(handle.rail().receipt!.message).not.toContain("in your browser");
  });
});
  describe("019, 027 Like this: a list a request", () => {
    const ID = "00000000000000aa", OTHER = "00000000000000bb";
    const NIGHT = Date.UTC(2025, 8, 9, 12);
    const LINK = "https://band.bandcamp.com/album/seven";
    const seven = { kind: "release", key: "a7", bandId: 3, title: "Seven", artist: "Band" };
    const link = (over: object = {}) => ({ id: ID, seeds: ["a1"], kind: "release", bandId: 11, title: "Untrue", artist: "Burial", at: NOW - 5 * 3_600_000, ...over });
    const releasesOf = (ns: number[]) => ns.map((n) => ({ ...rel(n), shared: 0, reason: { form: "bought", fans: 3, of: 37 } }));
    const hex = (key: string) => key.replace(/\D/g, "").padStart(16, "0");
    let likeStates: Array<(s: { type: "likeState"; state: "running" | "done" | "failed" | "cancelled"; reason?: string; id: string }) => void>;
    let likeLists: Array<(m: never) => void>;
    const sent: Array<[number, { kind: string; key: string | null; bandId: number; title: string; artist: string }, { id: string; seeds: string[]; buyers?: number[] }]> = [];
    const lookups: unknown[] = []; const reads: unknown[] = []; const pressed: unknown[] = []; const cachedAsked: string[][] = [];
    let lookupAnswer: unknown; let connChanged: ((c: boolean | "refused") => void) | null; let keptBuyers: number[] | null;
    let buyersRead: () => Promise<{ stopped: string; calls: number; keys?: string[]; buyers?: number[]; waitMs?: number }>;
    const menubar = () => document.body.insertAdjacentHTML("afterbegin", `<menu-bar page-context="${JSON.stringify({ identity: { fanUsername: "fan" } }).replace(/"/g, "&quot;")}"></menu-bar>`);
    beforeEach(async () => {
      likeStates = []; likeLists = []; sent.length = 0; lookups.length = 0; reads.length = 0; pressed.length = 0; cachedAsked.length = 0; connChanged = null; keptBuyers = null;
      lookupAnswer = { ok: true, value: seven };
      buyersRead = async () => ({ stopped: "done", calls: 1, keys: ["a7"], buyers: [5, 6, 7] });
      deps.client = { ...deps.client, like: (fanId, like, o) => { sent.push([fanId, like, o]); }, onLikeState: (cb) => { likeStates.push(cb); return () => undefined; }, onLikeList: (cb) => { likeLists.push(cb as never); return () => undefined; } };
      // 027: every ask is of the server. `lookup` and `read` are this wiring's only ways to Bandcamp: a test that sees neither called saw no lease taken.
      deps.like = { connected: async () => true, lookup: async (l) => { lookups.push(l); return lookupAnswer as never; }, cachedBuyers: async (keys) => { cachedAsked.push(keys); return keptBuyers; },
        read: async (seed, o) => { reads.push([seed, o.upTo]); return (o.upTo === "keys" ? { stopped: "done", calls: 0, keys: [seed.key ?? "a7"] } : await buyersRead()) as never; } };
      deps.onConnectedChange = (cb) => { connChanged = cb; return () => { connChanged = null; }; };
      deps.likeLinks = { href: (_doc, key) => `https://bandcamp.com/fan/feed#bandpass-like=${hex(key)}`, press: (seed) => { pressed.push(seed); } };
      deps.linkWaitMs = 60;
      await fakeBrowser.storage.local.set({ "recommend:likes:9": [link()], "recommend:ui:9": { tab: "like", unheard: false, purchasable: false, albumsOnly: false } });
    });
    // A list's address stays in the page's; the next test must not open on it.
    afterEach(() => { history.replaceState(null, "", "/fan/feed"); });
    const state = (st: "running" | "failed", reason?: string, id = ID) => { for (const cb of likeStates) cb({ type: "likeState", state: st, ...(reason ? { reason } : {}), id }); };
    const land = (ns = [51, 52, 53], over: object = {}, id = ID) => { for (const cb of likeLists) cb({ type: "likeList", id, builtAt: NOW, nightAt: NIGHT, releases: releasesOf(ns), seed: { type: "a", title: "Untrue", artist: "Burial" }, ...over } as never); };
    const start = (fragment: string | null = ID) => { history.replaceState(null, "", fragment ? `/fan/feed#bandpass-like=${fragment}` : "/fan/feed"); handle = startRecommend(deps); return handle; };
    /** A feed opened on a list's address, its answer landed. */
    const opened = async () => { start(); await waitFor(() => expect(sent.length).toBe(1)); land(); await waitFor(() => expect(text()).toContain("Title 51")); };
    const go = async (draft = LINK) => { slice0(handle!).like!.onDraft!(draft); slice0(handle!).onApply(); await new Promise((r) => setTimeout(r, 0)); };
    const stored = async () => (await fakeBrowser.storage.local.get("recommend:likes:9"))["recommend:likes:9"] as Array<{ id: string; seeds: string[]; kind: string; bandId: number; title: string; artist: string; at: number }> | undefined;
    const recents = () => root().querySelector<HTMLElement>("[role='group'][aria-label='Recent lists']");
    const column = (re: RegExp) => buttons(re);

    describe("A6: a load", () => {
      it("a known id asks the server once, by the record's own ids, and Bandcamp never; the list is the page's and is written nowhere; the record gets the answer's words", async () => {
        await fakeBrowser.storage.local.set({ "recommend:likes:9": [link({ title: "", artist: "" })] });   // as a card's press wrote it: ids, no words
        start();
        await waitFor(() => expect(sent.length).toBe(1));
        expect(sent[0]).toEqual([9, { kind: "release", key: "a1", bandId: 11, title: "", artist: "" }, { id: ID, seeds: ["a1"] }]);
        expect(slice0(handle!).tabs).toMatchObject({ active: "like", like: true });
        expect(text()).toContain("Finding similar…"); expect(text()).not.toContain("Paste a link to find music like it.");
        expect(announced.filter((a) => a === "Finding similar…").length).toBe(1);
        land();
        await waitFor(() => expect(text()).toContain("Title 51"));
        expect(slice0(handle!).receipt).toEqual({ message: "Like the album Untrue by Burial", accent: LIKE });   // AC-12: the answer's own words for what was answered
        expect(slice0(handle!).like!.note).toBe("Built on the server, 9 Sep");
        expect(announced).toContain("Found similar music");
        await waitFor(async () => expect((await stored())![0]).toMatchObject({ id: ID, title: "Untrue", artist: "Burial", at: NOW - 5 * 3_600_000 }));
        expect(lookups).toEqual([]); expect(reads).toEqual([]); expect(cachedAsked).toEqual([]);   // no lease taken: a load never calls Bandcamp for the list
        expect(sent.length).toBe(1);
        expect(location.hash).toBe(`#bandpass-like=${ID}`);
        // AC-6: nothing of the result is on the device.
        expect(JSON.stringify(await fakeBrowser.storage.local.get(null))).not.toContain("Title 51");
        expect(Object.keys(await fakeBrowser.storage.local.get(null)).filter((k) => k.startsWith("recommend:like:"))).toEqual([]);
      });
      it("AC-7: an id this device did not write asks nobody and draws the links view; a fragment of the old form is no id at all", async () => {
        menubar();
        start("ffffffffffffffff");
        await waitFor(() => expect(recents()).not.toBeNull());
        expect(recents()!.textContent).toContain("Untrue"); expect(recents()!.textContent).toContain("Recent: 1 ·");
        expect(slice0(handle!).tabs).toMatchObject({ active: "like" });
        expect(location.hash).toBe("");
        expect(sent).toEqual([]); expect(lookups).toEqual([]); expect(reads).toEqual([]);
        expect((await stored())!.map((l) => l.id)).toEqual([ID]);                    // and nothing is added to the links
        handle!.stop(); document.body.innerHTML = fixture;
        // Before 027 the fragment held a seed's ids and words: it names no record, switches no tab and asks nothing.
        await fakeBrowser.storage.local.set({ "recommend:ui:9": { tab: "feed", unheard: false, purchasable: false, albumsOnly: false } });
        history.replaceState(null, "", `/fan/feed#bandpass-like=${encodeURIComponent(new URLSearchParams({ k: "t8", b: "3", t: "Eight", a: "Band" }).toString())}`);
        handle = startRecommend(deps);
        await waitFor(() => expect(slice0(handle!).tabs).toMatchObject({ active: "feed" }));
        await new Promise((r) => setTimeout(r, 100));
        expect(sent).toEqual([]); expect(lookups).toEqual([]); expect(host()).toBeNull();
      });
      it("A7: a load whose id is unknown waits for the links key: a record landing inside the wait is asked for; nothing is drawn as a list meanwhile", async () => {
        start(OTHER);
        await waitFor(() => expect(text()).toContain("Finding similar…"));
        expect(sent).toEqual([]);
        await fakeBrowser.storage.local.set({ "recommend:likes:9": [link({ id: OTHER, seeds: ["a9"], bandId: 4, title: "", artist: "" }), link()] });   // the press in the other tab, a moment late
        await waitFor(() => expect(sent.length).toBe(1));
        expect(sent[0]![2]).toEqual({ id: OTHER, seeds: ["a9"] });
        await new Promise((r) => setTimeout(r, 100));                                 // the wait's own clock no longer matters
        expect(location.hash).toBe(`#bandpass-like=${OTHER}`); expect(sent.length).toBe(1);
      });
      it("AC-8: a thin seed on a load with no buyer list kept draws the line and Read who bought it, and only the press reads Bandcamp", async () => {
        start();
        await waitFor(() => expect(sent.length).toBe(1));
        state("running"); state("running", "thin");
        await waitFor(() => expect(text()).toContain("This one is new to Bandpass."));
        expect(cachedAsked).toEqual([["a1"]]);
        expect(reads).toEqual([]); expect(lookups).toEqual([]); expect(sent.length).toBe(1);   // nothing read, nothing asked again
        expect(slice0(handle!).applyDisabled).toBe(true);                               // (the field is empty) the page is at rest, not waiting
        const read = column(/^read who bought it$/i);
        expect(read.length).toBe(1);
        read[0]!.click();
        await waitFor(() => expect(sent.length).toBe(2));
        expect(reads).toEqual([[{ kind: "release", key: "a1", bandId: 11, title: "Untrue", artist: "Burial" }, "buyers"]]);
        expect(sent[1]![2]).toEqual({ id: ID, seeds: ["a1"], buyers: [5, 6, 7] });
        land();
        await waitFor(() => expect(text()).toContain("Title 51"));
        expect(column(/^read who bought it$/i)).toEqual([]);
      });
      it("AC-8: with the buyer lists already kept, a thin seed's second ask goes at once with them and Bandcamp is still not called", async () => {
        keptBuyers = [5, 6];
        start();
        await waitFor(() => expect(sent.length).toBe(1));
        state("running", "thin");
        await waitFor(() => expect(sent.length).toBe(2));
        expect(sent[1]![2]).toEqual({ id: ID, seeds: ["a1"], buyers: [5, 6] });
        expect(reads).toEqual([]); expect(lookups).toEqual([]);
        expect(text()).toContain("Finding similar…"); expect(text()).not.toContain("This one is new to Bandpass.");
      });
    });

    describe("A5, AC-9: two lists are two lists", () => {
      it("a tab with a list keeps it when another tab's ask ends, when a list or a state that is not its own arrives, and when the links key changes", async () => {
        await opened();
        land([61, 62], {}, OTHER); state("failed", "server-away", OTHER); state("running", "thin", OTHER);
        await fakeBrowser.storage.local.set({ "recommend:likes:9": [link({ id: OTHER, seeds: ["a9"], title: "Nine", artist: "Band", at: NOW }), link()] });   // another tab's press
        await new Promise((r) => setTimeout(r, 30));
        expect(text()).toContain("Title 51"); expect(text()).toContain("Title 53"); expect(text()).not.toContain("Title 61");
        expect(slice0(handle!).receipt).toEqual({ message: "Like the album Untrue by Burial", accent: LIKE });
        expect(slice0(handle!).like!.status ?? null).toBeNull();
        expect(reads).toEqual([]); expect(sent.length).toBe(1); expect(announced).not.toContain("The server did not answer.");
      });
      it("AC-6: switching to another rail tab and back redraws what the page holds and asks nobody; the fragment leaves with the tab and comes back with it", async () => {
        await opened();
        const r = slice0(handle!);
        expect(r.recsActive).toBe(true); expect(r.accent).toEqual(LIKE); expect(r.applyLabel).toBe("Find similar"); expect(r.recs).toBeNull(); expect(r.filters).toEqual([]);
        expect(document.querySelectorAll(BLOCK_HOST_SELECTOR).length).toBe(1); expect(list().style.display).toBe("none");
        r.tabs!.onSwitch("recs");
        await waitFor(() => expect(text()).toContain("Title 1"));
        expect(location.hash).toBe(""); expect(slice0(handle!).accent).toEqual(RECS); expect(document.querySelectorAll(BLOCK_HOST_SELECTOR).length).toBe(1);
        slice0(handle!).tabs!.onSwitch("like");
        await waitFor(() => expect(text()).toContain("Title 51"));
        expect(location.hash).toBe(`#bandpass-like=${ID}`); expect(sent.length).toBe(1);
        slice0(handle!).tabs!.onSwitch("feed");
        await waitFor(() => expect(host()).toBeNull());
        expect(list().style.display).toBe(""); expect(location.hash).toBe("");
        // Live pass 2026-11-19: the page then reloads on the tab chosen, not on Like this.
        handle!.stop();
        handle = startRecommend(deps);
        await waitFor(() => expect(slice0(handle!).tabs).toMatchObject({ active: "feed" }));
        expect(sent.length).toBe(1);
      });
    });

    describe("A7: a press", () => {
      it("a card's More like this is the wiring's address for that card, and its press (pointerdown, or Enter) names the card by ids before the click navigates", async () => {
        await opened();
        const more = root().querySelector<HTMLAnchorElement>("a[aria-label='More like Title 51']")!;
        expect(more.target).toBe("_blank");
        expect(more.getAttribute("href")).toBe(`https://bandcamp.com/fan/feed#bandpass-like=${hex("a51")}`);
        expect(pressed).toEqual([]);                                                   // drawing a card writes nothing
        fireEvent.pointerDown(more); fireEvent.keyDown(more, { key: "Enter" });
        expect(pressed).toEqual([{ key: "a51", bandId: 61 }, { key: "a51", bandId: 61 }]);
      });
      it("Find similar writes the record at the press and sets the fragment; the record gains the answer's words when it lands; Reset drops the fragment and draws the links view; a record without words is not listed", async () => {
        menubar();
        await fakeBrowser.storage.local.remove("recommend:likes:9");
        start(null);
        await waitFor(() => expect(text()).toContain("Paste a link to find music like it."));
        expect(slice0(handle!).applyDisabled).toBe(true);
        await go();
        await waitFor(() => expect(sent.length).toBe(1));
        const id = sent[0]![2].id;
        expect(id).toMatch(/^[0-9a-f]{16}$/);
        expect(sent[0]).toEqual([9, seven, { id, seeds: ["a7"] }]);
        expect(lookups.length).toBe(1); expect(reads).toEqual([[seven, "keys"]]);
        expect(await stored()).toEqual([{ id, seeds: ["a7"], kind: "release", bandId: 3, title: "", artist: "", at: NOW }]);   // ids and no words yet
        expect(location.hash).toBe(`#bandpass-like=${id}`); expect(location.pathname).toBe("/fan/feed");
        expect(slice0(handle!).receipt?.message).toBe("Finding music like Seven"); expect(text()).toContain("Finding similar…");
        expect(announced[0]).toBe("Looking it up…"); expect(announced.filter((a) => a === "Finding similar…")).toEqual([]);   // a press's first line and its last
        land([51], { seed: { type: "a", title: "Seven (Deluxe)", artist: "Band" } }, id);
        await waitFor(() => expect(text()).toContain("Title 51"));
        expect(slice0(handle!).receipt?.message).toBe("Like the album Seven (Deluxe) by Band");
        await waitFor(async () => expect((await stored())![0]).toMatchObject({ id, title: "Seven (Deluxe)", artist: "Band" }));
        slice0(handle!).onReset();
        await waitFor(() => expect(recents()).not.toBeNull());
        expect(location.hash).toBe(""); expect(slice0(handle!).like!.draft).toBe(""); expect(text()).not.toContain("Title 51");
        const rows = [...recents()!.querySelectorAll<HTMLAnchorElement>("a")];
        expect(rows.map((a) => a.getAttribute("href"))).toEqual([`https://bandcamp.com/fan/feed#bandpass-like=${id}`]);
        expect(rows[0]!.textContent).toContain("Seven (Deluxe)"); expect(rows[0]!.target).toBe("_blank");
        expect((await stored())!.length).toBe(1);                                      // Reset forgets no link
        expect(sent.length).toBe(1);
        // A press whose answer never named it (ids, no words) is in the store, so its address resolves, and is not listed.
        await fakeBrowser.storage.local.set({ "recommend:likes:9": [link({ id: OTHER, seeds: ["a9"], title: "", artist: "" }), ...(await stored())!] });
        await waitFor(() => expect(recents()!.textContent).toContain("Recent: 1 ·"));
        expect(recents()!.querySelectorAll("a").length).toBe(1);
      });
      it("an artist or a label is named by the device's own lookup, at the press; its list's heading and its link say so", async () => {
        menubar();
        lookupAnswer = { ok: true, value: { kind: "label", key: null, bandId: 77, title: "Hyperdub", artist: "" } };
        deps.like!.read = async (seed, o) => { reads.push([seed, o.upTo]); return { stopped: "done", calls: 1, keys: ["a31", "a32"] }; };
        await fakeBrowser.storage.local.remove("recommend:likes:9");
        start(null);
        await waitFor(() => expect(text()).toContain("Paste a link to find music like it."));
        await go("https://hyperdub.bandcamp.com/music");
        await waitFor(() => expect(sent.length).toBe(1));
        const id = sent[0]![2].id;
        expect(await stored()).toEqual([{ id, seeds: ["a31", "a32"], kind: "label", bandId: 77, title: "Hyperdub", artist: "", at: NOW }]);
        land([51], { seed: undefined }, id);                                           // a set walk: the answer names no seed
        await waitFor(() => expect(text()).toContain("Title 51"));
        expect(slice0(handle!).receipt?.message).toBe("Like Hyperdub");
        expect((await stored())![0]!.title).toBe("Hyperdub");
      });
      it("Find similar's own refusals: an empty field is aria-disabled; a link that is not a seed says so without a call; a miss, a moved answer and a refusal say theirs, and the list on screen stays; a hit replaces it", async () => {
        await opened();
        expect(slice0(handle!).applyDisabled).toBe(true);
        await go("https://bandcamp.com/somefan");
        expect(slice0(handle!).like!.status).toBe("Paste a link to an album, a track, an artist or a label.");
        expect(lookups).toEqual([]);
        lookupAnswer = { ok: true, value: null };
        await go(LINK);
        await waitFor(() => expect(slice0(handle!).like!.status).toBe("Bandcamp's search did not find that page."));
        await go("https://band.bandcamp.com/music");
        await waitFor(() => expect(slice0(handle!).like!.status).toBe("Bandcamp's search did not find that artist. Paste one of their release links."));
        lookupAnswer = { ok: false, failure: { kind: "shape" } };
        await go(LINK);
        await waitFor(() => expect(slice0(handle!).like!.status).toBe("Bandcamp's search changed; Like this cannot look links up until Bandpass is updated."));
        expect(text()).toContain("Title 51"); expect(location.hash).toBe(`#bandpass-like=${ID}`); expect(sent.length).toBe(1);   // nothing was asked: the page still is its list
        expect(column(/^try again$/i)).toEqual([]);
        lookupAnswer = { ok: true, value: seven };
        await go(LINK);
        await waitFor(() => expect(sent.length).toBe(2));
        expect(text()).not.toContain("Title 51"); expect(text()).toContain("Finding similar…");
        expect(location.hash).toBe(`#bandpass-like=${sent[1]![2].id}`);
        state("running", undefined, sent[1]![2].id);
        expect(slice0(handle!).like!.status).toBe("Finding similar…"); expect(slice0(handle!).applyDisabled).toBe(true);
      });
      it("a seed with nothing to ask by says why, writes no record and asks nothing", async () => {
        await opened();
        const none = async (r: object, line: string) => { deps.like!.read = async () => r as never; await go(); await waitFor(() => expect(slice0(handle!).like!.status).toBe(line)); expect(sent.length).toBe(1); expect(slice0(handle!).applyDisabled).toBe(false); };
        await none({ stopped: "band-cap", calls: 0 }, "Band limit reached for today");
        await none({ stopped: "rate-limited", calls: 0, waitMs: 2 * 60_000 }, "Bandcamp asked Bandpass to slow down · resumes in 2 min");
        await none({ stopped: "done", calls: 1, keys: [] }, "Bandcamp lists no releases for this artist or label. Paste one of their release links.");
        await none({ stopped: "network", calls: 1 }, "Could not look it up. Try again.");
        expect((await stored())!.map((l) => l.id)).toEqual([ID]); expect(text()).toContain("Title 51");
      });
      it("review fixes: Reset during the read asks nothing and writes no record; no Cancel is offered anywhere (an ask of the server cannot be recalled); a new draft clears an old error", async () => {
        let release: () => void = () => undefined; let reading = false;
        deps.like!.read = async (seed, o) => { reading = true; await new Promise<void>((r) => { release = r; }); return { stopped: o.signal.aborted ? "cancelled" : "done", calls: 0, keys: [seed.key!] }; };
        await opened();
        await go();
        await waitFor(() => expect(reading).toBe(true));
        expect(slice0(handle!).applyDisabled).toBe(true); expect(buttons(/^cancel$/i)).toEqual([]); expect(slice0(handle!)).not.toHaveProperty("scanning");
        slice0(handle!).onReset();
        release();
        await new Promise((r) => setTimeout(r, 10));
        expect(sent.length).toBe(1); expect((await stored())!.map((l) => l.id)).toEqual([ID]);
        expect(slice0(handle!).like!.status ?? null).toBeNull();
        deps.like!.read = async () => ({ stopped: "network", calls: 1 });
        await go();
        await waitFor(() => expect(slice0(handle!).like!.status).toBe("Could not look it up. Try again."));
        expect(slice0(handle!).like!.tone).toBe("error");
        slice0(handle!).like!.onDraft!("https://other.bandcamp.com/album/x");
        expect(slice0(handle!).like!.status ?? null).toBeNull(); expect(slice0(handle!).applyDisabled).toBe(false);
      });
      it("T12: at a press, a thin seed has its buyer list read at once and the ids sent in a second ask; the return to Finding similar is not announced; a list that could not be read still asks, with none, and its reason is what is left", async () => {
        let release: () => void = () => undefined; buyersRead = async () => { await new Promise<void>((r) => { release = r; }); return { stopped: "done", calls: 1, keys: ["a7"], buyers: [5, 6, 7] }; };
        await fakeBrowser.storage.local.remove("recommend:likes:9");
        start(null);
        await waitFor(() => expect(text()).toContain("Paste a link to find music like it."));
        await go(); await waitFor(() => expect(sent.length).toBe(1));
        const id = sent[0]![2].id;
        state("running", "thin", OTHER);                                                // not this tab's list: nothing of it is read here
        expect(reads).toEqual([[seven, "keys"]]);
        state("running", undefined, id); state("running", "thin", id);
        await waitFor(() => expect(reads).toEqual([[seven, "keys"], [seven, "buyers"]]));
        expect(slice0(handle!).like!.status).toBe("This one is new to Bandpass. Reading who bought it…");
        expect(cachedAsked).toEqual([]);                                                 // a press reads; only a load looks at what is kept instead
        release();
        await waitFor(() => expect(sent.length).toBe(2));
        expect(sent[1]).toEqual([9, seven, { id, seeds: ["a7"], buyers: [5, 6, 7] }]);
        expect(slice0(handle!).like!.status).toBe("Finding similar…");
        expect(announced.filter((a) => a === "Finding similar…")).toEqual([]);
        expect(announced[0]).toBe("Looking it up…"); expect(announced).toContain("This one is new to Bandpass. Reading who bought it…");
        state("failed", "empty", id);
        expect(slice0(handle!).like!.status).toBe("Not enough fans who bought this are in Bandpass's data yet.");
        expect(text()).toContain("Not enough fans who bought this are in Bandpass's data yet."); expect(column(/^try again$/i)).toEqual([]);
        for (const [read, line] of [[{ stopped: "rate-limited", calls: 0, waitMs: 4 * 60_000 }, "Bandcamp asked Bandpass to slow down · resumes in 4 min"], [{ stopped: "changed", calls: 1 }, "Bandcamp's buyer list changed; Like this cannot read who bought this until Bandpass is updated."], [{ stopped: "band-cap", calls: 0 }, "Band limit reached for today · asking with what Bandpass has"]] as const) {
          sent.length = 0; buyersRead = async () => read;
          await go(); await waitFor(() => expect(sent.length).toBe(1)); state("running", "thin", id);   // the same seed again: the same record, the same id
          await waitFor(() => expect(sent.length).toBe(2));
          expect(sent[1]).toEqual([9, seven, { id, seeds: ["a7"], buyers: [] }]);
          expect(slice0(handle!).like!.status).toBe(line);
          announced.length = 0;
          state("failed", "empty", id);
          expect(slice0(handle!).like!.status).toBe(line); expect(slice0(handle!).like!.tone).toBe("error");
          expect(announced).toEqual([]);                                                  // said once, at the read; not again as the last line
        }
        expect((await stored())!.length).toBe(1);
      });
    });

    describe("States: an ask that comes to nothing", () => {
      it("T13, task 0.5: each code draws its own sentence once, in the rail and in the column where the list would be; a failure's one button is Try again, and nothing offers a walk in this browser", async () => {
        const cases: Array<[string, string, boolean]> = [
          ["server-away", "The server did not answer.", true], ["not-connected", "This device is no longer connected. Check Sync on the options page.", true],
          ["too-many", "Too many requests just now. Try again in a minute.", true], ["no-data", "No data yet. The server builds it overnight.", true],
          ["busy", "A Find similar is already running.", true], ["worker: TypeError", "Finding similar failed.", true],
          ["empty", "Not enough fans who bought this are in Bandpass's data yet.", false], ["all-yours", "Everything similar is already yours or hidden.", false],
        ];
        for (const [code, line, button] of cases) {
          start(); await waitFor(() => expect(sent.length).toBe(1));
          announced.length = 0;
          state("running"); state("failed", code);
          const like = slice0(handle!).like!;
          expect(like.status, code).toBe(line); expect(like.tone).toBe("error"); expect(like).not.toHaveProperty("action");
          expect(text(), code).toContain(line);
          expect(column(/^try again$/i).length, code).toBe(button ? 1 : 0);
          expect(buttons(/use this browser|^cancel$/i), code).toEqual([]); expect(JSON.stringify(slice0(handle!))).not.toMatch(/this browser/i);
          expect(announced.filter((a) => a === line).length, code).toBe(1);
          expect(recents()).toBeNull();                                                 // the column says what happened, not the links
          expect((await stored())!.map((l) => l.id)).toEqual([ID]);                     // "A seed the server no longer knows": the link stays
          handle!.stop(); handle = null; document.body.innerHTML = fixture; sent.length = 0;
        }
      });
      it("Try again asks for the same list again by its record: no second search and nothing read of Bandcamp; while it asks the button is gone; not connected any more, it says so and stays", async () => {
        start(); await waitFor(() => expect(sent.length).toBe(1));
        state("failed", "server-away");
        column(/^try again$/i)[0]!.click();
        await waitFor(() => expect(sent.length).toBe(2));
        expect(sent[1]).toEqual(sent[0]); expect(lookups).toEqual([]); expect(reads).toEqual([]);
        expect(slice0(handle!).like!.status).toBe("Finding similar…"); expect(slice0(handle!).like!.tone ?? null).toBeNull();
        expect(column(/^try again$/i)).toEqual([]); expect(text()).toContain("Finding similar…");
        state("failed", "too-many");
        deps.like!.connected = async () => false;
        column(/^try again$/i)[0]!.click();
        await waitFor(() => expect(slice0(handle!).like!.status).toBe("This device is no longer connected. Check Sync on the options page."));
        expect(sent.length).toBe(2); expect(column(/^try again$/i).length).toBe(1);
        deps.like!.connected = async () => true;
        column(/^try again$/i)[0]!.click();
        await waitFor(() => expect(sent.length).toBe(3));
        land();
        await waitFor(() => expect(text()).toContain("Title 51"));
        expect(column(/^try again$/i)).toEqual([]); expect(slice0(handle!).like!.status ?? null).toBeNull();
      });
      it("T13: an answer that never comes ends on the server's sentence with Try again, by the page's own clock", async () => {
        start(); await waitFor(() => expect(sent.length).toBe(1));
        vi.useFakeTimers();
        try {
          state("running");
          vi.advanceTimersByTime(20_001);
          expect(slice0(handle!).like!.status).toBe("The server did not answer."); expect(column(/^try again$/i).length).toBe(1);
        } finally { vi.useRealTimers(); }
      });
      it("a press while this device is no longer connected, or its token no longer works, asks nothing of Bandcamp or the server and says so; the list on screen stays", async () => {
        await opened();
        for (const conn of [false, "refused"] as const) {
          deps.like!.connected = async () => conn;
          slice0(handle!).like!.onDraft!(""); await go();
          await waitFor(() => expect(slice0(handle!).like!.status).toBe("This device is no longer connected. Check Sync on the options page."));
          expect(slice0(handle!).like!.tone).toBe("error");
        }
        expect(sent.length).toBe(1); expect(reads).toEqual([]); expect(lookups).toEqual([]); expect(text()).toContain("Title 51");
      });
      it("AC-19, 023: a For you read never disables Find similar, nor a Find similar the read: they share no model", async () => {
        await opened();
        for (const cb of states) cb({ type: "generateState", state: "running" });
        slice0(handle!).like!.onDraft!(LINK);
        expect(slice0(handle!).applyDisabled).toBe(false);
        await go(); await waitFor(() => expect(sent.length).toBe(2));
        for (const cb of states) cb({ type: "generateState", state: "done" });
        await fakeBrowser.storage.local.set({ "recommend:result:9": { ...result(), generatedAt: NOW - 60_000 } });   // fresh: the switch itself asks nothing
        slice0(handle!).tabs!.onSwitch("recs");
        expect(slice0(handle!).applyDisabled).toBe(false);
        generated.length = 0; slice0(handle!).onApply();
        expect(generated.length).toBe(1);
      });
    });

    describe("A8, AC-10: the links view", () => {
      const two = () => [link(), link({ id: OTHER, seeds: ["a2"], bandId: 12, title: "Two", artist: "Other", at: NOW - 86_400_000 * 3 })];
      it("with no list chosen the column lists the last requests, newest first, each a link to its list in a new tab; with none it is 019's line", async () => {
        menubar();
        await fakeBrowser.storage.local.set({ "recommend:likes:9": two() });
        start(null);
        await waitFor(() => expect(recents()).not.toBeNull());
        const rows = [...recents()!.querySelectorAll<HTMLAnchorElement>("a")];
        expect(rows.map((a) => a.textContent)).toEqual(["UntrueBurial5 h ago", "TwoOther3 d ago"]);
        expect(rows.map((a) => a.getAttribute("href"))).toEqual([`https://bandcamp.com/fan/feed#bandpass-like=${ID}`, `https://bandcamp.com/fan/feed#bandpass-like=${OTHER}`]);
        expect(rows.every((a) => a.target === "_blank")).toBe(true);
        expect(recents()!.textContent).toContain("Recent: 2 ·");
        expect(text()).not.toContain("Paste a link to find music like it.");
        expect(sent).toEqual([]); expect(slice0(handle!).receipt).toBeNull(); expect(slice0(handle!).shown).toBe(0);
        // Another tab's request shows up here: this view re-reads the links.
        await fakeBrowser.storage.local.set({ "recommend:likes:9": [link({ id: "00000000000000cc", seeds: ["a3"], title: "Three", artist: "", at: NOW }), ...two()] });
        await waitFor(() => expect(recents()!.textContent).toContain("Recent: 3 ·"));
        handle!.stop(); document.body.innerHTML = fixture;
        await fakeBrowser.storage.local.remove("recommend:likes:9");
        start(null);
        await waitFor(() => expect(text()).toContain("Paste a link to find music like it."));
        expect(recents()).toBeNull();
      });
      it("Clear empties the store and says Cleared with Undo in the head's place; Undo restores every link, with a request made since on top; the offer ends on its own", async () => {
        menubar();
        await fakeBrowser.storage.local.set({ "recommend:likes:9": two() });
        start(null);
        await waitFor(() => expect(recents()).not.toBeNull());
        column(/^clear$/i)[0]!.click();
        await waitFor(async () => expect(await stored()).toBeUndefined());
        await waitFor(() => expect(recents()!.textContent).toContain("Cleared ·"));
        expect(recents()!.querySelectorAll("a").length).toBe(0);
        expect(announced.some((a) => /cleared/i.test(a))).toBe(true);
        const since = link({ id: "00000000000000cc", seeds: ["a3"], title: "Three", artist: "", at: NOW });
        await fakeBrowser.storage.local.set({ "recommend:likes:9": [since] });          // a press in another tab, before Undo
        column(/^undo$/i)[0]!.click();
        await waitFor(async () => expect((await stored())?.map((l) => l.id)).toEqual(["00000000000000cc", ID, OTHER]));
        await waitFor(() => expect(recents()!.textContent).toContain("Recent: 3 ·"));
        expect(column(/^undo$/i)).toEqual([]);
        vi.useFakeTimers();
        try {
          column(/^clear$/i)[0]!.click();
          expect(column(/^undo$/i).length).toBe(1);
          vi.advanceTimersByTime(10_001);
          expect(column(/^undo$/i)).toEqual([]); expect(recents()).toBeNull(); expect(text()).toContain("Paste a link to find music like it.");
        } finally { vi.useRealTimers(); }
      });
    });

    describe("the list on screen", () => {
      it("a card's reason reads k of n, or the plain form for a set walk; its story line names the seed; plays carry the engine and order's code (027 B4) as an album run; a night more than three days old is said", async () => {
        cached.set("a51", { ...cached.get("a1")!, key: "a51", id: 51, albumId: 51 });
        start(); await waitFor(() => expect(sent.length).toBe(1));
        land([51, 52], { releases: [{ ...rel(51), shared: 0, reason: { form: "bought", fans: 3, of: 37 } }, { ...rel(52), neighbours: 0, shared: 0, reason: { form: "bought" } }] });
        await waitFor(() => expect(text()).toContain("Title 51"));
        expect(text()).toContain("3 of 37 fans who bought it also bought this"); expect(text()).toContain("Fans who bought it also bought this");
        expect(text()).toContain("Fans of Untrue also bought this."); expect(text()).not.toContain("Fans like you");   // live pass 2026-11-19
        expect(slice0(handle!).onNewOnly).toBeUndefined();                              // no Unheard only on this tab (live pass 2026-11-10)
        buttons(/^play$/i)[0]!.click();
        await waitFor(() => expect(plays.length).toBe(1));
        expect(plays[0]![2]).toBe("like@027.1"); expect(plays[0]![1].map((c) => c.key)).toEqual(["a51", "a52"]);
        expect(reasonText({ form: "bought", fans: 1, of: 5 })).toBe("1 of 5 fans who bought it also bought this");
        handle!.stop(); document.body.innerHTML = fixture; sent.length = 0; plays.length = 0;
        start(); await waitFor(() => expect(sent.length).toBe(1));
        land([51], { nightAt: Date.UTC(2025, 8, 4, 12), seed: { type: "t", title: "Archangel", artist: "Burial" } });
        await waitFor(() => expect(text()).toContain("Title 51"));
        expect(slice0(handle!).like!.note).toBe("Last built 4 Sep");
        expect(slice0(handle!).receipt?.message).toBe("Like the track Archangel by Burial");
        buttons(/^play$/i)[0]!.click();
        await waitFor(() => expect(plays.length).toBe(1));
        expect(plays[0]![2]).toBe("like@027.1");
      });
      it("Reset clears the field and the list and returns to the links view; Recommendations off takes the tabs away", async () => {
        menubar();
        await opened();
        slice0(handle!).like!.onDraft!("https://x.bandcamp.com/album/y");
        slice0(handle!).onReset();
        await waitFor(() => expect(recents()).not.toBeNull());
        expect(slice0(handle!).like!.draft).toBe(""); expect(location.hash).toBe(""); expect(text()).not.toContain("Title 51");
        await fakeBrowser.storage.local.set({ settings: settings({ recommend: false }) });
        await waitFor(() => expect(slice0(handle!).tabs).toBeNull());
        expect(host()).toBeNull(); expect(list().style.display).toBe("");
        expect((await stored())!.map((l) => l.id)).toEqual([ID]);                       // Switch-off story: the links stay stored and return with the switch
      });
    });

    describe("026 C1, 027 B3, B4: the order of the list on screen (AC-14, AC-15, AC-21)", () => {
      const ui = async () => (await fakeBrowser.storage.local.get("recommend:ui:9"))["recommend:ui:9"] as { tab: string; likeOrder?: string };
      const titles = () => [...text().matchAll(/Title (\d+)/g)].map((m) => Number(m[1])).filter((n, i, all) => all.indexOf(n) === i);
      const group = () => slice0(handle!).orderGroup;

      it("three orders, on the Like this tab only: List order, Blended (which does not reverse) and Your taste; For you and the Feed tab get none", async () => {
        await opened();
        const s = slice0(handle!);
        expect(s.orders).toEqual([
          { id: "list", label: "List order", names: { forward: "List order", reversed: "List order" }, reversible: false },
          { id: "blended", label: "Blended", names: { forward: "Blended, the list and your taste together", reversed: "Blended, the list and your taste together" }, reversible: false },
          { id: "taste", label: "Your taste", names: { forward: "Closest to your taste first", reversed: "Furthest from your taste first" } }]);
        expect(s.order).toBe("list"); expect(s.orderReversed).toBe(false); expect(group()).toEqual({ blocked: false, line: null });
        s.tabs!.onSwitch("recs");
        await waitFor(() => expect(slice0(handle!).tabs!.active).toBe("recs"));
        expect(slice0(handle!).orders).toBeUndefined(); expect(slice0(handle!).onOrder).toBeUndefined(); expect(slice0(handle!).orderGroup).toBeUndefined();
        slice0(handle!).tabs!.onSwitch("feed");
        await waitFor(() => expect(slice0(handle!).tabs!.active).toBe("feed"));
        expect(slice0(handle!).orders).toBeUndefined();
      });

      it("a press keeps the list drawn: the mark stays on the order the list is in and the group says it is sorting; the list re-orders when the worker's re-cut lands, with the count said, the pages read kept and the choice remembered", async () => {
        start(); await waitFor(() => expect(sent.length).toBe(1));
        const thirty = Array.from({ length: 30 }, (_, i) => 51 + i);
        land(thirty); await waitFor(() => expect(text()).toContain("Title 51"));
        sentinelCb!(); await waitFor(() => expect(titles().length).toBe(30));
        slice0(handle!).onOrder!("taste");
        expect(sent.length).toBe(2);
        expect(sent[1]).toEqual([9, { kind: "release", key: "a1", bandId: 11, title: "Untrue", artist: "Burial" }, { id: ID, seeds: ["a1"], order: "taste" }]);
        expect(slice0(handle!).order).toBe("list");                                      // AC-15: the mark is where the list is
        expect(group()).toEqual({ blocked: true, line: "Sorting by your taste…" });
        expect(announced.at(-1)).toBe("Sorting by your taste…");
        expect(text()).toContain("Title 51"); expect(text()).not.toContain("Finding similar…");
        slice0(handle!).onOrder!("blended"); slice0(handle!).onOrder!("list");            // a blocked group takes no press
        expect(sent.length).toBe(2);
        state("running");                                                                 // the worker had slept and asks /like again first: the list still stays
        expect(text()).toContain("Title 51"); expect(group()!.blocked).toBe(true);
        land([...thirty].reverse(), { order: "taste", scored: 28, of: 30 });
        await waitFor(() => expect(slice0(handle!).order).toBe("taste"));
        expect(titles()).toEqual([...thirty].reverse());                                  // re-ordered, and all thirty still drawn
        expect(group()).toEqual({ blocked: false, line: "Sorted by your taste, 28 of 30 scored" });
        expect(announced.at(-1)).toBe("Sorted by your taste, 28 of 30 scored");
        expect(announced).not.toContain("Found similar music, again");
        expect(announced.filter((a) => a === "Found similar music").length).toBe(1);     // an order is not a new search
        expect((await ui()).likeOrder).toBe("taste");
        expect(slice0(handle!).receipt?.message).toBe("Like the album Untrue by Burial");
      });

      it("live pass 2026-12-03: a re-cut of the same list (an order press, and an engine press that brings the same cards back) queues no detail or buyer-list fetch a second time", async () => {
        await opened();
        await waitFor(() => expect(releasesAsked.length).toBeGreaterThan(0));
        const releases0 = releasesAsked.length, collectors0 = collectorsAsked.length;
        slice0(handle!).onOrder!("taste"); land([53, 52, 51], { order: "taste", scored: 3, of: 3 });
        await waitFor(() => expect(slice0(handle!).order).toBe("taste"));
        slice0(handle!).like!.onEngine!("near"); land([52, 51, 53], { engine: "near", releases: [52, 51, 53].map((n) => ({ ...rel(n), neighbours: 0, shared: 0, reason: { form: "near" } })), order: "taste", scored: 3, of: 3 });
        await waitFor(() => expect(slice0(handle!).like!.engine).toBe("near"));
        await new Promise((r) => setTimeout(r, 50));
        expect(releasesAsked.length).toBe(releases0); expect(collectorsAsked.length).toBe(collectors0);
      });
      it("Your taste pressed again reverses; Blended and List order pressed again ask nothing; each says what it did", async () => {
        await opened();
        slice0(handle!).onOrder!("taste"); land([53, 52, 51], { order: "taste", scored: 3, of: 3 });
        await waitFor(() => expect(slice0(handle!).order).toBe("taste"));
        slice0(handle!).onOrder!("taste");
        expect(sent.at(-1)![2]).toEqual({ id: ID, seeds: ["a1"], order: "taste", reversed: true });
        land([51, 52, 53], { order: "taste", reversed: true, scored: 3, of: 3 });
        await waitFor(() => expect(slice0(handle!).orderReversed).toBe(true));
        expect(announced.at(-1)).toBe("Furthest from your taste first, 3 of 3 scored");
        slice0(handle!).onOrder!("blended");
        expect(sent.at(-1)![2]).toEqual({ id: ID, seeds: ["a1"], order: "blended" });
        land([52, 51, 53], { order: "blended", scored: 2, of: 3 });
        await waitFor(() => expect(slice0(handle!).order).toBe("blended"));
        expect(slice0(handle!).orderReversed).toBe(false);
        expect(announced.at(-1)).toBe("Blended, the list and your taste together, 2 of 3 scored");
        expect(group()).toEqual({ blocked: false, line: "Blended, 2 of 3 scored" });
        const n = sent.length;
        slice0(handle!).onOrder!("blended"); expect(sent.length).toBe(n);
        slice0(handle!).onOrder!("list");
        expect(sent.at(-1)![2]).toEqual({ id: ID, seeds: ["a1"] });
        expect(group()).toEqual({ blocked: true, line: null });                           // nothing to say while the engine's own order is put back
        land([51, 52, 53], { order: "list" });
        await waitFor(() => expect(slice0(handle!).order).toBe("list"));
        expect(announced.at(-1)).toBe("List order"); expect(group()).toEqual({ blocked: false, line: null });
        slice0(handle!).onOrder!("list"); expect(sent.length).toBe(n + 1);
        slice0(handle!).onOrder!("nonsense"); expect(sent.length).toBe(n + 1);
      });

      it("an order that cannot answer leaves the list as it was and says so once: 026's sentences, the server's own, and an answer that never comes", async () => {
        await opened();
        slice0(handle!).onOrder!("taste");
        land([53, 52, 51], { order: "list", tasteWhy: "none" });                          // the worker's list in the engine's order: not taken
        await waitFor(() => expect(group()!.blocked).toBe(false));
        expect(titles()).toEqual([51, 52, 53]); expect(slice0(handle!).order).toBe("list");
        expect(group()!.line).toBe("Your taste is built overnight. Nothing to sort by yet.");
        expect(announced.filter((a) => a === "Your taste is built overnight. Nothing to sort by yet.").length).toBe(1);
        slice0(handle!).onOrder!("blended");
        expect(group()).toEqual({ blocked: true, line: "Sorting by your taste…" });       // a new press clears the old sentence
        state("failed", "server-away");
        expect(group()).toEqual({ blocked: false, line: "The server did not answer." });
        expect(titles()).toEqual([51, 52, 53]); expect(column(/^try again$/i).length).toBe(0);   // the list is there: no button in its place
        expect(slice0(handle!).like!.status).toBeNull();
        vi.useFakeTimers();
        try {
          slice0(handle!).onOrder!("taste");
          vi.advanceTimersByTime(20_001);
          expect(group()).toEqual({ blocked: false, line: "The server did not answer." });
        } finally { vi.useRealTimers(); }
        expect(titles()).toEqual([51, 52, 53]);
        for (const [why, line] of [["away", "Your taste: the server did not answer"], ["not-connected", "Your taste needs the Bandpass server."]] as const) {
          slice0(handle!).onOrder!("taste"); land([53], { order: "list", tasteWhy: why });
          expect(group()!.line).toBe(line);
        }
      });

      it("the order is remembered a device: the next load asks in it; a remembered order that cannot answer draws the engine's order and says so once", async () => {
        await fakeBrowser.storage.local.set({ "recommend:ui:9": { tab: "like", unheard: false, purchasable: false, albumsOnly: false, likeOrder: "blended" } });
        start(); await waitFor(() => expect(sent.length).toBe(1));
        expect(sent[0]![2]).toEqual({ id: ID, seeds: ["a1"], order: "blended" });
        expect(slice0(handle!).order).toBe("blended");                                    // no list yet: the mark is the remembered choice
        land([51, 52], { order: "list", tasteWhy: "none" });
        await waitFor(() => expect(text()).toContain("Title 51"));
        expect(slice0(handle!).order).toBe("list");
        expect(group()).toEqual({ blocked: false, line: "Your taste is built overnight. Nothing to sort by yet." });
        expect(announced.filter((a) => a.includes("Nothing to sort by yet")).length).toBe(1);
        expect((await ui()).likeOrder).toBe("blended");                                   // still the choice: the next night may answer it
        handle!.stop(); document.body.innerHTML = fixture; sent.length = 0;
        start(); await waitFor(() => expect(sent.length).toBe(1));
        land([52, 51], { order: "blended", scored: 2, of: 2 });
        await waitFor(() => expect(text()).toContain("Title 51"));
        expect(slice0(handle!).order).toBe("blended"); expect(group()!.line).toBe("Blended, 2 of 2 scored");
        // With no list on screen a press only moves the remembered choice.
        slice0(handle!).onReset();
        await waitFor(() => expect(text()).not.toContain("Title 51"));
        const n = sent.length;
        slice0(handle!).onOrder!("taste");
        expect(sent.length).toBe(n); expect(slice0(handle!).order).toBe("taste");
        await waitFor(async () => expect((await ui()).likeOrder).toBe("taste"));
      });

      it("B4: a play says the engine and the order in force, and a thin seed's second ask keeps the order", async () => {
        cached.set("a51", { ...cached.get("a1")!, key: "a51", id: 51, albumId: 51 });
        await opened();
        const origin = async () => { plays.length = 0; buttons(/^play$/i)[0]!.click(); await waitFor(() => expect(plays.length).toBe(1)); buttons(/^pause$/i)[0]?.click(); return plays[0]![2]; };
        expect(await origin()).toBe("like@027.1");
        slice0(handle!).onOrder!("blended"); land([51, 52], { order: "blended", scored: 1, of: 2 });
        await waitFor(() => expect(slice0(handle!).order).toBe("blended"));
        expect(await origin()).toBe("like@027.2");
        slice0(handle!).onOrder!("taste"); land([51, 52], { order: "taste", scored: 1, of: 2 });
        await waitFor(() => expect(slice0(handle!).order).toBe("taste"));
        expect(await origin()).toBe("like@027.3");
        // A reopened list in the remembered order: the worker's thin answer is followed by the buyers' ask, in the same order.
        handle!.stop(); document.body.innerHTML = fixture; sent.length = 0; keptBuyers = [5, 6];
        start(); await waitFor(() => expect(sent.length).toBe(1));
        expect(sent[0]![2]).toEqual({ id: ID, seeds: ["a1"], order: "taste" });
        state("running", "thin");
        await waitFor(() => expect(sent.length).toBe(2));
        expect(sent[1]![2]).toEqual({ id: ID, seeds: ["a1"], buyers: [5, 6], order: "taste" });
      });
    });

    describe("027 C6: Similar by, the engine switch (AC-16 to AC-18, AC-21)", () => {
      const ui = async () => (await fakeBrowser.storage.local.get("recommend:ui:9"))["recommend:ui:9"] as { likeEngine?: string; likeOrder?: string };
      const titles = () => [...text().matchAll(/Title (\d+)/g)].map((m) => Number(m[1])).filter((n, i, all) => all.indexOf(n) === i);
      const nearRel = (ns: number[]) => ns.map((n) => ({ ...rel(n), neighbours: 0, shared: 0, reason: { form: "near" } }));
      const like = () => slice0(handle!).like!;

      it("two engines under the field on the Like this tab only, Fans also bought marked; For you and the Feed tab get none", async () => {
        await opened();
        expect(like().engines).toEqual([{ id: "walk", label: "Fans also bought" }, { id: "near", label: "Nearby albums" }]);
        expect(like().engine).toBe("walk"); expect(like().engineGroup).toEqual({ blocked: false, line: null });
        slice0(handle!).tabs!.onSwitch("recs");
        await waitFor(() => expect(slice0(handle!).tabs!.active).toBe("recs"));
        expect(slice0(handle!).like).toBeNull();
      });

      it("a press with a list asks again by the record with the other engine and the remembered order; the column says Finding similar…, both groups wait; the answer replaces the list, is announced and remembered", async () => {
        await fakeBrowser.storage.local.set({ "recommend:ui:9": { tab: "like", unheard: false, purchasable: false, albumsOnly: false, likeOrder: "blended" } });
        start(); await waitFor(() => expect(sent.length).toBe(1));
        land([51, 52], { order: "blended", scored: 1, of: 2 }); await waitFor(() => expect(text()).toContain("Title 51"));
        like().onEngine!("near");
        expect(sent.length).toBe(2);
        expect(sent[1]).toEqual([9, { kind: "release", key: "a1", bandId: 11, title: "Untrue", artist: "Burial" }, { id: ID, seeds: ["a1"], order: "blended", engine: "near" }]);
        expect(text()).toContain("Finding similar…"); expect(text()).not.toContain("Title 51");
        expect(like().engineGroup!.blocked).toBe(true); expect(slice0(handle!).orderGroup!.blocked).toBe(true);
        expect(like().engine).toBe("walk");                                                // the mark is where the list drawn is from
        like().onEngine!("walk"); slice0(handle!).onOrder!("taste");
        expect(sent.length).toBe(2);                                                       // a group that waits takes no press
        land([61, 62], { engine: "near", releases: nearRel([61, 62]), order: "blended", scored: 2, of: 2 });
        await waitFor(() => expect(text()).toContain("Title 61"));
        expect(titles()).toEqual([61, 62]);
        expect(like().engine).toBe("near"); expect(like().engineGroup).toEqual({ blocked: false, line: null });
        expect(announced.at(-1)).toBe("Found similar music");
        expect((await ui()).likeEngine).toBe("near");
        // The card says why it is here: close to the seed in the model, and the company it was bought in.
        expect(text()).toContain("Close to Untrue in Bandpass's model"); expect(text()).toContain("Bought in the same company as Untrue.");
        expect(text()).not.toMatch(/also bought this/);
      });

      it("Nearby albums cannot answer on a press: the kept list is drawn again with the mark on its engine, the sentence under the switch once, and the remembered engine back to the one drawn", async () => {
        await opened();
        for (const [code, line] of [["near-none", "Nearby albums are made with each week's model. None yet."], ["near-seed", "This one is not in the model yet. It needs five buyers."]] as const) {
          like().onEngine!("near");
          expect(text()).toContain("Finding similar…");
          state("failed", code);
          await waitFor(() => expect(text()).toContain("Title 51"));
          expect(like().engine).toBe("walk"); expect(like().engineGroup).toEqual({ blocked: false, line });
          expect(announced.filter((a) => a === line).length).toBe(1);
          expect(slice0(handle!).like!.status).toBeNull(); expect(column(/^try again$/i).length).toBe(0);
          expect((await ui()).likeEngine).toBe("walk");
          announced.length = 0;
        }
        // An answer that never comes: the same, by the tab's own clock.
        vi.useFakeTimers();
        try { like().onEngine!("near"); vi.advanceTimersByTime(20_001); } finally { vi.useRealTimers(); }
        await waitFor(() => expect(text()).toContain("Title 51"));
        expect(like().engineGroup!.line).toBe("The server did not answer.");
      });

      it("a load in a remembered engine that cannot answer asks the walk once and says so once with that list; the choice stays remembered", async () => {
        await fakeBrowser.storage.local.set({ "recommend:ui:9": { tab: "like", unheard: false, purchasable: false, albumsOnly: false, likeEngine: "near" } });
        start(); await waitFor(() => expect(sent.length).toBe(1));
        expect(sent[0]![2]).toEqual({ id: ID, seeds: ["a1"], engine: "near" });
        expect(like().engine).toBe("near");                                                // no list yet: the mark is the choice
        state("running"); state("failed", "near-none");
        await waitFor(() => expect(sent.length).toBe(2));
        expect(sent[1]![2]).toEqual({ id: ID, seeds: ["a1"] });
        land([51, 52]);
        await waitFor(() => expect(text()).toContain("Title 51"));
        expect(like().engine).toBe("walk");
        expect(like().engineGroup!.line).toBe("Nearby albums are made with each week's model. None yet.");
        expect(announced.filter((a) => a.includes("None yet")).length).toBe(1);
        expect((await ui()).likeEngine).toBe("near");
        expect(sent.length).toBe(2);
      });

      it("with no list on screen a press only moves the remembered choice; a play says the engine and the order in force (like@027.4 to .6)", async () => {
        cached.set("a61", { ...cached.get("a1")!, key: "a61", id: 61, albumId: 61 });
        start(null);
        await waitFor(() => expect(slice0(handle!).tabs).not.toBeNull());
        like().onEngine!("near");
        expect(sent.length).toBe(0); expect(like().engine).toBe("near");
        await waitFor(async () => expect((await ui()).likeEngine).toBe("near"));
        handle!.stop(); document.body.innerHTML = fixture; sent.length = 0;
        start(); await waitFor(() => expect(sent.length).toBe(1));
        expect(sent[0]![2]).toEqual({ id: ID, seeds: ["a1"], engine: "near" });
        land([61], { engine: "near", releases: nearRel([61]) });
        await waitFor(() => expect(text()).toContain("Title 61"));
        const origin = async () => { plays.length = 0; buttons(/^play$/i)[0]!.click(); await waitFor(() => expect(plays.length).toBe(1)); buttons(/^pause$/i)[0]?.click(); return plays[0]![2]; };
        expect(await origin()).toBe("like@027.4");
        slice0(handle!).onOrder!("blended"); land([61], { engine: "near", releases: nearRel([61]), order: "blended", scored: 1, of: 1 });
        await waitFor(() => expect(slice0(handle!).order).toBe("blended"));
        expect(sent.at(-1)![2]).toEqual({ id: ID, seeds: ["a1"], order: "blended", engine: "near" });   // an order press keeps the engine
        expect(await origin()).toBe("like@027.5");
        slice0(handle!).onOrder!("taste"); land([61], { engine: "near", releases: nearRel([61]), order: "taste", scored: 1, of: 1 });
        await waitFor(() => expect(slice0(handle!).order).toBe("taste"));
        expect(await origin()).toBe("like@027.6");
      });
    });

    describe("027 AC-4: not connected, there is no Like this", () => {
      const more = () => root().querySelectorAll("a[aria-label^='More like']").length;
      it("a For you card draws More like this only while Like this exists, and nothing else of the card moves", async () => {
        await fakeBrowser.storage.local.set({ "recommend:ui:9": { tab: "recs", unheard: false, purchasable: false, albumsOnly: false } });
        start(null);
        await waitFor(() => expect(text()).toContain("Title 1"));
        expect(more()).toBe(20);
        const strip = () => { const d = document.createElement("div"); d.innerHTML = root().innerHTML; for (const a of d.querySelectorAll("a[aria-label^='More like']")) { const dot = a.previousElementSibling; if (dot?.textContent === "·") dot.remove(); a.remove(); } return d.innerHTML; };   // the link, and the dot that sets it off
        const withLinks = strip();
        handle!.stop(); document.body.innerHTML = fixture;
        delete deps.like;                                                             // a page with no Like this wiring: likeOn is false
        handle = startRecommend(deps);
        await waitFor(() => expect(text()).toContain("Title 1"));
        expect(more()).toBe(0);
        expect(root().innerHTML).toBe(withLinks);
      });
      it("the tab row is drawn from the last known connection, with no call to anyone; not connected, there is no Like tab, a stored choice of it draws Bandcamp's feed, and a list's address asks nothing", async () => {
        start(null);
        await waitFor(() => expect(slice0(handle!).tabs).toMatchObject({ active: "like", like: true }));
        expect(sent).toEqual([]); expect(lookups).toEqual([]); expect(reads).toEqual([]); expect(generated).toEqual([]);
        handle!.stop(); document.body.innerHTML = fixture;
        deps.connected = async () => false;
        start();                                                                      // on a list's own address
        await new Promise((r) => setTimeout(r, 150));
        expect(slice0(handle!).tabs).toBeNull(); expect(host()).toBeNull(); expect(list().style.display).toBe("");
        expect(sent).toEqual([]);
        expect(((await fakeBrowser.storage.local.get("recommend:ui:9"))["recommend:ui:9"] as { tab: string }).tab).toBe("like");   // the choice is kept for when the connection is back
      });
      it("a disconnect mid-visit keeps the tab and the list it has drawn, under one line said once, until the next load", async () => {
        await opened();
        announced.length = 0;
        connChanged!(false);
        expect(slice0(handle!).tabs).toMatchObject({ active: "like", like: true });
        expect(text()).toContain("Title 51");
        expect(slice0(handle!).like!.status).toBe("Like this needs the Bandpass server.");
        connChanged!(false);
        expect(announced).toEqual(["Like this needs the Bandpass server."]);
        handle!.stop(); document.body.innerHTML = fixture; sent.length = 0;
        deps.connected = async () => false;                                           // the next load
        start();
        await new Promise((r) => setTimeout(r, 150));
        expect(slice0(handle!).tabs).toBeNull(); expect(host()).toBeNull(); expect(sent).toEqual([]);
      });
      it("with no list on screen the tab row is corrected quietly: the Like tab goes with the connection and comes back with it", async () => {
        await fakeBrowser.storage.local.remove("recommend:likes:9");
        deps.connected = async () => "refused";                                      // For you is not there; Like this is
        start(null);
        await waitFor(() => expect(text()).toContain("Paste a link to find music like it."));
        announced.length = 0;
        connChanged!(false);
        expect(slice0(handle!).tabs).toBeNull(); expect(host()).toBeNull(); expect(list().style.display).toBe("");
        connChanged!(true);
        await waitFor(() => expect(slice0(handle!).tabs).toMatchObject({ active: "like", like: true }));
        expect(announced).toEqual([]);
      });
    });
  });
});
