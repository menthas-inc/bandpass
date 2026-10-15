// The buyer lists for Bought by fans you follow (013 AC-8): on the person's press, at most 800
// items without a fresh list, newest purchases first, as one-page collectors tasks in the shared
// queue at the background priority. The queue runs them at its interval, inside the hour's budget
// and with its backoff, only from a visible tab; the recommendations pass yields while they wait.
// Stop and leaving the page take the remaining tasks back out. What landed stays in 003's store.
import { SCHEDULER } from "../scheduler/config";
import { taskKey, type Task } from "../scheduler/queue";

export interface BuyerItem { key: string; type: "a" | "t"; id: number; bandId: number }
/** Background work, not an on-screen card: the queue spaces these at its two-second interval. */
const PRIORITY = 2;

export function pickBuyerItems<T extends BuyerItem>(items: readonly T[], have: (key: string) => boolean, cap = SCHEDULER.fanCollBuyersPerPress): T[] {
  const out: T[] = [];
  for (const i of items) { if (out.length >= cap) break; if (!have(i.key)) out.push(i); }
  return out;
}

export interface BuyersDeps {
  enqueue(tasks: Task[]): Promise<void>;
  remove(keys: string[]): Promise<void>;
  queuedKeys(): Promise<Set<string>>;
  onQueueChanged(cb: () => void): () => void;
  onProgress(done: number, of: number): void;
  /** Once: the queue holds none of the run's tasks any more, or Stop. */
  onEnd(): void;
}
export interface BuyersRun { stop(): Promise<void> }

export async function startBuyers(items: readonly BuyerItem[], d: BuyersDeps): Promise<BuyersRun> {
  const tasks: Task[] = items.map((i) => ({ kind: "collectors", tralbumType: i.type, tralbumId: i.id, bandId: i.bandId, priority: PRIORITY, pages: 1 }));
  const keys = tasks.map(taskKey);
  let ended = false;
  let unwatch: () => void = () => undefined;
  const end = () => { if (ended) return; ended = true; unwatch(); d.onEnd(); };
  const check = async () => {
    if (ended) return;
    const queued = await d.queuedKeys();
    const left = keys.filter((k) => queued.has(k)).length;
    d.onProgress(keys.length - left, keys.length);
    if (left === 0) end();
  };
  // Watched before the tasks go in, and checked once after: a queue that drains in between still ends the run (code review).
  unwatch = d.onQueueChanged(() => { void check(); });
  await d.enqueue(tasks);
  d.onProgress(0, keys.length);
  if (!keys.length) end(); else await check();
  return { stop: async () => { if (ended) return; await d.remove(keys); end(); } };
}
