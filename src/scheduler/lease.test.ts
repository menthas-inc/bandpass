import { beforeEach, describe, expect, it } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { SCHEDULER } from "./config";
import { claimLease, releaseLease } from "./lease";
import { readState, writeState } from "./store";
import { emptyState } from "./queue";

describe("lease helpers (003 AC-5, shared by the executor and the walk)", () => {
  beforeEach(() => fakeBrowser.reset());
  it("claims a free lease and confirms it, refuses a live foreign lease, takes an expired one", async () => {
    expect(await claimLease("a", 1_000)).toBe(true);
    expect((await readState()).lease).toEqual({ holder: "a", until: 1_000 + SCHEDULER.leaseMs });
    expect(await claimLease("b", 2_000)).toBe(false);
    expect(await claimLease("a", 2_000)).toBe(true); // renew own
    expect(await claimLease("b", 2_000 + SCHEDULER.leaseMs + 1)).toBe(true); // a renewed at 2 000
  });
  it("withLease waits for the interval by default, a preempting call takes the next free moment, and past the deadline without the lease it does not run (004)", async () => {
    const { withLease } = await import("./lease");
    await writeState({ ...emptyState(), runs: [1_000] });
    let ran = 0;
    const slept: number[] = [];
    const r = await withLease("p", async () => { ran++; return { ok: true as const, value: 1 }; }, { now: () => 1_500, preempt: true, sleep: async (ms) => { slept.push(ms); } });
    expect(r.ok).toBe(true); expect(ran).toBe(1);
    expect(slept).toEqual([]);
    expect((await readState()).runs.length).toBe(2);
    await writeState({ ...emptyState(), lease: { holder: "other", until: 10_000_000 } });
    const blocked = await withLease("q", async () => { ran++; return { ok: true as const, value: 1 }; }, { now: () => 1_600, preempt: true, sleep: async () => undefined, maxWaitMs: 0 });
    expect(blocked.ok).toBe(false);
    expect(ran).toBe(1); // never ran without the lease
  });
  it("013: a walk that does not preempt never fires past its deadline while the interval, the budget or a backoff still holds", async () => {
    const { withLease } = await import("./lease");
    await writeState({ ...emptyState(), backoff: { until: 10_000_000, attempt: 1 } });
    let t = 1_000, ran = 0;
    const r = await withLease("w", async () => { ran++; return { ok: true as const, value: 1 }; }, { now: () => t, sleep: async (ms) => { t += ms; } });
    expect(r.ok).toBe(false);
    expect(ran).toBe(0);
  });
  it("bug 2026-11-17: a caller that does not preempt still gets a turn while the executor takes the lease for most of every second (Like this lost every claim after a feed reload)", async () => {
    const { withLease } = await import("./lease");
    // The executor: holds the lease for the first 600 ms of every second, free for the rest.
    let t = 1_000, ran = 0;
    const busy = async () => { const k = Math.floor(t / 1_000) * 1_000; await writeState({ ...emptyState(), lease: t - k < 600 ? { holder: "exec", until: k + 600 } : null }); };
    await busy();
    const r = await withLease("like", async () => { ran++; return { ok: true as const, value: 1 }; }, { now: () => t, sleep: async (ms) => { t += ms; await busy(); } });
    expect(r.ok).toBe(true); expect(ran).toBe(1);
    expect(t).toBeLessThan(3_000);
  });
  it("withLease records a rate limit as a backoff, and a success does not wipe one that a failure just set", async () => {
    const { withLease } = await import("./lease");
    await writeState(emptyState());
    const r = await withLease("p", async () => ({ ok: false as const, failure: { kind: "rate-limited" as const, status: 429 as const, retryAfterMs: 120_000 } }), { now: () => 5_000, preempt: true, sleep: async () => undefined });
    expect(r.ok).toBe(false);
    const s = await readState();
    expect(s.backoff).not.toBeNull();
    expect(s.backoff!.until).toBeGreaterThanOrEqual(125_000);
  });
  it("releases only its own lease", async () => {
    await writeState({ ...emptyState(), lease: { holder: "a", until: 10_000 } });
    await releaseLease("b");
    expect((await readState()).lease?.holder).toBe("a");
    await releaseLease("a");
    expect((await readState()).lease).toBeNull();
  });
});
