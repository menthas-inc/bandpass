// The enrichment controller (005 D3, AC-3): a dwell per card, a per-session cap,
// cancellation on leave, cache-driven loading, and a failure timeout. The pattern
// (a stubbed IntersectionObserver capturing its callback) mirrors src/marks/artMarks.test.ts.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import type { GridCard } from "../host/fanpage";
import type { Release } from "../host/release";
import type { Task } from "../scheduler/queue";
import { getRelease as cacheGetRelease, onReleasesChanged, putRelease } from "../feed/releaseCache";
import { startEnrichment, type EnrichmentDeps } from "./enrichment";

type IOEntry = { target: Element; isIntersecting: boolean };
type IOCallback = (entries: IOEntry[]) => void;
let ioCallbacks: IOCallback[] = [];
let unobserved: Element[] = [];
class FakeIO {
  cb: IOCallback;
  constructor(cb: IOCallback) { this.cb = cb; ioCallbacks.push(cb); }
  observe() {}
  unobserve(el: Element) { unobserved.push(el); }
  disconnect() {}
}

/** A minimal GridCard: only the fields the enrichment controller reads. */
function makeCard(type: "a" | "t", tralbumId: number, bandId = 1): GridCard {
  const li = document.createElement("li");
  const details = document.createElement("div");
  const playAnchor = document.createElement("a");
  return {
    li, key: `${type}${tralbumId}`, type, tralbumId, bandId, art: null,
    storyType: "wl", fanId: 0, fanName: "", fanImage: null, supportedBy: null, supportedByHeader: null,
    playButton: null, featuredTrackId: 0, collect: null, collectList: null, itemUrl: null,
    title: "", artist: "", artId: 0,
    playAnchor, details, tagline: null, actions: null, collectedByHeader: null, alsoLink: null,
    purchasableAttr: true, ownedAttr: false, supportersFromLine: null,
  };
}

const release = (type: "a" | "t", id: number, bandId = 1): Release => ({
  key: `${type}${id}`, type, id, albumId: type === "a" ? id : 0, bandId, title: "T", artist: "A",
  trackCount: 2, tracks: [{ id: 1, title: "One", duration: 100, num: 1, price: 1 }, { id: 2, title: "Two", duration: 200, num: 2, price: 1 }],
  artId: 0, label: "", releaseDate: 0, price: 2, currency: "USD", purchasable: true,
});

describe("enrichment controller (005 D3, AC-3)", () => {
  let deps: EnrichmentDeps & { enqueue: ReturnType<typeof vi.fn>; drop: ReturnType<typeof vi.fn>; getRelease: ReturnType<typeof vi.fn>; onChange: ReturnType<typeof vi.fn> };
  let releases: Map<string, Release>;

  beforeEach(() => {
    vi.useFakeTimers();
    ioCallbacks = [];
    unobserved = [];
    vi.stubGlobal("IntersectionObserver", FakeIO);
    releases = new Map();
    deps = {
      cards: () => [],
      enqueue: vi.fn(async () => undefined),
      drop: vi.fn(async () => undefined),
      getRelease: vi.fn(async (key: string) => releases.get(key) ?? null),
      onReleasesChanged: () => () => undefined,
      featured: () => undefined,
      onChange: vi.fn(() => undefined),
    };
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("enqueues after a 400 ms dwell with priority 1 and the release task", async () => {
    const h = startEnrichment(deps);
    const card = makeCard("a", 100, 5);
    h.observe(card);
    ioCallbacks[0]!([{ target: card.li, isIntersecting: true }]);
    expect(deps.enqueue).not.toHaveBeenCalled();
    vi.advanceTimersByTime(399);
    expect(deps.enqueue).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(deps.enqueue).toHaveBeenCalledTimes(1);
    expect(deps.enqueue.mock.calls[0]![0]).toEqual<Task>({ kind: "release", tralbumType: "a", tralbumId: 100, bandId: 5, priority: 1 });
    expect(h.stateFor(card).status).toBe("loading");
    h.stop();
  });

  it("cancels the dwell when the card leaves before it fires", () => {
    const h = startEnrichment(deps);
    const card = makeCard("a", 101);
    h.observe(card);
    ioCallbacks[0]!([{ target: card.li, isIntersecting: true }]);
    ioCallbacks[0]!([{ target: card.li, isIntersecting: false }]);
    vi.advanceTimersByTime(1_000);
    expect(deps.enqueue).not.toHaveBeenCalled();
    expect(deps.drop).not.toHaveBeenCalled();
    expect(h.stateFor(card).status).toBe("idle");
    h.stop();
  });

  it("drops the task and returns to idle when the card leaves after the task was enqueued", () => {
    const h = startEnrichment(deps);
    const card = makeCard("a", 102, 9);
    h.observe(card);
    ioCallbacks[0]!([{ target: card.li, isIntersecting: true }]);
    vi.advanceTimersByTime(400);
    expect(deps.enqueue).toHaveBeenCalledTimes(1);
    expect(h.stateFor(card).status).toBe("loading");
    ioCallbacks[0]!([{ target: card.li, isIntersecting: false }]);
    expect(deps.drop).toHaveBeenCalledWith("release:a102");
    expect(h.stateFor(card).status).toBe("idle");
    h.stop();
  });

  it("caps at 120 asks per page session: the 121st card gets 'capped' and is never enqueued", () => {
    const h = startEnrichment(deps);
    const cards = Array.from({ length: 121 }, (_, i) => makeCard("t", 1_000 + i));
    for (const c of cards) { h.observe(c); ioCallbacks[0]!([{ target: c.li, isIntersecting: true }]); }
    vi.advanceTimersByTime(400);
    expect(deps.enqueue).toHaveBeenCalledTimes(120);
    for (let i = 0; i < 120; i++) expect(h.stateFor(cards[i]!).status).toBe("loading");
    expect(h.stateFor(cards[120]!).status).toBe("capped");
    h.stop();
  });

  it("a card whose release is already cached is 'loaded' at once, with tracks and prices, and never enqueues", async () => {
    releases.set("a200", release("a", 200));
    const h = startEnrichment(deps);
    const card = makeCard("a", 200);
    h.observe(card);
    ioCallbacks[0]!([{ target: card.li, isIntersecting: true }]);
    await vi.advanceTimersByTimeAsync(0);
    const s = h.stateFor(card);
    expect(s.status).toBe("loaded");
    expect(s.trackCount).toBe(2);
    expect(s.price).toBe(2);
    expect(s.currency).toBe("USD");
    expect(s.purchasable).toBe(true);
    expect(s.tracks).toEqual([{ id: 1, n: 1, title: "One", duration: 100, price: 1 }, { id: 2, n: 2, title: "Two", duration: 200, price: 1 }]);
    vi.advanceTimersByTime(500);
    expect(deps.enqueue).not.toHaveBeenCalled();
    h.stop();
  });

  it("carries a release's preorder flag to the card (011 AC-12)", async () => {
    releases.set("a202", { ...release("a", 202), preorder: true });
    const h = startEnrichment(deps);
    const card = makeCard("a", 202);
    h.observe(card);
    ioCallbacks[0]!([{ target: card.li, isIntersecting: true }]);
    await vi.advanceTimersByTimeAsync(0);
    expect(h.stateFor(card).preorder).toBe(true);
    h.stop();
  });
  it("carries a track's not-streamable flag to the card (011 AC-5)", async () => {
    const r = release("a", 201);
    releases.set("a201", { ...r, tracks: [r.tracks[0]!, { ...r.tracks[1]!, streamable: false as const }] });
    const h = startEnrichment(deps);
    const card = makeCard("a", 201);
    h.observe(card);
    ioCallbacks[0]!([{ target: card.li, isIntersecting: true }]);
    await vi.advanceTimersByTimeAsync(0);
    expect(h.stateFor(card).tracks.map((t) => t.streamable)).toEqual([undefined, false]);
    h.stop();
  });
  it("a stale cached release (an older projection, from an older bundle in another tab) loads at once, with its tracks, and asks for one background refresh, never twice (2026-09-09)", async () => {
    releases.set("a201", { ...release("a", 201), stale: true } as Release);
    const h = startEnrichment(deps);
    const card = makeCard("a", 201);
    h.observe(card);
    ioCallbacks[0]!([{ target: card.li, isIntersecting: true }]);
    await vi.advanceTimersByTimeAsync(0);
    expect(h.stateFor(card).status).toBe("loaded");
    expect(h.stateFor(card).tracks.length).toBe(2);
    await vi.advanceTimersByTimeAsync(400);
    expect(deps.enqueue).toHaveBeenCalledTimes(1);
    expect(deps.enqueue.mock.calls[0]![0]).toMatchObject({ kind: "release", tralbumId: 201, priority: 2 });
    h.refresh();
    await vi.advanceTimersByTimeAsync(0);
    ioCallbacks[0]!([{ target: card.li, isIntersecting: false }]);
    ioCallbacks[0]!([{ target: card.li, isIntersecting: true }]);
    await vi.advanceTimersByTimeAsync(400);
    expect(deps.enqueue).toHaveBeenCalledTimes(1);
    expect(h.stateFor(card).status).toBe("loaded");
    h.stop();
  });

  it("with asking switched off (background off) a visible card stays idle and is never enqueued; rearm() asks for it once asking is on again (review 2026-09-09)", async () => {
    let asking = false;
    const h = startEnrichment({ ...deps, askEnabled: () => asking });
    const card = makeCard("a", 300);
    h.observe(card);
    ioCallbacks[0]!([{ target: card.li, isIntersecting: true }]);
    await vi.advanceTimersByTimeAsync(400);
    expect(deps.enqueue).not.toHaveBeenCalled();
    expect(h.stateFor(card).status).toBe("idle");
    asking = true;
    h.rearm();
    await vi.advanceTimersByTimeAsync(400);
    expect(deps.enqueue).toHaveBeenCalledTimes(1);
    expect(h.stateFor(card).status).toBe("loading");
    h.stop();
  });
  it("the cap counts distinct releases, not asks: a card that left and came back re-asks without spending the cap (review 2026-09-09)", async () => {
    const h = startEnrichment({ ...deps, cap: 1 });
    const a = makeCard("a", 301); const b = makeCard("a", 302);
    h.observe(a); h.observe(b);
    ioCallbacks[0]!([{ target: a.li, isIntersecting: true }]);
    await vi.advanceTimersByTimeAsync(400);
    expect(deps.enqueue).toHaveBeenCalledTimes(1);
    ioCallbacks[0]!([{ target: a.li, isIntersecting: false }]);
    await vi.advanceTimersByTimeAsync(0);
    expect(deps.drop).toHaveBeenCalledTimes(1);
    ioCallbacks[0]!([{ target: a.li, isIntersecting: true }]);
    await vi.advanceTimersByTimeAsync(400);
    expect(deps.enqueue).toHaveBeenCalledTimes(2);
    expect(h.stateFor(a).status).toBe("loading");
    ioCallbacks[0]!([{ target: b.li, isIntersecting: true }]);
    await vi.advanceTimersByTimeAsync(400);
    expect(h.stateFor(b).status).toBe("capped");
    h.stop();
  });
  it("unobserve takes the card off the observer, so a card that left the grid is not tracked any more (review 2026-09-09)", () => {
    const h = startEnrichment(deps);
    const card = makeCard("a", 303);
    h.observe(card);
    h.unobserve(card);
    expect(unobserved).toContain(card.li);
    h.stop();
  });

  it("a loading card whose task left the queue (another tab dropped it when the card left its viewport) asks again while it is on screen, and stays idle when it is not (2026-09-09)", async () => {
    const h = startEnrichment(deps);
    const card = makeCard("a", 305);
    h.observe(card);
    ioCallbacks[0]!([{ target: card.li, isIntersecting: true }]);
    await vi.advanceTimersByTimeAsync(400);
    expect(deps.enqueue).toHaveBeenCalledTimes(1);
    expect(h.stateFor(card).status).toBe("loading");
    h.queueChanged(new Set()); // the queue no longer holds release:a305
    await vi.advanceTimersByTimeAsync(0);
    expect(h.stateFor(card).status).toBe("idle");
    await vi.advanceTimersByTimeAsync(400);
    expect(deps.enqueue).toHaveBeenCalledTimes(2); // asked again: the card is still on screen
    h.queueChanged(new Set(["release:a305"])); // still queued: nothing happens
    await vi.advanceTimersByTimeAsync(400);
    expect(deps.enqueue).toHaveBeenCalledTimes(2);
    ioCallbacks[0]!([{ target: card.li, isIntersecting: false }]);
    await vi.advanceTimersByTimeAsync(0);
    expect(deps.drop).toHaveBeenCalledTimes(1);
    h.stop();
  });

  it("shows the featured track and no loading line for a card never asked", () => {
    deps.featured = (key: string) => (key === "a300" ? { trackId: 9, title: "Featured", num: 1, duration: 55 } : undefined);
    const h = startEnrichment(deps);
    const card = makeCard("a", 300);
    h.observe(card); // never becomes visible: no dwell, no ask
    const s = h.stateFor(card);
    expect(s.status).toBe("idle");
    expect(s.tracks).toEqual([{ id: 9, n: 1, title: "Featured", duration: 55 }]);
    h.stop();
  });

  it("a release landing in the cache flips a loading card to loaded and calls onChange (real cache, fakeBrowser)", async () => {
    fakeBrowser.reset();
    const realDeps: EnrichmentDeps = { ...deps, getRelease: cacheGetRelease, onReleasesChanged };
    const h = startEnrichment(realDeps);
    const card = makeCard("a", 400, 3);
    h.observe(card);
    ioCallbacks[0]!([{ target: card.li, isIntersecting: true }]);
    vi.advanceTimersByTime(400);
    expect(h.stateFor(card).status).toBe("loading");
    await putRelease(release("a", 400, 3));
    await vi.advanceTimersByTimeAsync(0);
    expect(h.stateFor(card).status).toBe("loaded");
    expect(deps.onChange).toHaveBeenCalled();
    h.stop();
  });

  it("flips to failed after failAfterMs since the task was enqueued, absent a landing or a failure signal", () => {
    const h = startEnrichment({ ...deps, failAfterMs: 10 * 60_000 });
    const card = makeCard("a", 500);
    h.observe(card);
    ioCallbacks[0]!([{ target: card.li, isIntersecting: true }]);
    vi.advanceTimersByTime(400);
    expect(h.stateFor(card).status).toBe("loading");
    vi.advanceTimersByTime(10 * 60_000 - 1);
    expect(h.stateFor(card).status).toBe("loading");
    vi.advanceTimersByTime(1);
    expect(h.stateFor(card).status).toBe("failed");
    h.stop();
  });

  it("stop clears every timer: nothing fires after", () => {
    const h = startEnrichment(deps);
    const card = makeCard("a", 600);
    h.observe(card);
    ioCallbacks[0]!([{ target: card.li, isIntersecting: true }]);
    h.stop();
    vi.advanceTimersByTime(10 * 60_000);
    expect(deps.enqueue).not.toHaveBeenCalled();
    expect(deps.onChange).not.toHaveBeenCalled();
  });
});
