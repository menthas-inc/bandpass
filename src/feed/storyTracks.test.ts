import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { findStoryList, stories, type StoryCard } from "../host/feed";
import type { Release } from "../host/release";
import { createFeedInfo } from "./info";
import { STORY_TRACKS_SELECTOR, startStoryTracks, storyTracksShadow, type StoryTracksDeps } from "./storyTracks";

const fixture = readFileSync(path.resolve(process.cwd(), "src/host/__fixtures__/feed.html"), "utf8");
const tick = async (n = 4) => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0)); };
const rel = (key: string, titles: string[]): Release => ({ key, type: "a", id: Number(key.slice(1)), albumId: Number(key.slice(1)), bandId: 1, title: "LP", artist: "A", trackCount: titles.length, tracks: titles.map((title, i) => ({ id: 100 + i, num: i + 1, title, duration: 60 })), artId: 0, label: "", releaseDate: 0 });

type IOCallback = (entries: { target: Element; isIntersecting: boolean }[]) => void;
let io: IOCallback | null = null;
class FakeIO { constructor(cb: IOCallback) { io = cb; } observe() {} unobserve() {} disconnect() {} }

describe("the feed's story cards list their album's tracks (the person, 2026-11-10)", () => {
  let cards: StoryCard[]; let deps: StoryTracksDeps & { onPlay: ReturnType<typeof vi.fn<(card: StoryCard, trackId: number) => void>> }; const releases = new Map<string, Release>();
  let playing: { current: { storyKey: string; trackId: number; albumId: number }; playing: boolean } | null = null;
  let changed: (() => void) | null = null; const pressed: unknown[] = [];
  beforeEach(() => {
    vi.stubGlobal("IntersectionObserver", FakeIO);
    document.body.innerHTML = fixture;
    const items = document.querySelectorAll<HTMLElement>("ol#story-list > li.story > .story-innards");
    items[0]!.dataset.itemtype = "a"; items[0]!.dataset.tralbumtype = "a";
    cards = stories(findStoryList(document)!);
    releases.clear(); playing = null;
    const track = cards.find((c) => c.type === "t")!;
    const info = createFeedInfo({ fanId: 1, oldestStoryDate: 0, newestStoryDate: 0, followingBands: {}, supporters: {}, tracks: [{ trackId: track.tralbumId, title: "", duration: 0, albumId: 777, bandId: 1 }] } as never);
    deps = { like: { href: (_doc, key) => `https://bandcamp.com/fan/feed#bandpass-like=${key === "x" ? "ffffffffffffffff" : "0123456789abcdef"}`, press: (s) => { pressed.push(s); } }, getRelease: async (k) => releases.get(k) ?? null, info, onDataChange: (cb) => { changed = cb; return () => { changed = null; }; }, playing: () => playing, onPlayingChange: () => () => undefined, onPlay: vi.fn<(card: StoryCard, trackId: number) => void>() };
  });
  afterEach(() => { document.body.innerHTML = ""; });
  const show = (c: StoryCard) => io!([{ target: c.li, isIntersecting: true }]);
  const rows = (c: StoryCard) => Array.from(storyTracksShadow(c.li.querySelector<HTMLElement>(STORY_TRACKS_SELECTOR)!)!.querySelectorAll<HTMLElement>("[role='group'] button"));

  it("an album card draws its tracks at the end of its details; a track card draws its album's, its own row lit by nothing until it plays; a press plays the card from that track", async () => {
    const album = cards[0]!; const track = cards.find((c) => c.type === "t")!;
    releases.set(album.key, rel(album.key, ["One", "Two"]));
    releases.set("a777", rel("a777", ["Intro", "Song", "Outro"]));
    const stop = startStoryTracks(document, deps);
    show(album); show(track); await tick();
    expect(album.li.querySelector(".tralbum-details")!.lastElementChild!.matches(STORY_TRACKS_SELECTOR)).toBe(true);
    expect(rows(album).map((b) => b.getAttribute("aria-label"))).toEqual([expect.stringMatching(/^1\. One/), expect.stringMatching(/^2\. Two/)]);
    expect(rows(track).length).toBe(3);
    // 019 live pass: the whole list, no inner scroll to take the wheel from the page.
    expect((rows(album)[0]!.closest('[role="group"]') as HTMLElement).style.overflowY).toBe("");
    rows(track)[1]!.click();
    expect(deps.onPlay).toHaveBeenCalledWith(track, 101);
    playing = { current: { storyKey: track.key, trackId: 101, albumId: 777 }, playing: true };
    changed!(); await tick();
    expect(rows(track)[1]!.getAttribute("aria-current")).toBe("true");
    expect(rows(album).some((b) => b.getAttribute("aria-current") === "true")).toBe(false);
    stop();
    expect(document.querySelector(STORY_TRACKS_SELECTOR)).toBeNull();
  });
  it("2026-11-17: a story's list carries More like this, seeded by the story's own item", async () => {
    document.body.insertAdjacentHTML("afterbegin", `<menu-bar page-context="${JSON.stringify({ identity: { fanUsername: "fan" } }).replace(/"/g, "&quot;")}"></menu-bar>`);
    const track = cards.find((c) => c.type === "t")!;
    releases.set("a777", rel("a777", ["Intro", "Song"]));
    const stop = startStoryTracks(document, deps);
    show(track); await tick();
    const link = storyTracksShadow(track.li.querySelector<HTMLElement>(STORY_TRACKS_SELECTOR)!)!.querySelector<HTMLAnchorElement>("a[aria-label^='More like']")!;
    // 027: the address is the list's id alone; the story's own item is named by ids on the press, before the click navigates.
    expect(link.getAttribute("href")).toBe("https://bandcamp.com/fan/feed#bandpass-like=0123456789abcdef");
    pressed.length = 0; link.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    expect(pressed).toEqual([{ key: track.key, bandId: track.bandId }]);
    stop();
  });
  it("027 AC-4: with Like this off a story's list draws no More like this and the same rows; it comes back when the connection lands", async () => {
    document.body.insertAdjacentHTML("afterbegin", `<menu-bar page-context="${JSON.stringify({ identity: { fanUsername: "fan" } }).replace(/"/g, "&quot;")}"></menu-bar>`);
    const track = cards.find((c) => c.type === "t")!;
    releases.set("a777", rel("a777", ["Intro", "Song"]));
    let on = false;
    const stop = startStoryTracks(document, { ...deps, like: { href: (doc, key) => (on ? deps.like.href(doc, key) : undefined), press: deps.like.press } });
    show(track); await tick();
    const shadow = () => storyTracksShadow(track.li.querySelector<HTMLElement>(STORY_TRACKS_SELECTOR)!)!;
    expect(shadow().querySelector("a[aria-label^='More like']")).toBeNull();
    expect(rows(track).length).toBe(2);
    on = true; changed!(); await tick();
    expect(shadow().querySelector("a[aria-label^='More like']")).not.toBeNull();
    expect(rows(track).length).toBe(2);
    stop();
  });
  it("live pass 2026-12-03: More like this is drawn as soon as the story is near, before its release lands; no empty track list stands under it, and the tracks fill in when the release does, the link where it was", async () => {
    document.body.insertAdjacentHTML("afterbegin", `<menu-bar page-context="${JSON.stringify({ identity: { fanUsername: "fan" } }).replace(/"/g, "&quot;")}"></menu-bar>`);
    const album = cards[0]!;
    const stop = startStoryTracks(document, deps);
    show(album); await tick();
    const shadow = () => storyTracksShadow(album.li.querySelector<HTMLElement>(STORY_TRACKS_SELECTOR)!)!;
    const link = shadow().querySelector<HTMLAnchorElement>("a[aria-label^='More like']")!;
    expect(link.getAttribute("aria-label")).toBe(`More like ${album.title}`);
    expect(link.getAttribute("href")).toBe("https://bandcamp.com/fan/feed#bandpass-like=0123456789abcdef");
    pressed.length = 0; link.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    expect(pressed).toEqual([{ key: album.key, bandId: album.bandId }]);
    expect(shadow().querySelector("[role='group']")).toBeNull();                    // no hairline over nothing
    expect(shadow().textContent).toBe("More like this");
    releases.set(album.key, rel(album.key, ["One"]));
    changed!(); await tick();
    expect(rows(album).length).toBe(1);
    expect(shadow().querySelectorAll("a[aria-label^='More like']").length).toBe(1);
    expect(album.li.querySelectorAll(STORY_TRACKS_SELECTOR).length).toBe(1);        // the same host, filled
    stop();
  });
  it("with Like this off, a card whose release is not in yet draws nothing, and fills in when it lands", async () => {
    const album = cards[0]!;
    const stop = startStoryTracks(document, { ...deps, like: { href: () => undefined, press: deps.like.press } });
    show(album); await tick();
    expect(album.li.querySelector(STORY_TRACKS_SELECTOR)).toBeNull();
    releases.set(album.key, rel(album.key, ["One"]));
    changed!(); await tick();
    expect(rows(album).length).toBe(1);
    stop();
  });
});
