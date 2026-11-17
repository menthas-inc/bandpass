// The one storage lease that makes "one Bandpass request in flight" true across
// tabs, shared by the executor and 003's walk. Compare-and-set over storage: claim
// only when no live foreign lease exists, then re-read to see who actually won.
import type { Result } from "../host/http";
import { SCHEDULER } from "./config";
import { nextRunAt, recordFailure, recordRun } from "./queue";
import { readState, updateState } from "./store";

/** True when `holder` holds the lease after this call. */
export async function claimLease(holder: string, now: number): Promise<boolean> {
  const live = (s: { lease: { holder: string; until: number } | null }) => s.lease && s.lease.until > now && s.lease.holder !== holder;
  const before = await readState();
  if (live(before)) return false;
  await updateState((s) => (live(s) ? s : { ...s, lease: { holder, until: now + SCHEDULER.leaseMs } }));
  const confirmed = await readState();
  return confirmed.lease?.holder === holder;
}

/**
 * One request under the lease: claims, runs, counts the run, frees, and records a
 * rate-limit or network failure the way the executor does (so a press never wipes a
 * backoff Bandcamp asked for). The default waits for the interval and budget like a
 * background task. `preempt` is for a person's own press: it waits only for a request
 * already in flight, never for the interval. Past `maxWaitMs` without the lease the
 * request is not made: one Bandpass request in flight, ever.
 */
export async function withLease<T>(holder: string, fn: () => Promise<Result<T>>, opts: { now?: () => number; maxWaitMs?: number; sleep?: (ms: number) => Promise<void>; preempt?: boolean } = {}): Promise<Result<T>> {
  const now = opts.now ?? Date.now;
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  // A person's press waits out a whole lease rather than giving up before a stale one from a page that is gone can lapse (2026-10-08).
  const deadline = now() + (opts.maxWaitMs ?? (opts.preempt ? SCHEDULER.leaseMs : 20_000));
  let held = false;
  for (;;) {
    if (!opts.preempt) {
      const state = await readState();
      const at = nextRunAt(state, now());
      if (at > now() && now() < deadline) { await sleep(Math.min(at - now(), 1_000)); continue; }
      // 013 (host-page review): a walk nobody pressed never fires past its deadline while the interval, the budget or a backoff holds.
      if (at > now()) break;
    }
    if (await claimLease(holder, now())) { held = true; break; }
    if (now() >= deadline) break;
    // A lost claim looks again soon, preempting or not: the executor takes the lease back within a second of each request,
    // so a five-second wait missed every gap and a press under the lease (Like this) gave up after a reload (bug 2026-11-17).
    // The pacing is unchanged: the interval, the budget and a backoff are still read above before each claim.
    await sleep(200);
  }
  if (!held) return { ok: false, failure: { kind: "network" } };
  let result: Result<T>;
  try {
    result = await fn();
  } catch {
    result = { ok: false, failure: { kind: "network" } };
  } finally {
    await updateState((s) => ({ ...recordRun(s, now()), lease: s.lease?.holder === holder ? null : s.lease })).catch(() => undefined);
  }
  if (!result.ok && (result.failure.kind === "rate-limited" || result.failure.kind === "network")) {
    const failure = result.failure;
    await updateState((s) => recordFailure(s, "press", now(), failure)).catch(() => undefined);
  }
  return result;
}

/** Frees the lease only if `holder` holds it. Never throws (the context may be gone). */
export async function releaseLease(holder: string): Promise<void> {
  try { await updateState((s) => (s.lease?.holder === holder ? { ...s, lease: null } : s)); } catch { /* gone */ }
}
