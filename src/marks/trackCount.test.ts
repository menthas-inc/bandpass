import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Release } from "../host/release";
import { CHIP_HOST_SELECTOR, startTrackCounts } from "./trackCount";

const fixture = readFileSync(path.resolve(process.cwd(), "src/host/__fixtures__/feed.html"), "utf8");
const rel = (id: number, tracks: number): Release => ({ key: `a${id}`, type: "a", id, albumId: id, bandId: 1, title: "T", artist: "A", trackCount: tracks, tracks: [], artId: 0, label: "", releaseDate: 0 });

type IOCallback = (entries: { target: Element; isIntersecting: boolean }[]) => void;
let ioCallbacks: IOCallback[] = [];
let observed: Element[] = [];
class FakeIO {
  constructor(cb: IOCallback) { ioCallbacks.push(cb); }
  observe(el: Element) { observed.push(el); }
  unobserve() {}
  disconnect() {}
}

describe("track count marks", () => {
  const ids: string[] = [];
  beforeEach(() => {
    ioCallbacks = []; observed = [];
    vi.stubGlobal("IntersectionObserver", FakeIO);
    document.body.innerHTML = fixture;
    const items = document.querySelectorAll<HTMLElement>("ol#story-list > li.story > .story-innards");
    ids.length = 0;
    for (const i of [0, 2]) { items[i]!.dataset.itemtype = "a"; ids.push(items[i]!.dataset.tralbumid!); }
  });
  afterEach(() => { document.body.innerHTML = ""; });

  it("enqueues album stories, visible ones first, and raises on scroll-in", async () => {
    const enqueue = vi.fn(async () => undefined);
    const stop = startTrackCounts(document, { enqueue, getRelease: async () => null, onReleaseChange: () => () => undefined });
    await new Promise((r) => setTimeout(r, 0));
    expect(enqueue).toHaveBeenCalledTimes(2);
    expect((enqueue.mock.calls as unknown as Array<[{ priority: number }]>).every((c) => c[0].priority === 2)).toBe(true);
    const li = document.querySelectorAll("ol#story-list > li.story")[2]!;
    ioCallbacks[0]!([{ target: li, isIntersecting: true }]);
    await new Promise((r) => setTimeout(r, 0));
    const calls = enqueue.mock.calls as unknown as Array<[{ tralbumId: number; priority: number }]>;
    const last = calls[calls.length - 1]![0];
    expect(last).toEqual(expect.objectContaining({ tralbumId: Number(ids[1]), priority: 1 }));
    stop();
  });
  it("does not enqueue on scroll-in when the release is already cached", async () => {
    const enqueue = vi.fn(async () => undefined);
    const cache = new Map<string, Release>([[`a${ids[1]}`, rel(Number(ids[1]), 5)]]);
    const stop = startTrackCounts(document, { enqueue, getRelease: async (k) => cache.get(k) ?? null, onReleaseChange: () => () => undefined });
    await new Promise((r) => setTimeout(r, 0));
    const before = enqueue.mock.calls.length;
    const li = document.querySelectorAll("ol#story-list > li.story")[2]!;
    ioCallbacks[0]!([{ target: li, isIntersecting: true }]);
    await new Promise((r) => setTimeout(r, 0));
    expect(enqueue.mock.calls.length).toBe(before);
    stop();
  });
  it("mounts a chip only when the cached release has two or more tracks, never on tracks, and removes it on stop", async () => {
    const cache = new Map<string, Release>([[`a${ids[0]}`, rel(Number(ids[0]), 9)], [`a${ids[1]}`, rel(Number(ids[1]), 1)]]);
    const stop = startTrackCounts(document, { enqueue: async () => undefined, getRelease: async (k) => cache.get(k) ?? null, onReleaseChange: () => () => undefined });
    await new Promise((r) => setTimeout(r, 0));
    const hosts = document.querySelectorAll<HTMLElement>(CHIP_HOST_SELECTOR);
    expect(hosts.length).toBe(1);
    const host = hosts[0]!;
    expect(host.parentElement!.classList.contains("tralbum-art-container")).toBe(true);
    expect(host.style.pointerEvents).toBe("none");
    expect([host.style.top, host.style.right, host.style.bottom, host.style.left]).toEqual(["0px", "0px", "0px", "0px"]);
    expect(host.getAttribute("aria-hidden")).toBe("true");
    expect(host.shadowRoot!.textContent).toContain("9 tracks");
    expect(document.querySelectorAll("li.story .story-innards[data-itemtype='t'] " + CHIP_HOST_SELECTOR).length).toBe(0);
    stop();
    expect(document.querySelectorAll(CHIP_HOST_SELECTOR).length).toBe(0);
  });
  it("is idempotent across re-scans and picks up a release that arrives later", async () => {
    const cache = new Map<string, Release>();
    let notify: (() => void) | null = null;
    const stop = startTrackCounts(document, { enqueue: async () => undefined, getRelease: async (k) => cache.get(k) ?? null, onReleaseChange: (cb) => { notify = cb; return () => { notify = null; }; } });
    await new Promise((r) => setTimeout(r, 0));
    expect(document.querySelectorAll(CHIP_HOST_SELECTOR).length).toBe(0);
    cache.set(`a${ids[0]}`, rel(Number(ids[0]), 4));
    notify!(); notify!();
    await new Promise((r) => setTimeout(r, 0));
    expect(document.querySelectorAll(CHIP_HOST_SELECTOR).length).toBe(1);
    stop();
  });
});
