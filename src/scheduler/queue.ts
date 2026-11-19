// Pure functions over the scheduler's storage record. No I/O here: the executor
// reads the record, calls these, writes it back. Testable to the millisecond.
import type { Failure } from "../host/http";
import { SCHEDULER } from "./config";

interface TaskBase {
  tralbumType: "a" | "t";
  tralbumId: number;
  /** Lower is more urgent: 1 is an ask of the person's, 0 the first cards of a list they just opened, 2 and up background work. */
  priority: number;
  attempts?: number;
}
/** A release projection (002) or an item's buyer list (003). Ids only: the queue record is readable by anything with profile access. */
export type Task =
  | (TaskBase & { kind: "release"; bandId: number })
  | (TaskBase & { kind: "collectors"; /** The item's band, kept with its buyer list so a recommendation can be asked for by release (009). */ bandId?: number; /** 013: one page of buyers (the first 500), for a fan collection's run; absent, the configured cap. */ pages?: 1 });

export interface SchedulerState {
  queue: Task[];
  lease: { holder: string; until: number } | null;
  /** Unix ms of the runs in the trailing hour. */
  runs: number[];
  backoff: { until: number; attempt: number } | null;
  /** 010: unix ms of the band discography calls in the trailing day, across passes and tabs; absent on a state written before. */
  bandCalls?: number[];
  /** The last task the executor ran and how it went (2026-09-10 night): what the rail shows when a card's details never come. */
  last?: { key: string; ok: boolean; failure?: string; at: number };
}

export type SchedulerStatus =
  | { kind: "idle" }
  | { kind: "waiting"; count: number }
  | { kind: "paused"; untilMs: number }
  | { kind: "budget"; untilMs: number };

const HOUR = 3_600_000;

export const taskKey = (t: Pick<Task, "kind" | "tralbumType" | "tralbumId">): string => `${t.kind}:${t.tralbumType}${t.tralbumId}`;

export function emptyState(): SchedulerState {
  return { queue: [], lease: null, runs: [], backoff: null };
}

export function enqueue(state: SchedulerState, task: Task): SchedulerState {
  const key = taskKey(task);
  const queue = state.queue.slice();
  const i = queue.findIndex((t) => taskKey(t) === key);
  if (i >= 0) {
    if (task.priority < queue[i]!.priority) queue[i] = { ...queue[i]!, priority: task.priority };
    return { ...state, queue };
  }
  queue.push({ ...task, attempts: 0 });
  if (queue.length > SCHEDULER.maxQueue) {
    // Drop the single lowest-priority task (the newest among ties), which may be the one just added.
    let drop = 0;
    for (let j = 1; j < queue.length; j++) if (queue[j]!.priority >= queue[drop]!.priority) drop = j;
    queue.splice(drop, 1);
  }
  return { ...state, queue };
}

export function raise(state: SchedulerState, key: string, priority: number): SchedulerState {
  return { ...state, queue: state.queue.map((t) => (taskKey(t) === key && priority < t.priority ? { ...t, priority } : t)) };
}

export function remove(state: SchedulerState, key: string): SchedulerState {
  return { ...state, queue: state.queue.filter((t) => taskKey(t) !== key) };
}

function recentRuns(state: SchedulerState, now: number): number[] {
  return state.runs.filter((r) => now - r < HOUR);
}

/** When the next request may start, given interval, budget and backoff. */
export function nextRunAt(state: SchedulerState, now: number): number {
  const runs = recentRuns(state, now);
  const last = runs.length ? Math.max(...runs) : -Infinity;
  // The person's own asks (priority 1 or better) are spaced closer than background work.
  const best = state.queue.reduce<number>((b, t) => Math.min(b, t.priority), Infinity);
  const interval = best <= 1 ? SCHEDULER.userIntervalMs : SCHEDULER.minIntervalMs;
  let at = Math.max(now, last + interval);
  if (runs.length >= SCHEDULER.hourlyBudget) at = Math.max(at, Math.min(...runs) + HOUR);
  if (state.backoff && state.backoff.until > at) at = state.backoff.until;
  return at;
}

/** The task to run now, or null when nothing may run yet. */
export function next(state: SchedulerState, now: number): Task | null {
  if (!state.queue.length || nextRunAt(state, now) > now) return null;
  return state.queue.reduce((best, t) => (t.priority < best.priority ? t : best));
}

/** The rail's clear button (2026-09-09): every waiting task goes; the hour's runs and a backoff stay true. A task in flight finishes on its own. */
export function clearQueue(state: SchedulerState): SchedulerState {
  return { ...state, queue: [] };
}

/** The run is counted whatever happened; the backoff record stays until a success clears it, so a failure right after can escalate it (review 2026-09-10 night). */
export function recordRun(state: SchedulerState, now: number): SchedulerState {
  return { ...state, runs: [...recentRuns(state, now), now] };
}

const DAY = 24 * HOUR;
const recentBandCalls = (state: SchedulerState, now: number): number[] => (state.bandCalls ?? []).filter((r) => now - r < DAY);
/** 010: a band discography call, counted in its own rolling day (the hour's runs count it too, through `recordRun`). */
export function recordBandCall(state: SchedulerState, now: number): SchedulerState {
  return { ...state, bandCalls: [...recentBandCalls(state, now), now] };
}
export function bandCallsToday(state: SchedulerState, now: number): number {
  return recentBandCalls(state, now).length;
}

export function recordSuccess(state: SchedulerState, key: string): SchedulerState {
  return { ...remove(state, key), backoff: null };
}

/** What pauses the queue: Bandcamp pushing back or the network gone. A shape answer or a 4xx is that one item's own problem: its attempts count, nothing else waits (2026-09-10 night; decisions.md names 429 and network). */
const pauses = (f: Failure): boolean => f.kind === "rate-limited" || f.kind === "network" || (f.kind === "http" && (f.status >= 500 || f.status === 401 || f.status === 403));

export function recordFailure(state: SchedulerState, key: string, now: number, failure: Failure): SchedulerState {
  const queueAfter = (q: Task[]) => q.map((t) => (taskKey(t) === key ? { ...t, attempts: (t.attempts ?? 0) + 1 } : t)).filter((t) => (t.attempts ?? 0) < SCHEDULER.maxAttempts);
  if (!pauses(failure)) return { ...state, queue: queueAfter(state.queue) };
  const attempt = (state.backoff?.attempt ?? 0) + 1;
  const exponential = Math.min(SCHEDULER.backoffBaseMs * 2 ** (attempt - 1), SCHEDULER.backoffMaxMs);
  const retryAfter = failure.kind === "rate-limited" ? failure.retryAfterMs ?? 0 : 0;
  const base = Math.max(exponential, retryAfter);
  const jitter = base * (0.1 + Math.random() * 0.4);
  const until = now + base + jitter;
  return { ...state, queue: queueAfter(state.queue), backoff: { until, attempt } };
}

export function status(state: SchedulerState, now: number): SchedulerStatus {
  if (!state.queue.length) return { kind: "idle" };
  if (state.backoff && state.backoff.until > now) return { kind: "paused", untilMs: state.backoff.until - now };
  const runs = recentRuns(state, now);
  if (runs.length >= SCHEDULER.hourlyBudget) return { kind: "budget", untilMs: Math.min(...runs) + HOUR - now };
  return { kind: "waiting", count: state.queue.length };
}
