// The background queue as the rail shows it: one job with a size and a progress.
// The queue only knows what is left; the job remembers how big it was when it started
// (and grows when more cards land mid-job), and resets once the queue empties.
import { status, type SchedulerState } from "./queue";

export interface Job { total: number; remaining: number }

export function trackJob(prev: Job | null, state: SchedulerState): Job {
  const remaining = state.queue.length;
  if (remaining === 0) return { total: 0, remaining: 0 };
  if (!prev || prev.remaining === 0) return { total: remaining, remaining };
  return { total: Math.max(prev.total, remaining), remaining };
}

export interface JobRow { label: string; done: number; of: number }

/** Null when there is nothing to show (idle, or background off). `visible` false names the tab as what holds the queue: nothing fetches from a hidden tab. */
export function jobRow(state: SchedulerState, job: Job, ctx: { background: boolean; now: number; visible?: boolean }): JobRow | null {
  if (!ctx.background) return null;
  const st = status(state, ctx.now);
  if (st.kind === "idle") return null;
  const of = Math.max(job.total, job.remaining);
  const done = Math.max(0, of - job.remaining);
  switch (st.kind) {
    case "waiting": {
      if (ctx.visible === false) return { label: "Waiting for this tab", done, of };
      const kinds = new Set(state.queue.map((t) => t.kind));
      const label = kinds.size > 1 ? "Fetching buyer lists and details" : kinds.has("release") ? "Fetching release details" : "Fetching buyer lists";
      return { label, done, of };
    }
    case "paused": {
      const minutes = Math.round(st.untilMs / 60_000);
      return { label: minutes <= 1 ? "Paused · retrying in a minute" : `Paused · retrying in ${minutes} min`, done, of };
    }
    case "budget":
      return { label: `Done for this hour · ${job.remaining} waiting`, done, of };
  }
}
