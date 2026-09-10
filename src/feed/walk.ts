// The walk: older stories as data, page by page, until the chosen range is covered.
// A user action, but it shares the background queue's lease, interval and hourly
// budget so there is one Bandpass request in flight, ever (003 AC-5). Every page
// is persisted as it lands, so a cancelled or cut-short walk keeps what it got.
import { olderStories, type FeedPage } from "../host/stories";
import { rememberFans } from "./fanDirectory";
import type { Failure, Result } from "../host/http";
import { SCHEDULER } from "../scheduler/config";
import { claimLease, releaseLease } from "../scheduler/lease";
import { nextRunAt, recordFailure, recordRun } from "../scheduler/queue";
import { readState, updateState } from "../scheduler/store";
import { appendWalk, readWalk, storyId, type Walk } from "./walkStore";
import { toWalked } from "./walkStore";

export type WalkStop = "covered" | "end" | "cancelled" | "rate-limited" | "network" | "error";
const LONG_WAIT_MS = 10_000;
export interface WalkProgress { daysDone: number; daysAsked: number; stories: number; paused: boolean }
export interface WalkResult { stopped: WalkStop; walk: Walk; /** Stored stories inside the range. */ inRange: number }

export interface WalkOptions {
  fanId: number;
  /** The lease holder id, shared with this tab's executor. */
  holder: string;
  /** Unix seconds: the range's start. */
  untilSeconds: number;
  daysAsked: number;
  /** The newest story date the page reports; a store older than this has a gap at the top. */
  newestOnPage: number;
  signal?: AbortSignal;
  onProgress?: (p: WalkProgress) => void;
  fetchPage?: (fanId: number, olderThan: number) => Promise<Result<FeedPage>>;
  isVisible?: () => boolean;
  now?: () => number;
}

const sleep = (ms: number, signal?: AbortSignal) => new Promise<void>((resolve) => {
  const t = setTimeout(done, Math.max(0, ms));
  function done() { clearTimeout(t); signal?.removeEventListener("abort", done); resolve(); }
  signal?.addEventListener("abort", done, { once: true });
});

const waitVisible = (isVisible: () => boolean, signal?: AbortSignal) => new Promise<void>((resolve) => {
  if (isVisible()) return resolve();
  const check = () => { if (isVisible() || signal?.aborted) { document.removeEventListener("visibilitychange", check); signal?.removeEventListener("abort", check); resolve(); } };
  document.addEventListener("visibilitychange", check);
  signal?.addEventListener("abort", check, { once: true });
});

export async function walk(o: WalkOptions): Promise<WalkResult> {
  const now = o.now ?? Date.now;
  const fetchPage = o.fetchPage ?? olderStories;
  const isVisible = o.isVisible ?? (() => document.visibilityState === "visible");
  const nowSeconds = () => Math.floor(now() / 1000);
  const inRange = (w: Walk) => w.stories.filter((s) => s.storyDate >= o.untilSeconds).length;
  const report = (cursor: number, w: Walk, paused: boolean) => {
    const done = Math.min(o.daysAsked, Math.max(0, (nowSeconds() - cursor) / 86_400));
    o.onProgress?.({ daysDone: Math.round(done * 10) / 10, daysAsked: o.daysAsked, stories: inRange(w), paused });
  };

  let stored = await readWalk(o.fanId);
  const topCovered = stored.newest !== null && stored.newest >= o.newestOnPage;
  if (topCovered && stored.oldest !== null && (stored.oldest <= o.untilSeconds || stored.end)) {
    report(o.untilSeconds, stored, false);
    return { stopped: stored.oldest <= o.untilSeconds ? "covered" : "end", walk: stored, inRange: inRange(stored) };
  }
  // Start at the top when the store has a gap there, else continue from the stored oldest.
  let cursor = topCovered && stored.oldest !== null ? stored.oldest : nowSeconds() + 1;
  let known = new Set(stored.stories.map(storyId));
  report(topCovered ? cursor : nowSeconds(), stored, false);

  for (;;) {
    if (o.signal?.aborted) return { stopped: "cancelled", walk: stored, inRange: inRange(stored) };
    // Pace: the queue's interval, budget and backoff, then the lease, then a visible tab.
    const state = await readState();
    const at = nextRunAt(state, now());
    // The ordinary two-second gap is not a pause worth announcing; a budget or backoff wait is.
    if (at > now()) { report(cursor, stored, at - now() > LONG_WAIT_MS); await sleep(Math.min(at - now(), 60_000), o.signal); continue; }
    if (!isVisible()) { report(cursor, stored, true); await waitVisible(isVisible, o.signal); continue; }
    if (!(await claimLease(o.holder, now()))) { await sleep(SCHEDULER.leaseMs / 3, o.signal); continue; }
    if (o.signal?.aborted) { await releaseLease(o.holder); return { stopped: "cancelled", walk: stored, inRange: inRange(stored) }; }

    let page: Result<FeedPage>;
    try {
      page = await fetchPage(o.fanId, cursor);
    } catch {
      page = { ok: false, failure: { kind: "network" } };
    } finally {
      await updateState((s) => ({ ...recordRun(s, now()), lease: s.lease?.holder === o.holder ? null : s.lease })).catch(() => undefined);
    }
    if (!page.ok) {
      const f: Failure = page.failure;
      await updateState((s) => recordFailure(s, "walk", now(), f)).catch(() => undefined);
      report(cursor, stored, false);
      return { stopped: f.kind === "rate-limited" ? "rate-limited" : f.kind === "network" ? "network" : "error", walk: stored, inRange: inRange(stored) };
    }
    const { stories, oldest, end } = page.value;
    // The page's thumbs feed the session's fan directory; the walk store keeps none of it.
    rememberFans((page.value.thumbFans ?? []).map((f) => ({ id: f.fanId, slug: f.slug })));
    const fresh = stories.map(toWalked);
    const allKnown = fresh.length > 0 && fresh.every((s) => known.has(storyId(s)));
    stored = await appendWalk(o.fanId, fresh, { oldest: end ? cursor : oldest, end }, nowSeconds());
    known = new Set(stored.stories.map(storyId));

    if (end) { report(o.untilSeconds, stored, false); return { stopped: "end", walk: stored, inRange: inRange(stored) }; }
    // A page that does not move the cursor back would loop forever under the shared budget; treat it as an error.
    if (oldest >= cursor && !(allKnown && stored.oldest !== null && stored.oldest < cursor)) { report(cursor, stored, false); return { stopped: "error", walk: stored, inRange: inRange(stored) }; }
    if (allKnown && stored.oldest !== null && stored.oldest < cursor) {
      // Reached the stretch already stored: jump past it.
      if (stored.oldest <= o.untilSeconds) { report(o.untilSeconds, stored, false); return { stopped: "covered", walk: stored, inRange: inRange(stored) }; }
      cursor = stored.oldest;
    } else {
      cursor = oldest;
    }
    report(cursor, stored, false);
    if (cursor <= o.untilSeconds) return { stopped: "covered", walk: stored, inRange: inRange(stored) };
    await sleep(SCHEDULER.minIntervalMs, o.signal);
  }
}
