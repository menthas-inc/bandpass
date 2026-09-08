// The one storage lease that makes "one Bandpass request in flight" true across
// tabs, shared by the executor and 003's walk. Compare-and-set over storage: claim
// only when no live foreign lease exists, then re-read to see who actually won.
import { SCHEDULER } from "./config";
import { nextRunAt, recordRun } from "./queue";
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
 * One request under the lease: claims, runs, counts the run, frees. The default waits
 * for the interval and budget like a background task. `preempt` is for a person's own
 * press: it waits only for a request already in flight (at most `maxWaitMs`), never
 * for the interval, and never loses the race to the executor twice in a row.
 */
export async function withLease<T>(holder: string, fn: () => Promise<T>, opts: { now?: () => number; maxWaitMs?: number; sleep?: (ms: number) => Promise<void>; preempt?: boolean } = {}): Promise<T> {
  const now = opts.now ?? Date.now;
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const deadline = now() + (opts.maxWaitMs ?? (opts.preempt ? 5_000 : 20_000));
  for (;;) {
    if (!opts.preempt) {
      const state = await readState();
      const at = nextRunAt(state, now());
      if (at > now() && now() < deadline) { await sleep(Math.min(at - now(), 1_000)); continue; }
    }
    if (await claimLease(holder, now())) break;
    if (now() >= deadline) break;
    await sleep(opts.preempt ? 200 : SCHEDULER.leaseMs / 3);
  }
  try {
    return await fn();
  } finally {
    await updateState((s) => ({ ...recordRun(s, now()), lease: s.lease?.holder === holder ? null : s.lease })).catch(() => undefined);
  }
}

/** Frees the lease only if `holder` holds it. Never throws (the context may be gone). */
export async function releaseLease(holder: string): Promise<void> {
  try { await updateState((s) => (s.lease?.holder === holder ? { ...s, lease: null } : s)); } catch { /* gone */ }
}
