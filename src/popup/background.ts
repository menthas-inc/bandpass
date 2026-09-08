// The popup's one line about the scheduler. Counts and durations only (BP-6).
import type { SchedulerStatus } from "../scheduler/queue";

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
