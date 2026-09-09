// What a card says under "Loading the rest of the tracks…" when the load is not next (007 fix):
// the scheduler's pause, its spent budget, or the place in the queue. Counts and minutes only.
import type { SchedulerStatus } from "../scheduler/queue";

export function queueNote(status: SchedulerStatus, ahead: number | null): string | undefined {
  if (status.kind === "paused") return `Paused · retrying in ${Math.max(1, Math.ceil(status.untilMs / 60_000))} min`;
  if (status.kind === "budget") return "Done for this hour · tracks load later";
  if (status.kind === "waiting" && ahead !== null && ahead > 0) return `Loading · ${ahead} ahead in the queue`;
  return undefined;
}
