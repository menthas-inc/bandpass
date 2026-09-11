// The pass driver (009 AC-1, AC-2, AC-14): runs the pass only while Collect, background and
// Bandpass are on, restarts after each stop with a wait that fits the stop, stops on switch-off.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { startCollecting, waitAfter } from "./collect";
import { readDriverState } from "./stores";
import type { PassResult } from "./pass";

describe("waitAfter", () => {
  it("fits the stop: an hour after the budget or a rate limit, a minute after another tab, half an hour after done, ten minutes after off, never after changed", () => {
    expect(waitAfter("budget")).toBe(60 * 60_000);
    expect(waitAfter("rate-limited")).toBe(60 * 60_000);
    expect(waitAfter("network")).toBe(10 * 60_000);
    expect(waitAfter("other-tab")).toBe(60_000);
    expect(waitAfter("done")).toBe(30 * 60_000);
    expect(waitAfter("changed")).toBeNull();
    expect(waitAfter("off")).toBe(10 * 60_000);
    expect(waitAfter("cancelled")).toBeNull();
  });
});

describe("startCollecting", () => {
  beforeEach(() => { fakeBrowser.reset(); vi.useFakeTimers(); });
  const settings = (over: Partial<{ enabled: boolean; background: boolean; recommend: boolean }> = {}) => ({ enabled: true, background: true, recommend: true, recommendExplore: "normal" as const, ...over });
  it("runs the pass when every switch is on, waits after a stop, and cancels on switch-off", async () => {
    await fakeBrowser.storage.local.set({ settings: settings() });
    let signal: AbortSignal | undefined;
    // The first run ends at once; the second hangs like a real pass until it is cancelled.
    const run = vi.fn((o: { signal?: AbortSignal }): Promise<PassResult> => {
      signal = o.signal;
      if (run.mock.calls.length === 1) return Promise.resolve({ stopped: "done", calls: 1 });
      return new Promise((resolve) => o.signal?.addEventListener("abort", () => resolve({ stopped: "cancelled", calls: 0 })));
    });
    const h = startCollecting({ fanId: 9, holder: "h", run });
    await vi.advanceTimersByTimeAsync(10);
    expect(run).toHaveBeenCalledTimes(1);
    expect(await readDriverState(Date.now())).toMatchObject({ state: "waiting", reason: "done" });
    await vi.advanceTimersByTimeAsync(30 * 60_000 + 10);
    expect(run).toHaveBeenCalledTimes(2);
    await fakeBrowser.storage.local.set({ settings: settings({ recommend: false }) });
    await vi.advanceTimersByTimeAsync(10);
    expect(signal?.aborted).toBe(true);
    await vi.advanceTimersByTimeAsync(60 * 60_000);
    expect(run).toHaveBeenCalledTimes(2);
    h.stop();
  });
  it("never starts while Collect or background is off, and starts when they turn on", async () => {
    await fakeBrowser.storage.local.set({ settings: settings({ background: false }) });
    const run = vi.fn(async (): Promise<PassResult> => ({ stopped: "done", calls: 0 }));
    const h = startCollecting({ fanId: 9, holder: "h", run });
    await vi.advanceTimersByTimeAsync(10);
    expect(run).not.toHaveBeenCalled();
    await fakeBrowser.storage.local.set({ settings: settings() });
    await vi.advanceTimersByTimeAsync(10);
    expect(run).toHaveBeenCalledTimes(1);
    h.stop();
  });
  it("a changed stop ends the loop until the next page load", async () => {
    await fakeBrowser.storage.local.set({ settings: settings() });
    const run = vi.fn(async (): Promise<PassResult> => ({ stopped: "changed", calls: 3 }));
    const h = startCollecting({ fanId: 9, holder: "h", run });
    await vi.advanceTimersByTimeAsync(10);
    await vi.advanceTimersByTimeAsync(2 * 60 * 60_000);
    expect(run).toHaveBeenCalledTimes(1);
    h.stop();
  });
});
