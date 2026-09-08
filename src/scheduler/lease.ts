// The one storage lease that makes "one Bandpass request in flight" true across
// tabs, shared by the executor and 003's walk. Compare-and-set over storage: claim
// only when no live foreign lease exists, then re-read to see who actually won.
import { SCHEDULER } from "./config";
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

/** Frees the lease only if `holder` holds it. Never throws (the context may be gone). */
export async function releaseLease(holder: string): Promise<void> {
  try { await updateState((s) => (s.lease?.holder === holder ? { ...s, lease: null } : s)); } catch { /* gone */ }
}
