// The scheduler's one storage record, validated on read.
import * as z from "zod/mini";
import { browser } from "wxt/browser";
import { emptyState, type SchedulerState } from "./queue";

const KEY = "scheduler";

const base = {
  tralbumType: z.union([z.literal("a"), z.literal("t")]),
  tralbumId: z.number().check(z.int(), z.minimum(0)),
  priority: z.number().check(z.int(), z.minimum(0), z.maximum(9)),
  attempts: z.optional(z.number().check(z.int(), z.minimum(0))),
};
const TaskSchema = z.union([
  z.object({ kind: z.literal("release"), bandId: z.number().check(z.int(), z.minimum(0)), ...base }),
  // The band (009) and the one-page cap (013) survive the read; zod drops what it does not name.
  z.object({ kind: z.literal("collectors"), bandId: z.optional(z.number().check(z.int(), z.minimum(0))), pages: z.optional(z.literal(1)), ...base }),
]);
const StateSchema = z.object({
  queue: z.array(TaskSchema),
  lease: z.nullable(z.object({ holder: z.string(), until: z.number() })),
  runs: z.array(z.number()),
  bandCalls: z.optional(z.array(z.number())),
  backoff: z.nullable(z.object({ until: z.number(), attempt: z.number() })),
  last: z.optional(z.object({ key: z.string(), ok: z.boolean(), failure: z.optional(z.string()), at: z.number() })),
});

export async function readState(): Promise<SchedulerState> {
  try {
    const raw = await browser.storage.local.get(KEY);
    const p = StateSchema.safeParse(raw[KEY]);
    return p.success ? p.data : emptyState();
  } catch {
    return emptyState();
  }
}

export async function writeState(state: SchedulerState): Promise<void> {
  await browser.storage.local.set({ [KEY]: state });
}

/**
 * Read, transform, write, one at a time within this context: a burst of updates (the recommendations tab asking
 * forty tasks at once, 2026-09-10 night) each read the same record and the last write won, so one task survived.
 * Not atomic across tabs; the lease protocol tolerates one lost race per collision.
 */
let chain: Promise<unknown> = Promise.resolve();
export function updateState(fn: (s: SchedulerState) => SchedulerState): Promise<SchedulerState> {
  const run = chain.then(async () => { const next = fn(await readState()); await writeState(next); return next; });
  chain = run.catch(() => undefined);
  return run;
}

export function onStateChanged(cb: (s: SchedulerState) => void): () => void {
  const listener = (changes: Record<string, { newValue?: unknown }>, area: string) => {
    if (area !== "local" || !(KEY in changes)) return;
    const p = StateSchema.safeParse(changes[KEY]?.newValue);
    cb(p.success ? p.data : emptyState());
  };
  browser.storage.onChanged.addListener(listener);
  return () => { try { browser.storage.onChanged.removeListener(listener); } catch { /* context gone */ } };
}
