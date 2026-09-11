// The popup's one line about the scheduler. Counts and durations only (BP-6).
import type { SchedulerStatus } from "../scheduler/queue";
import { describeProgress } from "../recommend/stores";

export function describeBackground(status: SchedulerStatus, ctx: { background: boolean; hasTab: boolean }): string {
  if (!ctx.background) return "Background · off";
  switch (status.kind) {
    case "idle":
      return "Background · idle";
    case "waiting":
      return ctx.hasTab ? `Background · ${status.count} waiting` : "Background · waiting for a Bandcamp tab";
    case "paused": {
      const minutes = Math.round(status.untilMs / 60_000);
      return minutes <= 1 ? "Background · paused, retrying in about a minute" : `Background · paused, retrying in ${minutes} minutes`;
    }
    case "budget":
      return "Background · done for this hour";
  }
}

/** Bytes to the nearest unit: whole KB under a megabyte, one decimal above. */
export function formatBytes(n: number): string {
  if (!Number.isFinite(n) || n < 0) n = 0;
  if (n < 1024 * 1024) return `${Math.max(0, Math.round(n / 1024))} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  return `${(n / (1024 * 1024 * 1024)).toFixed(1)} GB`;
}

/** The popup's third line (2026-09-10): what the extension stores on this device and how long the shared queue is. */
export function describeStorage(bytes: number | null, queued: number, pass?: { phase: string; calls: number; fans: number; buyers?: { done: number; of: number } }, waiting?: string | null): string {
  const size = bytes === null ? "unknown" : formatBytes(bytes);
  const q = queued === 0 ? "queue empty" : `${queued} ${queued === 1 ? "task" : "tasks"} in the queue`;
  // 009: the recommendations pass is not a queue task; while it runs its own line joins this one, and while it rests its reason does.
  const p = pass ? ` · ${describeProgress(pass)}` : waiting ? ` · ${waiting}` : "";
  return `Storage · ${size} · ${q}${p}`;
}
