import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Release } from "../host/release";
import type { CollectorsEntry } from "../feed/collectorsStore";
import { createFeedInfo } from "../feed/info";
import { MARKS_HOST_SELECTOR, NOTE_HOST_SELECTOR, startArtMarks, type ArtMarksDeps, markShadow } from "./artMarks";

const fixture = readFileSync(path.resolve(process.cwd(), "src/host/__fixtures__/feed.html"), "utf8");
const rel = (id: number, tracks: number): Release => ({ key: `a${id}`, type: "a", id, albumId: id, bandId: 1, title: "T", artist: "A", trackCount: tracks, tracks: [], artId: 0, label: "", releaseDate: 0 });
const col = (ids: number[]): CollectorsEntry => ({ fanIds: ids, total: ids.length, complete: true, writtenAt: 1, lastUsedAt: 1 });

type IOCallback = (entries: { target: Element; isIntersecting: boolean }[]) => void;
let ioCallbacks: IOCallback[] = [];
class FakeIO { constructor(cb: IOCallback) { ioCallbacks.push(cb); } observe() {} unobserve() {} disconnect() {} }

describe("art marks (003 AC-12, AC-14)", () => {
  const ids: string[] = [];
  let deps: ArtMarksDeps & { enqueue: ReturnType<typeof vi.fn> };
  const releases = new Map<string, Release>();
  const lists = new Map<string, CollectorsEntry>();
  let notify: (() => void) | null = null;
  beforeEach(() => {
    ioCallbacks = [];
    vi.stubGlobal("IntersectionObserver", FakeIO);
    document.body.innerHTML = fixture;
    const items = document.querySelectorAll<HTMLElement>("ol#story-list > li.story > .story-innards");
    ids.length = 0; releases.clear(); lists.clear();
    for (const i of [0, 2]) { items[i]!.dataset.itemtype = "a"; ids.push(items[i]!.dataset.tralbumid!); }
    const info = createFeedInfo({ fanId: 1, oldestStoryDate: 0, newestStoryDate: 0, followingBands: {}, supporters: {}, tracks: [{ trackId: Number(items[1]!.dataset.tralbumid), title: "", duration: 0, albumId: 777, bandId: 1, artId: 0, trackNum: 1 }], owned: [], wishlisted: [] });
    deps = {
      enqueue: vi.fn(async () => undefined),
      getRelease: async (k) => releases.get(k) ?? null,
      getCollectors: async (keys) => new Map(keys.filter((k) => lists.has(k)).map((k) => [k, lists.get(k)!])),
      followedFans: async () => new Set([100, 101]),
      info,
      onDataChange: (cb) => { notify = cb; return () => { notify = null; }; },
      dataDebounceMs: 0,
    };
  });
  afterEach(() => { document.body.innerHTML = ""; });

  it("enqueues a collectors task per story, a release task per album, the album's list for a track with a known album, once", async () => {
    const stop = startArtMarks(document, deps);
    await new Promise((r) => setTimeout(r, 0));
    const tasks = deps.enqueue.mock.calls.map((c) => c[0] as { kind: string; tralbumType: string; tralbumId: number; priority: number });
    expect(tasks.filter((t) => t.kind === "collectors" && t.tralbumType === "t").length).toBe(8);
    expect(tasks.filter((t) => t.kind === "collectors" && t.tralbumType === "a").length).toBe(3); // two albums + one track's album
    expect(tasks.filter((t) => t.kind === "release").length).toBe(3); // two albums + the track's album, for its track list (2026-11-10)
    expect(tasks.some((t) => t.kind === "release" && t.tralbumType === "a" && t.tralbumId === 777)).toBe(true);
    expect(tasks.some((t) => t.kind === "collectors" && t.tralbumId === 777)).toBe(true);
    expect(tasks.every((t) => t.priority === 2)).toBe(true);
    notify!();
    await new Promise((r) => setTimeout(r, 0));
    expect(deps.enqueue.mock.calls.length).toBe(tasks.length);
    stop();
  });
  it("an item the person owns gets no buyer-list task (its album's neither), only the release task an album needs for its track count (tweak 2026-09-09)", async () => {
    const items = document.querySelectorAll<HTMLElement>("ol#story-list > li.story > .story-innards");
    const ownedAlbum = `a${items[0]!.dataset.tralbumid}`;
    const ownedTrack = `t${items[1]!.dataset.tralbumid}`; // its album is 777
    deps.owned = async () => new Set([ownedAlbum, ownedTrack]);
    const stop = startArtMarks(document, deps);
    await new Promise((r) => setTimeout(r, 0));
    const tasks = deps.enqueue.mock.calls.map((c) => c[0] as { kind: string; tralbumType: string; tralbumId: number });
    expect(tasks.some((t) => t.kind === "collectors" && `${t.tralbumType}${t.tralbumId}` === ownedAlbum)).toBe(false);
    expect(tasks.some((t) => t.kind === "collectors" && `${t.tralbumType}${t.tralbumId}` === ownedTrack)).toBe(false);
    expect(tasks.some((t) => t.kind === "collectors" && t.tralbumId === 777)).toBe(false);
    expect(tasks.some((t) => t.kind === "release" && `${t.tralbumType}${t.tralbumId}` === ownedAlbum)).toBe(true);
    expect(tasks.filter((t) => t.kind === "collectors" && t.tralbumType === "t").length).toBe(7);
    stop();
  });
  it("raises to priority 1 on scroll-in only for what is not cached", async () => {
    lists.set(`a${ids[0]}`, col([1]));
    releases.set(`a${ids[0]}`, rel(Number(ids[0]), 4));
    const stop = startArtMarks(document, deps);
    await new Promise((r) => setTimeout(r, 0));
    const before = deps.enqueue.mock.calls.length;
    ioCallbacks[0]!([{ target: document.querySelectorAll("ol#story-list > li.story")[0]!, isIntersecting: true }]);
    await new Promise((r) => setTimeout(r, 0));
    expect(deps.enqueue.mock.calls.length).toBe(before);
    ioCallbacks[0]!([{ target: document.querySelectorAll("ol#story-list > li.story")[2]!, isIntersecting: true }]);
    await new Promise((r) => setTimeout(r, 0));
    const raised = deps.enqueue.mock.calls.slice(before).map((c) => c[0] as { priority: number; kind: string });
    expect(raised.length).toBe(2);
    expect(raised.every((t) => t.priority === 1)).toBe(true);
    // A stale entry (a young release past its day) draws the card but asks the release again (tweak 2026-09-14).
    releases.set(`a${ids[0]}`, { ...rel(Number(ids[0]), 4), stale: true } as Release);
    const mid = deps.enqueue.mock.calls.length;
    ioCallbacks[0]!([{ target: document.querySelectorAll("ol#story-list > li.story")[0]!, isIntersecting: true }]);
    await new Promise((r) => setTimeout(r, 0));
    expect(deps.enqueue.mock.calls.slice(mid).map((c) => (c[0] as { kind: string }).kind)).toEqual(["release"]);
    // Once per key per page session (host-page review 2026-09-14 evening): a second scroll past a still-stale card asks nothing more.
    ioCallbacks[0]!([{ target: document.querySelectorAll("ol#story-list > li.story")[0]!, isIntersecting: true }]);
    await new Promise((r) => setTimeout(r, 0));
    expect(deps.enqueue.mock.calls.slice(mid).length).toBe(1);
    stop();
  });
  it("puts the track count on the art and the supporters line between Bandcamp's header and its thumbs", async () => {
    releases.set(`a${ids[0]}`, rel(Number(ids[0]), 9));
    releases.set(`a${ids[1]}`, rel(Number(ids[1]), 1));
    lists.set(`a${ids[0]}`, col([100, 5, 6]));
    lists.set(`a${ids[1]}`, col([7]));
    const stop = startArtMarks(document, deps);
    await new Promise((r) => setTimeout(r, 0));
    const hosts = document.querySelectorAll<HTMLElement>(MARKS_HOST_SELECTOR);
    expect(hosts.length).toBe(1); // the one-track album has nothing for the art
    const first = hosts[0]!;
    expect(first.parentElement!.classList.contains("tralbum-art-container")).toBe(true);
    expect(first.style.pointerEvents).toBe("none");
    expect(first.getAttribute("aria-hidden")).toBe("true");
    expect(markShadow(first)!.textContent).toContain("9 tracks");
    expect(markShadow(first)!.textContent).not.toContain("supporters");
    const notes = document.querySelectorAll<HTMLElement>(NOTE_HOST_SELECTOR);
    expect(notes.length).toBe(2);
    expect(notes[0]!.previousElementSibling!.classList.contains("collected-by-header")).toBe(true);
    expect(markShadow(notes[0]!)!.textContent).toBe("3 supporters"); // one followed buyer is the story itself: no "+N"
    stop();
    expect(document.querySelectorAll(`${MARKS_HOST_SELECTOR}, ${NOTE_HOST_SELECTOR}`).length).toBe(0);
  });
  it("011: a heard story carries the heard chip first in the art's row, before the track count; a heard story with nothing else still gets it; a change repaints", async () => {
    releases.set(`a${ids[0]}`, rel(Number(ids[0]), 9));
    releases.set(`a${ids[1]}`, rel(Number(ids[1]), 1));
    const heard = new Set([`a${ids[0]}`]);
    let changed: () => void = () => undefined;
    const stop = startArtMarks(document, { ...deps, heard: (k) => heard.has(k), onHeardChange: (cb) => { changed = cb; return () => undefined; } });
    await new Promise((r) => setTimeout(r, 0));
    let hosts = document.querySelectorAll<HTMLElement>(MARKS_HOST_SELECTOR);
    expect(hosts.length).toBe(1);
    const chip = markShadow(hosts[0]!)!.querySelector<HTMLElement>("[aria-label='Heard']")!;
    expect(chip).not.toBeNull();
    expect(chip.nextElementSibling!.textContent).toBe("9 tracks");
    heard.add(`a${ids[1]}`);
    changed();
    await new Promise((r) => setTimeout(r, 0));
    hosts = document.querySelectorAll<HTMLElement>(MARKS_HOST_SELECTOR);
    expect(hosts.length).toBe(2);
    expect(Array.from(hosts).every((h) => markShadow(h)!.querySelector("[aria-label='Heard']"))).toBe(true);
    stop();
  });
  it("2026-11-17: with markHeard, every story shows the heard chip: a gray Mark as heard button until heard, which marks that story; heard, the chip as before and no button", async () => {
    const heard = new Set([`a${ids[0]}`]); const marked: string[] = [];
    let changed: () => void = () => undefined;
    const stop = startArtMarks(document, { ...deps, heard: (k) => heard.has(k), onHeardChange: (cb) => { changed = cb; return () => undefined; }, markHeard: (card) => { marked.push(card.key); } });
    await new Promise((r) => setTimeout(r, 0));
    const hosts = [...document.querySelectorAll<HTMLElement>(MARKS_HOST_SELECTOR)];
    expect(hosts.length).toBeGreaterThanOrEqual(2);
    const buttons = hosts.map((h) => markShadow(h)!.querySelector<HTMLButtonElement>("button[aria-label='Mark as heard']")).filter(Boolean);
    expect(buttons.length).toBe(hosts.length - 1);
    expect(hosts.filter((h) => markShadow(h)!.querySelector("[aria-label='Heard']")).length).toBe(1);
    const btn = buttons[0]!;
    expect(parseInt(btn.style.minHeight)).toBeGreaterThanOrEqual(44); expect(parseInt(btn.style.minWidth)).toBeGreaterThanOrEqual(44);
    btn.click();
    expect(marked.length).toBe(1); expect(marked[0]).not.toBe(`a${ids[0]}`);
    heard.add(marked[0]!); changed(); await new Promise((r) => setTimeout(r, 0));
    expect([...document.querySelectorAll<HTMLElement>(MARKS_HOST_SELECTOR)].filter((h) => markShadow(h)!.querySelector("[aria-label='Heard']")).length).toBe(2);
    stop();
  });
  it("a heard story in the player: the playing chip first, then heard, the two the same height (tweak 2026-10-14)", async () => {
    const key = `t${document.querySelectorAll<HTMLElement>("ol#story-list > li.story > .story-innards")[1]!.dataset.tralbumid}`;
    deps.playing = () => ({ current: { storyKey: key, trackId: 1, albumId: 0 }, playing: true });
    const stop = startArtMarks(document, { ...deps, heard: (k) => k === key });
    await new Promise((r) => setTimeout(r, 0));
    const host = document.querySelectorAll("ol#story-list > li.story")[1]!.querySelector<HTMLElement>(MARKS_HOST_SELECTOR)!;
    const heard = markShadow(host)!.querySelector<HTMLElement>("[aria-label='Heard']")!;
    const playing = heard.previousElementSibling as HTMLElement;
    expect(playing.textContent).toBe("playing");
    expect(heard.nextElementSibling).toBeNull();
    expect(playing.style.minHeight).not.toBe("");
    expect(heard.style.minHeight).toBe(playing.style.minHeight);
    expect(heard.style.boxSizing).toBe("border-box");
    expect(playing.style.boxSizing).toBe("border-box");
    stop();
  });
  it("covers Bandcamp's play control and shows the playing chip on the card in the player", async () => {
    const key = `t${document.querySelectorAll<HTMLElement>("ol#story-list > li.story > .story-innards")[1]!.dataset.tralbumid}`;
    deps.playing = () => ({ current: { storyKey: key, trackId: 1, albumId: 0 }, playing: true });
    const stop = startArtMarks(document, deps);
    await new Promise((r) => setTimeout(r, 0));
    const li = document.querySelectorAll("ol#story-list > li.story")[1]!;
    const host = li.querySelector<HTMLElement>(MARKS_HOST_SELECTOR)!;
    expect(markShadow(host)!.textContent).toContain("playing");
    expect(markShadow(host)!.querySelector("svg rect")).not.toBeNull(); // the pause glyph of the cover
    stop();
  });
  it("an album's card shows the playing chip while any of its tracks plays, whichever card started it (bug 2026-10-14)", async () => {
    const { findStoryList, stories } = await import("../host/feed");
    const album = stories(findStoryList(document)!).find((c) => c.type === "a")!;
    deps.playing = () => ({ current: { storyKey: "t1", trackId: 1, albumId: album.tralbumId }, playing: true });
    const stop = startArtMarks(document, deps);
    await new Promise((r) => setTimeout(r, 0));
    const host = album.li.querySelector<HTMLElement>(MARKS_HOST_SELECTOR)!;
    expect(markShadow(host)!.textContent).toContain("playing");
    stop();
  });
  it("covers a sidebar tile's play control while the tile plays, asks the queue for nothing on its account, and drops the cover after (AC-20)", async () => {
    const { newReleases } = await import("../host/feed");
    const tile = newReleases(document)[0]!;
    let now: { current: { storyKey: string; trackId: number; albumId: number }; playing: boolean } | null = { current: { storyKey: tile.key, trackId: 1, albumId: 0 }, playing: true };
    let onPlaying: (() => void) | null = null;
    deps.playing = () => now;
    deps.onPlayingChange = (cb) => { onPlaying = cb; return () => undefined; };
    deps.tiles = () => newReleases(document);
    const stop = startArtMarks(document, deps);
    await new Promise((r) => setTimeout(r, 0));
    const host = tile.art!.querySelector<HTMLElement>(MARKS_HOST_SELECTOR);
    expect(host).not.toBeNull();
    expect(markShadow(host!)!.textContent).toContain("playing");
    expect(deps.enqueue.mock.calls.some((c) => (c[0] as { tralbumId: number }).tralbumId === tile.tralbumId)).toBe(false);
    now = null; onPlaying!();
    await new Promise((r) => setTimeout(r, 0));
    expect(tile.art!.querySelector(MARKS_HOST_SELECTOR)).toBeNull();
    stop();
  });
  it("carries the Fans like you reason on the note when the wiring has one (009 AC-20)", async () => {
    lists.set(`a${ids[0]}`, col([100, 5]));
    deps.followedFans = async () => null;
    let reasons = new Map<string, string>();
    let onReasons: (() => void) | null = null;
    deps.reason = (key: string) => reasons.get(key);
    deps.onReasonsChange = (cb: () => void) => { onReasons = cb; return () => { onReasons = null; }; };
    const stop = startArtMarks(document, deps);
    await new Promise((r) => setTimeout(r, 0));
    const note = document.querySelector<HTMLElement>(NOTE_HOST_SELECTOR)!;
    expect(markShadow(note)!.textContent).toBe("2 supporters");
    reasons = new Map([[`a${ids[0]}`, "3 fans who own 2 of yours"]]);
    onReasons!();
    await new Promise((r) => setTimeout(r, 0));
    expect(markShadow(document.querySelector<HTMLElement>(NOTE_HOST_SELECTOR)!)!.textContent).toBe("2 supporters·3 fans who own 2 of yours");
    stop();
  });
  it("shows supporters only while the followed set is unknown", async () => {
    lists.set(`a${ids[0]}`, col([100, 5]));
    deps.followedFans = async () => null;
    const stop = startArtMarks(document, deps);
    await new Promise((r) => setTimeout(r, 0));
    const note = document.querySelector<HTMLElement>(NOTE_HOST_SELECTOR)!;
    expect(markShadow(note)!.textContent).toBe("2 supporters");
    expect(markShadow(note)!.textContent).not.toContain("you follow");
    stop();
  });
  it("a track's following count unions its album's list, and a badge appears once a list lands", async () => {
    const trackKey = `t${document.querySelectorAll<HTMLElement>("ol#story-list > li.story > .story-innards")[1]!.dataset.tralbumid}`;
    const stop = startArtMarks(document, deps);
    await new Promise((r) => setTimeout(r, 0));
    expect(document.querySelectorAll(MARKS_HOST_SELECTOR).length).toBe(0);
    lists.set(trackKey, col([100])); lists.set("a777", col([101, 9]));
    notify!();
    await new Promise((r) => setTimeout(r, 0));
    const notes = Array.from(document.querySelectorAll<HTMLElement>(NOTE_HOST_SELECTOR));
    const note = notes.find((n) => /more you follow/.test(markShadow(n)?.textContent ?? ""))!;
    expect(note.parentElement!.classList.contains("collected-by")).toBe(true);
    expect(markShadow(note)!.textContent).toBe("1 supporter·+1 more you follow"); // the track's own count; the album's list only adds to "you follow"
    stop();
    expect(document.querySelectorAll(NOTE_HOST_SELECTOR).length).toBe(0);
  });

  it("puts the fans you follow first among Bandcamp's supporter thumbs with a thin ochre ring, follows thumbs added later, and restores the order on stop (2026-09-10)", async () => {
    const block = document.querySelector<HTMLElement>("ol#story-list > li.story .collected-by")!;
    const anchors = () => Array.from(block.querySelectorAll<HTMLAnchorElement>("a.fan.pic"));
    const original = anchors();
    expect(original.length).toBeGreaterThan(2);
    const slugOf = (a: HTMLAnchorElement) => new URL(a.href).pathname.slice(1).toLowerCase();
    const third = original[2]!;
    // The directory knows two of them; one is followed (100), one is not (5).
    deps.fanIdOf = (slug) => (slug === slugOf(third) ? 100 : slug === slugOf(original[0]!) ? 5 : undefined);
    const stop = startArtMarks(document, deps);
    await new Promise((r) => setTimeout(r, 0));
    const after = anchors();
    expect(after[0]).toBe(third);
    expect(after.slice(1)).toEqual(original.filter((a) => a !== third));
    const img = third.querySelector<HTMLElement>("img.thumb")!;
    expect(img.style.boxShadow.toLowerCase()).toMatch(/0 0 0 1px (#ba7517|rgb\(186, 117, 23\))/);
    expect(third.getAttribute("data-bandpass-followed")).toBe("");
    expect(original[0]!.getAttribute("data-bandpass-followed")).toBeNull();
    expect(original[0]!.querySelector<HTMLElement>("img.thumb")!.style.boxShadow).toBe("");
    // Bandcamp's "more..." appends a followed fan later: it moves up too.
    const late = third.cloneNode(true) as HTMLAnchorElement;
    late.href = "https://bandcamp.com/latefan?from=x";
    late.removeAttribute("data-bandpass-followed");
    late.querySelector<HTMLElement>("img.thumb")!.style.boxShadow = "";
    deps.fanIdOf = (slug) => (slug === slugOf(third) ? 100 : slug === "latefan" ? 101 : undefined);
    block.querySelector("a.fan.pic")!.parentElement!.append(late);
    await new Promise((r) => setTimeout(r, 30));
    expect(anchors().slice(0, 2)).toEqual([third, late]);
    stop();
    expect(anchors()).toEqual(original.concat([late]));
    expect(img.style.boxShadow).toBe("");
    expect(third.getAttribute("data-bandpass-followed")).toBeNull();
  });
});
