import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { ALL_PAGES } from "./allPages";
import { RAIL_HOST_SELECTOR } from "../rail/mount";
import { setBackground, setEnabled } from "../storage/settings";
import { MARKS_HOST_SELECTOR } from "../marks/artMarks";
import { EXTRAS_HOST_SELECTOR } from "../wishlist/cards";
import { findResultsContainer } from "../host/discover";
import { PAGE_STATE } from "../messages";
import { handlePageState, HANDOVER_EVENT, startBandpass, type Controller } from "./run";
import { bandPage } from "./bandPage";
import { ART_HOST_SELECTOR } from "../wishlist/cards";

const fixture = readFileSync(path.resolve(process.cwd(), "src/host/__fixtures__/feed.html"), "utf8");
const FEED = new URL("https://bandcamp.com/examplefan/feed");
const ALBUM = new URL("https://scissorandthread.bandcamp.com/album/leland");
const getURL = (p: string) => `chrome-extension://abc/${p}`;
const hosts = () => document.querySelectorAll(RAIL_HOST_SELECTOR).length;
function addPageData() {
  const blob = JSON.stringify({ fan_info: { fan_id: 1 }, feed: { oldest_story_date: 1, newest_story_date: 2, following_bands: {} }, track_list: [] });
  const pd = document.createElement("div"); pd.id = "pagedata"; pd.setAttribute("data-blob", blob); document.body.prepend(pd);
}

let controller: Controller | undefined;

describe("startBandpass", () => {
  beforeEach(() => {
    fakeBrowser.reset();
    vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
    vi.stubGlobal("IntersectionObserver", class { observe() {} unobserve() {} disconnect() {} });
    document.body.innerHTML = fixture;
    addPageData();
  });
  afterEach(() => { controller?.stop(); document.body.innerHTML = ""; });

  it("starts the collection pass driver with the logged-in fan id on an apex page, and stops it with the script (009)", async () => {
    const stop = vi.fn();
    const startCollecting = vi.fn<(o: { fanId: number; holder: string }) => { stop(): void; running(): boolean }>(() => ({ stop, running: () => false }));
    controller = await startBandpass(document, FEED, getURL, { startCollecting, pages: ALL_PAGES });
    expect(startCollecting).toHaveBeenCalledTimes(1);
    expect(startCollecting.mock.calls[0]![0]).toMatchObject({ fanId: expect.any(Number) });
    controller.stop();
    expect(stop).toHaveBeenCalled();
  });
  it("mounts on the feed when enabled, with the live count", async () => {
    controller = await startBandpass(document, FEED, getURL, { pages: ALL_PAGES });
    expect(hosts()).toBe(1);
    expect(controller.state()).toEqual({ kind: "feed", stories: 10, mounted: true });
  });
  it("does not mount when disabled, but still reports the page", async () => {
    await setEnabled(false);
    controller = await startBandpass(document, FEED, getURL, { pages: ALL_PAGES });
    expect(hosts()).toBe(0);
    expect(controller.state()).toEqual({ kind: "feed", stories: 10, mounted: false });
  });
  it("follows the switch without a reload, in both directions", async () => {
    controller = await startBandpass(document, FEED, getURL, { pages: ALL_PAGES });
    await setEnabled(false);
    expect(hosts()).toBe(0);
    await setEnabled(true);
    expect(hosts()).toBe(1);
  });
  it("tracks the list as Bandcamp refills it", async () => {
    controller = await startBandpass(document, FEED, getURL, { pages: ALL_PAGES });
    const list = document.querySelector("ol#story-list")!;
    const li = document.createElement("li"); li.className = "story fp"; li.append(Object.assign(document.createElement("div"), { className: "story-innards" })); list.append(li);
    await new Promise((r) => setTimeout(r, 0));
    expect(controller.state()).toEqual({ kind: "feed", stories: 11, mounted: true });
  });
  it("mounts nothing when the page data is missing, and says so through mounted", async () => {
    document.querySelector("#pagedata")!.remove();
    controller = await startBandpass(document, FEED, getURL, { pages: ALL_PAGES });
    expect(hosts()).toBe(0);
    expect(controller.state()).toEqual({ kind: "feed", stories: 10, mounted: false });
  });
  it("mounts nothing on a feed url without the list and says so", async () => {
    document.body.innerHTML = "<div id='dash-container'></div>";
    controller = await startBandpass(document, FEED, getURL, { pages: ALL_PAGES });
    expect(hosts()).toBe(0);
    expect(controller.state()).toEqual({ kind: "feed-unreadable" });
  });
  it("mounts nothing off the feed and answers 'bandcamp'", async () => {
    controller = await startBandpass(document, ALBUM, getURL, { pages: ALL_PAGES });
    expect(hosts()).toBe(0);
    expect(controller.state()).toEqual({ kind: "bandcamp" });
  });
  it("mounts marks from cache on album stories and removes them, the rail and the receipt when Bandpass is switched off", async () => {
    const items = document.querySelectorAll<HTMLElement>("ol#story-list > li.story > .story-innards");
    items[0]!.dataset.itemtype = "a";
    const id = Number(items[0]!.dataset.tralbumid);
    await fakeBrowser.storage.local.set({ [`release:a${id}`]: { v: 2, writtenAt: Date.now(), lastUsedAt: Date.now(), release: { key: `a${id}`, type: "a", id, albumId: id, bandId: 1, title: "", artist: "", trackCount: 7, tracks: [], artId: 0, label: "", releaseDate: 0 } } });
    // The marks wait for the collection summary (followed fans); a fresh cache answers without a request.
    await fakeBrowser.storage.local.set({ "collection:1": { writtenAt: Date.now(), owned: [], wishlisted: [], following: [] } });
    // Background off, so the only request this test could see would be the marks fetching the collection.
    await setBackground(false);
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    controller = await startBandpass(document, FEED, getURL, { pages: ALL_PAGES });
    for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0));
    expect(fetchSpy).not.toHaveBeenCalled();
    // Every story carries marks since 2026-11-17 (the heard chip's off state, a Mark as heard button).
    const marks = document.querySelectorAll(MARKS_HOST_SELECTOR).length;
    expect(marks).toBe(document.querySelectorAll("ol#story-list > li.story").length);
    await setBackground(true); await setBackground(false);
    expect(document.querySelectorAll(MARKS_HOST_SELECTOR).length).toBe(marks);
    await setEnabled(false);
    expect(document.querySelectorAll("[data-bandpass]").length).toBe(0);
    expect(hosts()).toBe(0);
  });
  it("stop removes everything and stops listening", async () => {
    controller = await startBandpass(document, FEED, getURL, { pages: ALL_PAGES });
    controller.stop();
    expect(hosts()).toBe(0);
    await setEnabled(false); await setEnabled(true);
    expect(hosts()).toBe(0);
    controller = undefined;
  });
});

describe("handlePageState", () => {
  const state = () => ({ kind: "bandcamp" as const });
  it("answers the request from our own extension only", () => {
    expect(handlePageState({ type: PAGE_STATE }, { id: "ours" }, "ours", state)).toEqual({ kind: "bandcamp" });
    expect(handlePageState({ type: PAGE_STATE }, { id: "theirs" }, "ours", state)).toBeUndefined();
    expect(handlePageState({ type: PAGE_STATE }, {}, "ours", state)).toBeUndefined();
  });
  it("ignores anything that is not the request", () => {
    expect(handlePageState({ type: "bandpass/other" }, { id: "ours" }, "ours", state)).toBeUndefined();
    expect(handlePageState("bandpass/page-state", { id: "ours" }, "ours", state)).toBeUndefined();
    expect(handlePageState({ type: PAGE_STATE, extra: 1 }, { id: "ours" }, "ours", state)).toBeUndefined();
  });
});

describe("extension context invalidation", () => {
  beforeEach(() => {
    fakeBrowser.reset();
    vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
    vi.stubGlobal("IntersectionObserver", class { observe() {} unobserve() {} disconnect() {} });
    document.body.innerHTML = fixture;
    addPageData();
  });
  afterEach(() => { document.body.innerHTML = ""; vi.restoreAllMocks(); });

  it("a dead context ignores messages and unhooks instead of throwing", async () => {
    const c = await startBandpass(document, FEED, getURL, { pages: ALL_PAGES });
    const idSpy = vi.spyOn(fakeBrowser.runtime, "id", "get").mockReturnValue(undefined as never);
    const respond = vi.fn();
    expect(() => fakeBrowser.runtime.onMessage.trigger({ type: PAGE_STATE }, { id: "x" }, respond)).not.toThrow();
    expect(respond).not.toHaveBeenCalled();
    idSpy.mockRestore();
    c.stop();
  });
  it("a toggle that lands during the first settings read is not lost", async () => {
    const original = fakeBrowser.storage.local.get.bind(fakeBrowser.storage.local);
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    vi.spyOn(fakeBrowser.storage.local, "get").mockImplementationOnce(async (...args: unknown[]) => { await gate; return original(...(args as [never])); });
    const starting = startBandpass(document, FEED, getURL, { pages: ALL_PAGES });
    await setEnabled(false);
    release();
    const c = await starting;
    expect(hosts()).toBe(0);
    expect(c.state()).toEqual({ kind: "feed", stories: 10, mounted: false });
    c.stop();
  });
});

describe("handover between content scripts (2026-09-08, the orphaned script)", () => {
  beforeEach(() => {
    fakeBrowser.reset();
    vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
    vi.stubGlobal("IntersectionObserver", class { observe() {} unobserve() {} disconnect() {} });
    document.body.innerHTML = fixture;
    addPageData();
  });
  afterEach(() => { controller?.stop(); document.body.innerHTML = ""; });

  it("a fresh script announces itself on the document first, and a running one tears down when it hears that", async () => {
    const heard: string[] = [];
    document.addEventListener(HANDOVER_EVENT, () => heard.push(`${hosts()}`));
    controller = await startBandpass(document, FEED, getURL, { pages: ALL_PAGES });
    expect(heard).toEqual(["0"]); // announced before anything of ours was in the page
    expect(hosts()).toBe(1);
    document.dispatchEvent(new CustomEvent(HANDOVER_EVENT));
    expect(hosts()).toBe(0);
    expect(document.querySelectorAll("[data-bandpass]").length).toBe(0);
    // Torn down means torn down: a later switch flip mounts nothing.
    await setEnabled(false); await setEnabled(true);
    expect(hosts()).toBe(0);
  });
});

describe("the person's own fan page (005 D6)", () => {
  const WISHLIST = new URL("https://bandcamp.com/examplefan/wishlist");
  const fanFixture = readFileSync(path.resolve(process.cwd(), "src/host/__fixtures__/wishlist.html"), "utf8");
  const fanBlob = readFileSync(path.resolve(process.cwd(), "src/host/__fixtures__/wishlist-pagedata.json"), "utf8");
  const extras = () => document.querySelectorAll(EXTRAS_HOST_SELECTOR).length;
  const styled = () => Array.from(document.querySelectorAll<HTMLElement>(".collection-item-fav-track")).filter((el) => el.getAttribute("style")).length;
  let fan: Controller | undefined;
  beforeEach(async () => {
    fakeBrowser.reset();
    await fakeBrowser.storage.local.set({ session: { id: "s1", startedAt: 1 } });
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    vi.stubGlobal("IntersectionObserver", class { cb: (e: unknown[]) => void; constructor(cb: (e: unknown[]) => void) { this.cb = cb; } observe(el: Element) { this.cb([{ target: el, isIntersecting: true, intersectionRatio: 1 }]); } unobserve() {} disconnect() {} });
    document.body.innerHTML = `<div id="pagedata" data-blob='${fanBlob.replace(/'/g, "&#39;")}'></div>` + fanFixture;
  });
  afterEach(() => { fan?.stop(); fan = undefined; document.body.innerHTML = ""; });

  it("treats the cards when enabled, and answers 'bandcamp' to the popup", async () => {
    fan = await startBandpass(document, WISHLIST, getURL, { pages: ALL_PAGES });
    await new Promise((r) => setTimeout(r, 0)); // the tracker's rescan
    expect(extras()).toBeGreaterThan(0);
    expect(styled()).toBeGreaterThan(0);
    expect(fan.state()).toEqual({ kind: "bandcamp" });
  });
  it("mounts nothing when disabled, and follows the switch both ways without a reload", async () => {
    await setEnabled(false);
    fan = await startBandpass(document, WISHLIST, getURL, { pages: ALL_PAGES });
    expect(extras()).toBe(0);
    expect(styled()).toBe(0);
    await setEnabled(true);
    await new Promise((r) => setTimeout(r, 0)); // the tracker's rescan
    expect(extras()).toBeGreaterThan(0);
    await setEnabled(false);
    expect(extras()).toBe(0);
    expect(styled()).toBe(0);
    expect(document.querySelectorAll("[data-bandpass]").length).toBe(0);
  });
  it("mounts nothing on another fan's page", async () => {
    document.body.innerHTML = `<div id="pagedata" data-blob='${fanBlob.replace(/'/g, "&#39;")}'></div>` + readFileSync(path.resolve(process.cwd(), "src/host/__fixtures__/wishlist-not-mine.html"), "utf8");
    fan = await startBandpass(document, new URL("https://bandcamp.com/someoneelse/wishlist"), getURL);
    expect(extras()).toBe(0);
    expect(document.querySelectorAll("[data-bandpass]").length).toBe(0);
  });
  it("stop removes everything", async () => {
    fan = await startBandpass(document, WISHLIST, getURL, { pages: ALL_PAGES });
    fan.stop(); fan = undefined;
    expect(document.querySelectorAll("[data-bandpass]").length).toBe(0);
    expect(styled()).toBe(0);
  });
});

describe("the discover page (007 B4)", () => {
  const DISCOVER = new URL("https://bandcamp.com/discover/electronic?s=new");
  const disc = readFileSync(path.resolve(process.cwd(), "src/host/__fixtures__/discover.html"), "utf8");
  const ctx = readFileSync(path.resolve(process.cwd(), "src/host/__fixtures__/discover-context.json"), "utf8");
  const focusedStyle = () => findResultsContainer(document)!.querySelector<HTMLElement>(".focused-result")!.style.display;
  let d: Controller | undefined;
  beforeEach(async () => {
    fakeBrowser.reset();
    await fakeBrowser.storage.local.set({ session: { id: "s1", startedAt: 1 } });
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    vi.stubGlobal("IntersectionObserver", class { observe() {} unobserve() {} disconnect() {} });
    document.body.innerHTML = disc;
    document.getElementById("DiscoverApp")!.setAttribute("data-blob", ctx);
  });
  afterEach(() => { d?.stop(); d = undefined; document.body.innerHTML = ""; });

  it("mounts the layout on /discover when enabled and answers 'bandcamp'; follows the switch both ways", async () => {
    d = await startBandpass(document, DISCOVER, getURL, { pages: ALL_PAGES });
    expect(focusedStyle()).toBe("none");
    expect(findResultsContainer(document)!.style.gridTemplateColumns).toBe("1fr");
    expect(d.state()).toEqual({ kind: "bandcamp" });
    await setEnabled(false);
    expect(focusedStyle()).toBe("");
    expect(document.querySelectorAll("[data-bandpass]").length).toBe(0);
    await setEnabled(true);
    expect(focusedStyle()).toBe("none");
  });
  it("mounts nothing on the discover markup at a feed url, and nothing without the app blob", async () => {
    d = await startBandpass(document, new URL("https://bandcamp.com/examplefan/feed"), getURL);
    expect(focusedStyle()).toBe("");
    d.stop();
    document.getElementById("DiscoverApp")!.removeAttribute("data-blob");
    d = await startBandpass(document, DISCOVER, getURL, { pages: ALL_PAGES });
    expect(focusedStyle()).toBe("");
  });
});

describe("a band's own page (011 A9)", () => {
  const band = readFileSync(path.resolve(process.cwd(), "src/host/__fixtures__/bandpage.html"), "utf8");
  const album = readFileSync(path.resolve(process.cwd(), "src/host/__fixtures__/bandpage-album.html"), "utf8");
  const strip = (html: string) => html.replace(/^<!--[\s\S]*?-->\s*<html>/, "").replace(/<\/html>\s*$/, "");
  let c: Controller | undefined;
  beforeEach(async () => {
    fakeBrowser.reset();
    await fakeBrowser.storage.local.set({ session: { id: "s1", startedAt: 1 } });
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    vi.stubGlobal("IntersectionObserver", class { cb: (e: unknown[]) => void; constructor(cb: (e: unknown[]) => void) { this.cb = cb; } observe(el: Element) { this.cb([{ target: el, isIntersecting: true, intersectionRatio: 1 }]); } unobserve() {} disconnect() {} });
  });
  afterEach(() => { c?.stop(); c = undefined; document.documentElement.innerHTML = "<head></head><body></body>"; });

  it("treats a subdomain's grid, follows the switch, starts no collection pass, and answers 'bandcamp'", async () => {
    document.documentElement.innerHTML = strip(band);
    const startCollecting = vi.fn(() => ({ stop: () => undefined, running: () => false }));
    c = await startBandpass(document, new URL("https://robsoulrecordings.bandcamp.com/music"), getURL, { pages: [bandPage], startCollecting });
    await new Promise((r) => setTimeout(r, 0));
    expect(document.querySelectorAll(ART_HOST_SELECTOR).length).toBe(4); // three grid cards and the featured release
    expect(startCollecting).not.toHaveBeenCalled();
    expect(c.state()).toEqual({ kind: "bandcamp" });
    await setEnabled(false);
    expect(document.querySelectorAll("[data-bandpass]").length).toBe(0);
  });
  it("on a release's own page only the watcher runs, and it marks what Bandcamp's player plays as heard", async () => {
    document.documentElement.innerHTML = strip(album);
    c = await startBandpass(document, new URL("https://jialing.bandcamp.com/album/formosa"), getURL, { pages: [bandPage] });
    expect(document.querySelectorAll("[data-bandpass]").length).toBe(0);
    const a = document.querySelector<HTMLAudioElement>("body > audio")!;
    for (const t of [0, 1.5, 3.3]) { Object.defineProperty(a, "currentTime", { configurable: true, value: t }); a.dispatchEvent(new Event("timeupdate")); }
    await vi.waitFor(async () => {
      const rec = (await fakeBrowser.storage.local.get("heard:99"))["heard:99"] as { keys: Record<string, number> } | undefined;
      expect(Object.keys(rec?.keys ?? {}).sort()).toEqual(["a2103265278", "t1245141080"]);
    });
  });
});

