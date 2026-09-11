import { describe, expect, it } from "vitest";
import type { SchedulerState, Task } from "./queue";
import { describeQueue, jobRow, trackJob, type Job } from "./job";

const t = (id: number): Task => ({ kind: "collectors", tralbumType: "a", tralbumId: id, priority: 2 });
const state = (n: number, over: Partial<SchedulerState> = {}): SchedulerState => ({ queue: Array.from({ length: n }, (_, i) => t(i)), lease: null, runs: [], backoff: null, ...over });

describe("trackJob: the background queue as one job with a size and a progress", () => {
  it("a new job's size is the queue as it stands; the size only grows until the queue empties", () => {
    let job: Job | null = trackJob(null, state(0));
    expect(job).toEqual({ total: 0, remaining: 0 });
    job = trackJob(job, state(40));
    expect(job).toEqual({ total: 40, remaining: 40 });
    job = trackJob(job, state(38));
    expect(job).toEqual({ total: 40, remaining: 38 });
    job = trackJob(job, state(120)); // more cards loaded mid-job
    expect(job).toEqual({ total: 120, remaining: 120 });
    job = trackJob(job, state(37));
    expect(job.total).toBe(120);
    job = trackJob(job, state(0));
    expect(job).toEqual({ total: 0, remaining: 0 });
    job = trackJob(job, state(3));
    expect(job).toEqual({ total: 3, remaining: 3 });
  });
});

describe("jobRow: what the rail shows for it", () => {
  const now = 1_000_000;
  it("says nothing when idle or when background is off; counts done of total while waiting", () => {
    expect(jobRow(state(0), { total: 0, remaining: 0 }, { background: true, now })).toBeNull();
    expect(jobRow(state(37), { total: 120, remaining: 37 }, { background: false, now })).toBeNull();
    expect(jobRow(state(37), { total: 120, remaining: 37 }, { background: true, now })).toEqual({ label: "Fetching buyer lists", done: 83, of: 120 });
  });
  it("names the work by what is queued, and the pause and the budget by their wait", () => {
    const releases = state(2); releases.queue = [{ kind: "release", tralbumType: "a", tralbumId: 1, bandId: 1, priority: 2 }, { kind: "release", tralbumType: "a", tralbumId: 2, bandId: 1, priority: 2 }];
    expect(jobRow(releases, { total: 4, remaining: 2 }, { background: true, now })!.label).toBe("Fetching release details");
    const mixed = state(2); mixed.queue = [t(1), { kind: "release", tralbumType: "a", tralbumId: 2, bandId: 1, priority: 2 }];
    expect(jobRow(mixed, { total: 4, remaining: 2 }, { background: true, now })!.label).toBe("Fetching buyer lists and details");
    expect(jobRow(state(9, { backoff: { until: now + 5 * 60_000, attempt: 1 } }), { total: 9, remaining: 9 }, { background: true, now })).toEqual({ label: "Paused · retrying in 5 min", done: 0, of: 9 });
    expect(jobRow(state(9, { backoff: { until: now + 20_000, attempt: 1 } }), { total: 9, remaining: 9 }, { background: true, now })!.label).toBe("Paused · retrying in a minute");
    const spent = state(9, { runs: Array.from({ length: 1_000 }, () => now - 1000) });
    expect(jobRow(spent, { total: 9, remaining: 9 }, { background: true, now })!.label).toBe("Done for this hour · 9 waiting");
  });
  it("says the page is what holds the queue when the tab is hidden: nothing fetches from a hidden tab", () => {
    expect(jobRow(state(37), { total: 120, remaining: 37 }, { background: true, now, visible: false })).toEqual({ label: "Waiting for this tab", done: 83, of: 120 });
    expect(jobRow(state(37), { total: 120, remaining: 37 }, { background: true, now, visible: true })!.label).toBe("Fetching buyer lists");
    // A pause or a spent budget is the reason whatever the tab does.
    expect(jobRow(state(9, { backoff: { until: now + 5 * 60_000, attempt: 1 } }), { total: 9, remaining: 9 }, { background: true, now, visible: false })!.label).toBe("Paused · retrying in 5 min");
  });
});

describe("describeQueue: the recommendations tab's line for the queue (2026-09-10 night)", () => {
  it("names waiting, paused and budget, and nothing when idle", () => {
    expect(describeQueue({ kind: "idle" })).toBeNull();
    expect(describeQueue({ kind: "waiting", count: 12 })).toBe("Queue: 12 waiting");
    expect(describeQueue({ kind: "paused", untilMs: 4 * 60_000 })).toBe("Queue paused · retrying in 4 min");
    expect(describeQueue({ kind: "paused", untilMs: 20_000 })).toBe("Queue paused · retrying in a minute");
    expect(describeQueue({ kind: "budget", untilMs: 10 * 60_000 })).toBe("Queue: done for this hour · 10 min");
  });
  it("names the last task's outcome after the line, and alone when the queue is idle, so a failing item is visible without the console", () => {
    // The outcome in words, never the item's key (AC-18; security and UX reviews 2026-09-10 night).
    expect(describeQueue({ kind: "waiting", count: 3 }, { key: "release:a1", ok: false, failure: "shape 200", at: 0 })).toBe("Queue: 3 waiting · last: a release, failed (shape 200)");
    expect(describeQueue({ kind: "idle" }, { key: "collectors:a2", ok: true, at: 0 })).toBe("Queue idle · last: a buyer list, ok");
  });
});
