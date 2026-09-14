// Runs the queue from the visible tab, one task at a time under a storage lease.
// No worker, no alarm: a page-lifetime loop that stops when the tab hides, when either
// switch turns off, or when the page goes away (BP-8 by construction).
import { browser } from "wxt/browser";
import type { Failure } from "../host/http";
import { SCHEDULER } from "./config";
import { next, nextRunAt, recordFailure, recordRun, recordSuccess, taskKey, type Task } from "./queue";
import { claimLease, releaseLease } from "./lease";
import { onStateChanged, readState, updateState } from "./store";

export type Runner = (task: Task) => Promise<{ ok: true } | { ok: false; failure: Failure }>;

export interface ExecutorOptions {
  /** A random per-content-script id; never a tab id or a URL. */
  holder: string;
  runner: Runner;
  /** Both switches, read live. */
  enabled: () => boolean;
  now?: () => number;
}

function debug(message: string): void {
  if (import.meta.env.DEV) console.debug(`[bandpass] scheduler: ${message}`);
}

export function startExecutor(opts: ExecutorOptions): () => void {
  const now = opts.now ?? Date.now;
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let busy = false;
  let holding = false;

  const schedule = (delay: number) => {
    if (stopped) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => void tick(), Math.max(0, delay));
  };

  const contextAlive = () => { try { return Boolean(browser.runtime?.id); } catch { return false; } };
  const canRun = () => {
    if (stopped) return false;
    if (!contextAlive()) { stop(); return false; }
    return opts.enabled() && document.visibilityState === "visible";
  };

  const tick = async () => {
    if (busy) return;
    // Blocked (a Rebuild, the player fetching, the tab hidden): look again in a while rather than wait for a storage change,
    // which a write of an unchanged record never fires (2026-09-14: the queue slept after a Rebuild until the tab was reloaded).
    if (!canRun()) { if (!stopped && document.visibilityState === "visible") schedule(SCHEDULER.leaseMs / 3); return; }
    busy = true;
    try {
      const state = await readState();
      const t = now();
      if (state.lease && state.lease.until > t && state.lease.holder !== opts.holder) { schedule(SCHEDULER.leaseMs / 3); return; }
      const task = next(state, t);
      if (!task) { if (state.queue.length) schedule(nextRunAt(state, t) - t); return; }
      // Claim the lease only if none is live, then re-read to see who actually won.
      if (!(await claimLease(opts.holder, t))) { schedule(SCHEDULER.leaseMs / 3); return; }
      holding = true;
      const key = taskKey(task);
      let result: Awaited<ReturnType<Runner>>;
      try {
        result = await opts.runner(task);
      } catch {
        result = { ok: false, failure: { kind: "network" } };
      } finally {
        // Whatever happened, the request was made: count it and give the lease back.
        await updateState((s) => ({ ...recordRun(s, now()), lease: s.lease?.holder === opts.holder ? null : s.lease })).catch(() => undefined);
      }
      const failure = result.ok ? undefined : `${result.failure.kind}${"status" in result.failure && result.failure.status ? ` ${result.failure.status}` : ""}`;
      debug(failure ? `${key.split(":")[0]} failed: ${failure}` : `${key.split(":")[0]} ok`); // the kind, never the item's key (AC-18)
      const outcome = result;
      await updateState((s) => ({ ...(outcome.ok ? recordSuccess(s, key) : recordFailure(s, key, now(), outcome.failure)), last: { key, ok: outcome.ok, ...(failure ? { failure } : {}), at: now() } }));
      holding = false;
      const fresh = await readState();
      schedule(nextRunAt(fresh, now()) - now());
    } catch (e) {
      debug(`tick failed: ${(e as Error).name}`);
      schedule(SCHEDULER.minIntervalMs);
    } finally {
      busy = false;
    }
  };

  const onVisibility = () => { if (document.visibilityState === "visible") schedule(0); };
  // An empty queue idles; a change to the record (a new task, a freed lease) wakes it.
  const offState = onStateChanged(() => { if (!busy) schedule(0); });
  const stop = () => {
    stopped = true;
    if (timer) clearTimeout(timer);
    offState();
    document.removeEventListener("visibilitychange", onVisibility);
    window.removeEventListener("pagehide", stop);
    if (holding) { holding = false; void releaseLease(opts.holder); }
  };
  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("pagehide", stop);
  schedule(0);
  return stop;
}
