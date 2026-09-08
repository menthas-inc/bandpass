// The background scheduler's defaults: the "moderate" preset chosen 2026-09-08
// (docs/tech/decisions.md). Every task inherits these; a spec may override per task.
export const SCHEDULER = {
  /** At least this long between two background requests. */
  minIntervalMs: 5_000,
  /** At most this many background requests per rolling hour. */
  hourlyBudget: 120,
  /** A tab holds the executor lease this long; an older lease may be taken over. */
  leaseMs: 15_000,
  /** Queue cap; the lowest priority is dropped first. */
  maxQueue: 200,
  /** Attempts per task before it is dropped. */
  maxAttempts: 3,
  /** Backoff after a failure: base, doubling per consecutive failure, capped; Retry-After wins when longer. */
  backoffBaseMs: 30_000,
  backoffMaxMs: 15 * 60_000,
  /** Release projection cache. */
  releaseTtlMs: 30 * 24 * 3_600_000,
  releaseCap: 500,
  /** Collection summary cache, per fan id. */
  collectionTtlMs: 6 * 3_600_000,
} as const;
