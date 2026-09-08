import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Release } from "../host/release";
import type { CollectorsEntry } from "../feed/collectorsStore";
import { createFeedInfo } from "../feed/info";
import { MARKS_HOST_SELECTOR, NOTE_HOST_SELECTOR, startArtMarks, type ArtMarksDeps } from "./artMarks";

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
    expect(tasks.filter((t) => t.kind === "release").length).toBe(2);
    expect(tasks.some((t) => t.kind === "collectors" && t.tralbumId === 777)).toBe(true);
    expect(tasks.every((t) => t.priority === 2)).toBe(true);
    notify!();
    await new Promise((r) => setTimeout(r, 0));
    expect(deps.enqueue.mock.calls.length).toBe(tasks.length);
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
    stop();
  });
  it("mounts one host per art with both chips in a row: track count for albums with two or more tracks, supporters and following from the lists", async () => {
    releases.set(`a${ids[0]}`, rel(Number(ids[0]), 9));
    releases.set(`a${ids[1]}`, rel(Number(ids[1]), 1));
    lists.set(`a${ids[0]}`, col([100, 5, 6]));
    lists.set(`a${ids[1]}`, col([7]));
    const stop = startArtMarks(document, deps);
    await new Promise((r) => setTimeout(r, 0));
    const hosts = document.querySelectorAll<HTMLElement>(MARKS_HOST_SELECTOR);
    expect(hosts.length).toBe(2);
    const first = hosts[0]!;
    expect(first.parentElement!.classList.contains("tralbum-art-container")).toBe(true);
    expect(first.style.pointerEvents).toBe("none");
    expect(first.getAttribute("aria-hidden")).toBe("true");
    expect(first.shadowRoot!.textContent).toContain("9 tracks");
    expect(first.shadowRoot!.textContent).toContain("3 supporters");
    expect(first.shadowRoot!.textContent).not.toContain("you follow"); // the followed count lives under "supported by", and one is the story itself
    expect(document.querySelectorAll(NOTE_HOST_SELECTOR).length).toBe(0);
    expect(hosts[1]!.shadowRoot!.textContent).not.toContain("tracks");
    expect(hosts[1]!.shadowRoot!.textContent).toContain("1 supporters");
    stop();
    expect(document.querySelectorAll(MARKS_HOST_SELECTOR).length).toBe(0);
  });
  it("shows supporters only while the followed set is unknown", async () => {
    lists.set(`a${ids[0]}`, col([100, 5]));
    deps.followedFans = async () => null;
    const stop = startArtMarks(document, deps);
    await new Promise((r) => setTimeout(r, 0));
    const host = document.querySelector<HTMLElement>(MARKS_HOST_SELECTOR)!;
    expect(host.shadowRoot!.textContent).toContain("2 supporters");
    expect(host.shadowRoot!.textContent).not.toContain("you follow");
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
    const hosts = document.querySelectorAll<HTMLElement>(MARKS_HOST_SELECTOR);
    expect(hosts.length).toBe(1);
    expect(hosts[0]!.shadowRoot!.textContent).not.toContain("you follow");
    const notes = document.querySelectorAll<HTMLElement>(NOTE_HOST_SELECTOR);
    expect(notes.length).toBe(1);
    expect(notes[0]!.parentElement!.classList.contains("collected-by")).toBe(true);
    expect(notes[0]!.shadowRoot!.textContent).toContain("+1 more you follow");
    stop();
    expect(document.querySelectorAll(NOTE_HOST_SELECTOR).length).toBe(0);
  });
});
