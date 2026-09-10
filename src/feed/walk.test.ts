import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { SCHEDULER } from "../scheduler/config";
import { readState, writeState } from "../scheduler/store";
import { emptyState, recordRun } from "../scheduler/queue";
import type { FeedPage } from "../host/stories";
import type { Story } from "../host/stories";
import { readWalk } from "./walkStore";
import { walk, type WalkProgress } from "./walk";

const DAY = 86_400;
const NOW_S = 1_800_000_000;
const story = (fanId: number, key: string, storyDate: number): Story => ({
  key, type: "fp", storyDate, fan: { id: fanId, name: `Fan ${fanId}` }, item: { type: key.startsWith("a") ? "a" : "t", id: Number(key.slice(1)), title: "T", url: "" },
  band: { id: 1, name: "B" }, albumId: 0, featuredTrack: null, artId: 0, price: 1, currency: "USD", purchasable: true, preorder: false, supporters: 1, tags: [],
});
/** A feed of one story every 2 hours, 20 per page, going back 40 days. */
function fakeFeed(): { fetch: (fanId: number, olderThan: number) => Promise<{ ok: true; value: FeedPage }>; calls: number[] } {
  const calls: number[] = [];
  const all: Story[] = Array.from({ length: 480 }, (_, i) => story(i % 5, `t${i}`, NOW_S - i * 7_200));
  return {
    calls,
    fetch: async (_fanId, olderThan) => {
      calls.push(olderThan);
      const page = all.filter((s) => s.storyDate < olderThan).slice(0, 20);
      return { ok: true, value: { stories: page, oldest: page.length ? page[page.length - 1]!.storyDate : olderThan, newest: page[0]?.storyDate ?? olderThan, end: page.length === 0 } };
    },
  };
}

describe("walk (003 AC-5, AC-6)", () => {
  let progress: WalkProgress[];
  beforeEach(() => { fakeBrowser.reset(); vi.useFakeTimers(); vi.setSystemTime(NOW_S * 1000); progress = []; });
  afterEach(() => vi.useRealTimers());

  it("walks page by page, two seconds apart under the lease, records runs, persists, reports days, stops when covered", async () => {
    const feed = fakeFeed();
    const done = walk({ fanId: 1, holder: "w", untilSeconds: NOW_S - 3 * DAY, daysAsked: 3, newestOnPage: NOW_S, fetchPage: feed.fetch, onProgress: (p) => progress.push(p) });
    await vi.advanceTimersByTimeAsync(10);
    expect(feed.calls.length).toBe(1);
    await vi.advanceTimersByTimeAsync(SCHEDULER.minIntervalMs - 100);
    expect(feed.calls.length).toBe(1);
    await vi.advanceTimersByTimeAsync(200);
    expect(feed.calls.length).toBe(2);
    await vi.advanceTimersByTimeAsync(SCHEDULER.minIntervalMs * 6);
    const r = await done;
    expect(r.stopped).toBe("covered");
    expect(progress.every((p) => !p.paused)).toBe(true); // the two-second gap is not a pause
    // 3 days = 36 stories = 2 pages (40 stories, oldest at 78 h)
    expect(feed.calls.length).toBe(2);
    const s = await readState();
    expect(s.runs.length).toBe(2);
    expect(s.lease).toBeNull();
    const w = await readWalk(1);
    expect(w.stories.length).toBe(40);
    expect(progress[progress.length - 1]).toMatchObject({ daysAsked: 3, daysDone: 3, paused: false });
    expect(progress.some((p) => p.daysDone > 0 && p.daysDone < 3)).toBe(true);
  });
  it("makes no request when the stored walk already covers the range, and extends from the stored oldest otherwise", async () => {
    const feed = fakeFeed();
    let r = await runWalk(walk({ fanId: 1, holder: "w", untilSeconds: NOW_S - 3 * DAY, daysAsked: 3, newestOnPage: NOW_S, fetchPage: feed.fetch }));
    expect(r.stopped).toBe("covered");
    const calls = feed.calls.length;
    r = await runWalk(walk({ fanId: 1, holder: "w", untilSeconds: NOW_S - 2 * DAY, daysAsked: 2, newestOnPage: NOW_S, fetchPage: feed.fetch }));
    expect(r.stopped).toBe("covered");
    expect(feed.calls.length).toBe(calls);
    r = await runWalk(walk({ fanId: 1, holder: "w", untilSeconds: NOW_S - 7 * DAY, daysAsked: 7, newestOnPage: NOW_S, fetchPage: feed.fetch }));
    expect(r.stopped).toBe("covered");
    // 7 days = 84 stories: two more pages from the stored oldest (story 39), no re-walk of the top.
    expect(feed.calls.slice(calls)).toEqual([NOW_S - 39 * 7_200, NOW_S - 59 * 7_200, NOW_S - 79 * 7_200]);
  });
  it("re-walks only the newer gap when the page has newer stories than the store", async () => {
    const feed = fakeFeed();
    await runWalk(walk({ fanId: 1, holder: "w", untilSeconds: NOW_S - 3 * DAY, daysAsked: 3, newestOnPage: NOW_S, fetchPage: feed.fetch }));
    const before = feed.calls.length;
    const r = await runWalk(walk({ fanId: 1, holder: "w", untilSeconds: NOW_S - 3 * DAY, daysAsked: 3, newestOnPage: NOW_S + 60, fetchPage: feed.fetch }));
    expect(r.stopped).toBe("covered");
    expect(feed.calls.length - before).toBe(1); // the top page overlapped the store entirely
  });
  it("stops with end when the feed runs out, with rate-limited on a 429 (setting the queue's backoff), and with cancelled on abort", async () => {
    const feed = fakeFeed();
    let r = await runWalk(walk({ fanId: 1, holder: "w", untilSeconds: NOW_S - 60 * DAY, daysAsked: 60, newestOnPage: NOW_S, fetchPage: feed.fetch }), 60);
    expect(r.stopped).toBe("end");
    expect((await readWalk(1)).end).toBe(true);

    fakeBrowser.reset();
    const limited = vi.fn(async () => ({ ok: false as const, failure: { kind: "rate-limited" as const, status: 429 as const, retryAfterMs: 60_000 } }));
    r = await runWalk(walk({ fanId: 2, holder: "w", untilSeconds: NOW_S - 3 * DAY, daysAsked: 3, newestOnPage: NOW_S, fetchPage: limited }));
    expect(r.stopped).toBe("rate-limited");
    expect(limited).toHaveBeenCalledTimes(1);
    const s = await readState();
    expect(s.backoff!.until).toBeGreaterThanOrEqual(Date.now() + 60_000);
    expect(s.lease).toBeNull();

    fakeBrowser.reset();
    const ac = new AbortController();
    const slow = fakeFeed();
    const p = walk({ fanId: 3, holder: "w", untilSeconds: NOW_S - 30 * DAY, daysAsked: 30, newestOnPage: NOW_S, fetchPage: slow.fetch, signal: ac.signal });
    await vi.advanceTimersByTimeAsync(SCHEDULER.minIntervalMs + 10);
    ac.abort();
    r = await runWalk(p);
    expect(r.stopped).toBe("cancelled");
    expect(slow.calls.length).toBe(2);
    expect((await readWalk(3)).stories.length).toBe(40); // what was walked is kept
  });
  it("waits for the budget and for a foreign lease, and pauses while the tab is hidden", async () => {
    let state = emptyState();
    for (let i = 0; i < SCHEDULER.hourlyBudget; i++) state = recordRun(state, Date.now() - 3_000_000 + i);
    await writeState(state);
    const feed = fakeFeed();
    let visible = true;
    const p = walk({ fanId: 1, holder: "w", untilSeconds: NOW_S - DAY, daysAsked: 1, newestOnPage: NOW_S, fetchPage: feed.fetch, isVisible: () => visible, onProgress: (x) => progress.push(x) });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(feed.calls.length).toBe(0);
    expect(progress.some((x) => x.paused)).toBe(true); // a budget wait is announced
    await vi.advanceTimersByTimeAsync(600_000);
    expect(feed.calls.length).toBe(1);
    visible = false;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(feed.calls.length).toBe(1);
    visible = true;
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(SCHEDULER.minIntervalMs * 3);
    const r = await p;
    expect(r.stopped).toBe("covered");
  });
});

async function runWalk<T>(p: Promise<T>, seconds = 20): Promise<T> {
  let settled = false; let value!: T;
  void p.then((v) => { settled = true; value = v; });
  for (let i = 0; i < seconds * 10 && !settled; i++) await vi.advanceTimersByTimeAsync(100);
  if (!settled) throw new Error("walk did not settle");
  return value;
}

describe("the walk feeds the page session's fan directory (2026-09-10)", () => {
  it("remembers every thumb fan a fetched page carries", async () => {
    const { walk } = await import("./walk");
    const { fanIdOf, resetFanDirectory } = await import("./fanDirectory");
    const { fakeBrowser } = await import("wxt/testing/fake-browser");
    fakeBrowser.reset(); resetFanDirectory();
    const nowS = Math.floor(Date.now() / 1000);
    const page = { ok: true as const, value: { stories: [], oldest: 0, newest: 0, end: true, thumbFans: [{ fanId: 4242, slug: "walked-fan" }] } };
    await walk({ fanId: 1, holder: "t", untilSeconds: nowS - 86_400, daysAsked: 1, newestOnPage: nowS, fetchPage: async () => page, isVisible: () => true });
    expect(fanIdOf("walked-fan")).toBe(4242);
  });
});
