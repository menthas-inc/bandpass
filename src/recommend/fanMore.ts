import type { FanPage, FanPageItem } from "../host/fan";
import type { Result } from "../host/http";
import { recordFailure, recordRun, type SchedulerState } from "../scheduler/queue";

export interface FanMore { items: FanPageItem[]; token: string | null; more: boolean }
export interface FanMoreDeps { readState(): Promise<SchedulerState>; updateState(fn: (s: SchedulerState) => SchedulerState): Promise<unknown>; fetch(fanId: number, cursor: string | null): Promise<Result<FanPage>>; now?: () => number }

/** "Load 20 more" on a fan card (host-page review 2026-09-15): a person-pressed call outside the queue that still honours the
    scheduler. Nothing while it is backed off; the run recorded; a failure recorded as any task's, so a rate limit pauses everything. */
export async function loadMoreFanItems(fanId: number, cursor: string | null, d: FanMoreDeps): Promise<FanMore | null> {
  const now = (d.now ?? Date.now)();
  const s = await d.readState().catch(() => null);
  if (s?.backoff && s.backoff.until > now) return null;
  const r = await d.fetch(fanId, cursor);
  await d.updateState((st) => (r.ok ? recordRun(st, now) : recordFailure(recordRun(st, now), `fanPage:${fanId}`, now, r.failure))).catch(() => undefined);
  return r.ok ? { items: r.value.items, token: r.value.token, more: r.value.more } : null;
}
