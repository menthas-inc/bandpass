import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { SCHEDULER } from "./config";
import { readState, writeState } from "./store";
import { emptyState, enqueue, type Task } from "./queue";
import { startExecutor, type Runner } from "./executor";

const t = (id: number): Task => ({ kind: "release", tralbumType: "a", tralbumId: id, bandId: 1, priority: 1 });
const setVisibility = (v: "visible" | "hidden") => Object.defineProperty(document, "visibilityState", { configurable: true, value: v });

describe("executor", () => {
  let runner: Runner;
  beforeEach(() => {
    fakeBrowser.reset();
    vi.useFakeTimers();
    vi.setSystemTime(1_000_000);
    setVisibility("visible");
    runner = vi.fn(async () => ({ ok: true as const }));
  });
  afterEach(() => vi.useRealTimers());

  it("takes the lease, runs the task, records the run, releases the lease", async () => {
    await writeState(enqueue(emptyState(), t(1)));
    const stop = startExecutor({ holder: "me", runner, enabled: () => true });
    await vi.advanceTimersByTimeAsync(10);
    expect(runner).toHaveBeenCalledTimes(1);
    const s = await readState();
    expect(s.queue.length).toBe(0);
    expect(s.runs.length).toBe(1);
    expect(s.lease).toBeNull();
    expect(s.last).toEqual({ key: "release:a1", ok: true, at: expect.any(Number) });
    stop();
  });
  it("waits the interval between two tasks (the person's interval: these are priority-1 tasks)", async () => {
    await writeState(enqueue(enqueue(emptyState(), t(1)), t(2)));
    const stop = startExecutor({ holder: "me", runner, enabled: () => true });
    await vi.advanceTimersByTimeAsync(10);
    expect(runner).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(SCHEDULER.userIntervalMs - 100);
    expect(runner).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(200);
    expect(runner).toHaveBeenCalledTimes(2);
    stop();
  });
  it("does not run when hidden, when disabled, or when another tab holds a live lease", async () => {
    await writeState(enqueue(emptyState(), t(1)));
    setVisibility("hidden");
    let stop = startExecutor({ holder: "me", runner, enabled: () => true });
    await vi.advanceTimersByTimeAsync(SCHEDULER.minIntervalMs * 2);
    expect(runner).not.toHaveBeenCalled();
    stop();
    setVisibility("visible");
    stop = startExecutor({ holder: "me", runner, enabled: () => false });
    await vi.advanceTimersByTimeAsync(SCHEDULER.minIntervalMs * 2);
    expect(runner).not.toHaveBeenCalled();
    stop();
    await writeState({ ...enqueue(emptyState(), t(1)), lease: { holder: "other", until: Date.now() + SCHEDULER.leaseMs } });
    stop = startExecutor({ holder: "me", runner, enabled: () => true });
    await vi.advanceTimersByTimeAsync(1_000);
    expect(runner).not.toHaveBeenCalled();
    stop();
  });
  it("takes over an expired lease and backs off on failure", async () => {
    await writeState({ ...enqueue(emptyState(), t(1)), lease: { holder: "other", until: Date.now() - 1 } });
    runner = vi.fn(async () => ({ ok: false as const, failure: { kind: "http" as const, status: 500 } }));
    const stop = startExecutor({ holder: "me", runner, enabled: () => true });
    await vi.advanceTimersByTimeAsync(10);
    expect(runner).toHaveBeenCalledTimes(1);
    const s = await readState();
    expect(s.backoff).not.toBeNull();
    expect(s.queue[0]!.attempts).toBe(1);
    expect(s.last).toMatchObject({ key: "release:a1", ok: false, failure: "http 500" });
    await vi.advanceTimersByTimeAsync(SCHEDULER.minIntervalMs * 2);
    expect(runner).toHaveBeenCalledTimes(1);
    stop();
  });
  it("two tabs never run at once: the second sees the first's lease and waits", async () => {
    await writeState(enqueue(enqueue(emptyState(), t(1)), t(2)));
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    const slow: Runner = vi.fn(async () => { await gate; return { ok: true as const }; });
    const fast: Runner = vi.fn(async () => ({ ok: true as const }));
    const stopA = startExecutor({ holder: "a", runner: slow, enabled: () => true });
    await vi.advanceTimersByTimeAsync(5);
    const stopB = startExecutor({ holder: "b", runner: fast, enabled: () => true });
    await vi.advanceTimersByTimeAsync(SCHEDULER.leaseMs / 2);
    expect(fast).not.toHaveBeenCalled();
    release();
    await vi.advanceTimersByTimeAsync(SCHEDULER.minIntervalMs + 100);
    expect((slow as ReturnType<typeof vi.fn>).mock.calls.length + (fast as ReturnType<typeof vi.fn>).mock.calls.length).toBe(2);
    stopA(); stopB();
  });
  it("counts the run and frees the lease even when the runner throws", async () => {
    await writeState(enqueue(emptyState(), t(1)));
    runner = vi.fn(async () => { throw new Error("boom"); });
    const stop = startExecutor({ holder: "me", runner, enabled: () => true });
    await vi.advanceTimersByTimeAsync(10);
    const s = await readState();
    expect(s.runs.length).toBe(1);
    expect(s.lease).toBeNull();
    expect(s.backoff).not.toBeNull();
    stop();
  });
  it("stops on pagehide", async () => {
    await writeState(enqueue(enqueue(emptyState(), t(1)), t(2)));
    startExecutor({ holder: "me", runner, enabled: () => true });
    await vi.advanceTimersByTimeAsync(10);
    window.dispatchEvent(new Event("pagehide"));
    await vi.advanceTimersByTimeAsync(SCHEDULER.minIntervalMs * 3);
    expect(runner).toHaveBeenCalledTimes(1);
  });
  it("backoff escalates across consecutive failures: the run's record does not wipe the attempt count before the failure is counted (review 2026-09-10 night)", async () => {
    await writeState(enqueue(enqueue(emptyState(), t(1)), t(2)));
    runner = vi.fn(async () => ({ ok: false as const, failure: { kind: "http" as const, status: 500 } }));
    const stop = startExecutor({ holder: "me", runner, enabled: () => true });
    await vi.advanceTimersByTimeAsync(10);
    const first = await readState();
    expect(first.backoff!.attempt).toBe(1);
    await vi.advanceTimersByTimeAsync(first.backoff!.until - Date.now() + SCHEDULER.minIntervalMs + 10);
    expect(runner).toHaveBeenCalledTimes(2);
    expect((await readState()).backoff!.attempt).toBe(2);
    stop();
  });
  it("while disabled it keeps polling, so it runs again when the switch returns with no storage change to wake it (2026-09-14: the queue slept after a Rebuild until a reload)", async () => {
    await writeState(enqueue(emptyState(), t(1)));
    let enabled = false;
    const stop = startExecutor({ holder: "me", runner, enabled: () => enabled });
    await vi.advanceTimersByTimeAsync(10);
    expect(runner).not.toHaveBeenCalled();
    enabled = true;
    await vi.advanceTimersByTimeAsync(SCHEDULER.leaseMs);
    expect(runner).toHaveBeenCalledTimes(1);
    stop();
  });
});
