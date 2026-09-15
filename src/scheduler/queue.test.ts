import { describe, expect, it } from "vitest";
import { SCHEDULER } from "./config";
import { bandCallsToday, clearQueue, emptyState, enqueue, next, raise, recordBandCall, recordFailure, recordRun, recordSuccess, status, taskKey, type Task } from "./queue";

const t = (id: number, priority = 2): Task => ({ kind: "release", tralbumType: "a", tralbumId: id, bandId: 7, priority });
const HOUR = 3_600_000;

describe("queue", () => {
  it("collapses duplicate keys keeping the higher priority, and raise works", () => {
    let s = enqueue(emptyState(), t(1, 2));
    s = enqueue(s, t(1, 1));
    expect(s.queue.length).toBe(1);
    expect(s.queue[0]!.priority).toBe(1);
    s = enqueue(s, t(2, 3));
    s = raise(s, "release:a2", 1);
    expect(s.queue.find((x) => x.tralbumId === 2)!.priority).toBe(1);
  });
  it("picks the highest priority task when the interval has passed", () => {
    let s = enqueue(enqueue(emptyState(), t(1, 2)), t(2, 1));
    expect(next(s, 10_000)?.tralbumId).toBe(2);
    s = recordSuccess(recordRun(s, 10_000), "release:a2");
    expect(next(s, 10_000 + SCHEDULER.minIntervalMs - 1)).toBeNull();
    expect(next(s, 10_000 + SCHEDULER.minIntervalMs)?.tralbumId).toBe(1);
  });
  it("a person-driven task (priority 1 or better) runs one second after the last request; background tasks keep the two-second interval (tweak 2026-09-09)", () => {
    let s = recordSuccess(recordRun(enqueue(emptyState(), t(1, 1)), 10_000), "release:a9");
    expect(next(s, 10_000 + SCHEDULER.userIntervalMs - 1)).toBeNull();
    expect(next(s, 10_000 + SCHEDULER.userIntervalMs)?.tralbumId).toBe(1);
    s = recordSuccess(recordRun(enqueue(emptyState(), t(2, 2)), 10_000), "release:a9");
    expect(next(s, 10_000 + SCHEDULER.userIntervalMs)).toBeNull();
    expect(next(s, 10_000 + SCHEDULER.minIntervalMs)?.tralbumId).toBe(2);
  });
  it("stops for the hour when the budget is spent", () => {
    let s = emptyState();
    for (let i = 0; i < SCHEDULER.hourlyBudget; i++) s = recordRun(s, i * 1_000);
    s = enqueue(s, t(1));
    const now = SCHEDULER.hourlyBudget * 1_000 + 60_000;
    expect(next(s, now)).toBeNull();
    expect(status(s, now).kind).toBe("budget");
    expect(next(s, HOUR + 1)).not.toBeNull();
  });
  it("010: band calls are counted in a rolling day, pruned on write, apart from the hour's runs", () => {
    let s = emptyState();
    for (let i = 0; i < 5; i++) s = recordBandCall(s, i * 3_600_000);
    expect(bandCallsToday(s, 4 * 3_600_000 + 1)).toBe(5);
    expect(bandCallsToday(s, 24 * 3_600_000 + 1)).toBe(4);
    s = recordBandCall(s, 30 * 3_600_000);
    expect(s.bandCalls?.length).toBe(1);
    expect(s.runs.length).toBe(0);
  });
  it("backs off on failure with a floor, a cap and Retry-After honoured", () => {
    let s = enqueue(emptyState(), t(1));
    s = recordFailure(s, "release:a1", 0, { kind: "http", status: 503 });
    expect(s.backoff!.until).toBeGreaterThanOrEqual(SCHEDULER.backoffBaseMs);
    expect(s.backoff!.until).toBeLessThanOrEqual(SCHEDULER.backoffBaseMs * 1.5);
    expect(next(s, 1_000)).toBeNull();
    s = recordFailure(s, "release:a1", 0, { kind: "rate-limited", status: 429, retryAfterMs: 120_000 });
    expect(s.backoff!.until).toBeGreaterThanOrEqual(120_000);
    for (let i = 0; i < 10; i++) s = recordFailure(s, "release:a1", 0, { kind: "http", status: 503 });
    expect(s.backoff!.until).toBeLessThanOrEqual(SCHEDULER.backoffMaxMs * 1.5);
  });
  it("drops a task after the attempt limit", () => {
    let s = enqueue(emptyState(), t(1));
    for (let i = 0; i < SCHEDULER.maxAttempts; i++) s = recordFailure(s, "release:a1", 0, { kind: "http", status: 500 });
    expect(s.queue.length).toBe(0);
  });
  it("caps the queue by dropping the lowest priority", () => {
    let s = emptyState();
    for (let i = 0; i < SCHEDULER.maxQueue; i++) s = enqueue(s, t(i, 2));
    s = enqueue(s, t(9_999, 1));
    expect(s.queue.length).toBe(SCHEDULER.maxQueue);
    expect(s.queue.some((x) => x.tralbumId === 9_999)).toBe(true);
    s = enqueue(s, t(8_888, 3));
    expect(s.queue.some((x) => x.tralbumId === 8_888)).toBe(false);
  });
  it("reports each status", () => {
    const now = 100_000;
    expect(status(emptyState(), now)).toEqual({ kind: "idle" });
    expect(status(enqueue(emptyState(), t(1)), now)).toEqual({ kind: "waiting", count: 1 });
    const paused = recordFailure(enqueue(emptyState(), t(1)), "release:a1", now, { kind: "http", status: 500 });
    expect(status(paused, now).kind).toBe("paused");
  });
  it("keys tasks by kind so a release and a collectors task for one item coexist (003 AC-13)", () => {
    const c: Task = { kind: "collectors", tralbumType: "a", tralbumId: 1, priority: 2 };
    let s = enqueue(enqueue(emptyState(), t(1)), c);
    expect(s.queue.length).toBe(2);
    expect(taskKey(c)).toBe("collectors:a1");
    expect(taskKey(t(1))).toBe("release:a1");
    s = recordSuccess(s, "collectors:a1");
    expect(s.queue.map(taskKey)).toEqual(["release:a1"]);
  });
  it("holds a render cap's worth of tasks before dropping the lowest priority", () => {
    let s = emptyState();
    for (let i = 0; i < SCHEDULER.maxQueue; i++) s = enqueue(s, { kind: "collectors", tralbumType: "t", tralbumId: i, priority: 2 });
    expect(s.queue.length).toBe(SCHEDULER.maxQueue);
    s = enqueue(s, { kind: "collectors", tralbumType: "t", tralbumId: 99_999, priority: 1 });
    expect(s.queue.length).toBe(SCHEDULER.maxQueue);
    expect(s.queue.some((x) => x.tralbumId === 99_999)).toBe(true);
  });
});

describe("clearQueue (the rail's clear button, 2026-09-09)", () => {
  it("empties the queue and nothing else: the runs and the backoff stay, so the budget and the pause are still true", () => {
    const now = 1_000_000;
    let s = enqueue(enqueue(emptyState(), { kind: "release", tralbumType: "a", tralbumId: 1, bandId: 2, priority: 1 }), { kind: "collectors", tralbumType: "t", tralbumId: 3, priority: 2 });
    s = recordRun(s, now);
    s = recordFailure(s, "release:a1", now, { kind: "network" });
    const cleared = clearQueue(s);
    expect(cleared.queue).toEqual([]);
    expect(cleared.runs).toEqual(s.runs);
    expect(cleared.backoff).toEqual(s.backoff);
    expect(status(cleared, now).kind).toBe("idle");
  });
  it("a shape answer or a 4xx counts the task's attempts and pauses nothing; a 5xx, a 429 and a network failure back off (2026-09-10 night: one bad item must not hold every card's tracks)", () => {
    let s = enqueue(enqueue(emptyState(), t(1, 1)), t(2, 1));
    s = recordFailure(s, taskKey(t(1, 1)), 0, { kind: "shape" });
    expect(s.backoff).toBeNull(); expect(s.queue.find((x) => taskKey(x) === taskKey(t(1, 1)))!.attempts).toBe(1);
    s = recordFailure(s, taskKey(t(1, 1)), 0, { kind: "http", status: 404 });
    expect(s.backoff).toBeNull();
    // A refusal (401, 403) is Bandcamp pushing back: it pauses like a 429 (host-page review 2026-09-10 night).
    expect(recordFailure(s, taskKey(t(2, 1)), 0, { kind: "http", status: 403 }).backoff).not.toBeNull();
    s = recordFailure(s, taskKey(t(1, 1)), 0, { kind: "shape" });
    expect(s.queue.map(taskKey)).toEqual([taskKey(t(2, 1))]);
    expect(recordFailure(s, taskKey(t(2, 1)), 0, { kind: "http", status: 502 }).backoff).not.toBeNull();
    expect(recordFailure(s, taskKey(t(2, 1)), 0, { kind: "network" }).backoff).not.toBeNull();
    expect(recordFailure(s, taskKey(t(2, 1)), 0, { kind: "rate-limited", status: 429 }).backoff).not.toBeNull();
  });
});
