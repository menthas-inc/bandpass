// Glue for 002 inside the content script: the scheduler executor, the release task,
// and the track-count marks, all behind the two switches.
import { fetchRelease } from "../host/release";
import { startExecutor } from "../scheduler/executor";
import { enqueue, raise, taskKey, type Task } from "../scheduler/queue";
import { updateState } from "../scheduler/store";
import { startTrackCounts } from "../marks/trackCount";
import { getRelease, putRelease } from "./releaseCache";
import type { Settings } from "../storage/settings";
import { browser } from "wxt/browser";

const holderId = () => `h${Math.random().toString(36).slice(2, 10)}`;

/** Runs one release task: fetch, project, cache. Stream urls never leave fetchRelease. */
export async function runReleaseTask(task: Task) {
  const r = await fetchRelease(task.tralbumType, task.tralbumId, task.bandId);
  if (!r.ok) return r;
  await putRelease(r.value);
  return { ok: true as const };
}

export interface FeedDataHandles { stop(): void; setBackground(on: boolean): void }

export function startFeedData(doc: Document, settings: Settings): FeedDataHandles {
  let background = settings.background;
  let stopExecutor: (() => void) | null = null;

  const executorOn = () => {
    if (!stopExecutor) stopExecutor = startExecutor({ holder: holderId(), runner: runReleaseTask, enabled: () => background });
  };
  const executorOff = () => { stopExecutor?.(); stopExecutor = null; };

  const stopMarks = startTrackCounts(doc, {
    enqueue: async (task) => { await updateState((s) => (s.queue.some((t) => taskKey(t) === taskKey(task)) ? raise(s, taskKey(task), task.priority) : enqueue(s, task))); },
    getRelease: (key) => getRelease(key),
    onReleaseChange: (cb) => {
      // A release landing, not a least-recently-used touch (same writtenAt), wakes a rescan.
      type Listener = Parameters<typeof browser.storage.onChanged.addListener>[0];
      const writtenAt = (v: unknown) => (v && typeof v === "object" ? (v as { writtenAt?: number }).writtenAt : undefined);
      const listener: Listener = (changes, area) => {
        if (area !== "local") return;
        const landed = Object.entries(changes).some(([k, c]) => k.startsWith("release:") && writtenAt(c.newValue) !== writtenAt(c.oldValue));
        if (landed) cb();
      };
      browser.storage.onChanged.addListener(listener);
      return () => { try { browser.storage.onChanged.removeListener(listener); } catch { /* gone */ } };
    },
  });

  if (background) executorOn();

  return {
    setBackground: (on) => { background = on; if (on) executorOn(); else executorOff(); },
    stop: () => { executorOff(); stopMarks(); },
  };
}
