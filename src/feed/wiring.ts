// Glue inside the content script: the scheduler executor, the art marks, the
// rail with its receipt, and the seen observer, all behind the two switches.
import { browser } from "wxt/browser";
import type { PageData } from "../host/pagedata";
import { findStoryList } from "../host/feed";
import { observePlayback } from "../host/player";
import { startExecutor } from "../scheduler/executor";
import { enqueue, raise, taskKey } from "../scheduler/queue";
import { updateState } from "../scheduler/store";
import { startArtMarks } from "../marks/artMarks";
import { mountRail, type RailHandle } from "../rail/mount";
import { RailView } from "../rail/RailView";
import { showCurtain } from "../rail/curtain";
import { RailController } from "../rail/controller";
import { collection } from "./collectionCache";
import { getCollectorsMany, onCollectorsChanged } from "./collectorsStore";
import { createFeedInfo } from "./info";
import { getRelease } from "./releaseCache";
import { markSeen } from "./seenStore";
import { runTask } from "./tasks";
import type { Settings } from "../storage/settings";

const holderId = () => `h${Math.random().toString(36).slice(2, 10)}`;

export interface FeedDataHandles { stop(): void; setBackground(on: boolean): void; railMounted(): boolean }

export function startFeedData(doc: Document, settings: Settings, pageData: PageData, getURL: (p: string) => string = (p) => p): FeedDataHandles {
  let background = settings.background;
  let stopExecutor: (() => void) | null = null;
  const holder = holderId();
  const fanId = pageData.fanId;
  const info = createFeedInfo(pageData);
  const cleanups: Array<() => void> = [];

  // The queue pauses for the whole of a Rebuild: the walk holds the lease, but Bandcamp's own
  // loader in the load phase does not, and two Bandpass streams at once is what we avoid.
  let rebuilding = false;
  const executorOn = () => {
    if (!stopExecutor) stopExecutor = startExecutor({ holder, runner: runTask, enabled: () => background && !rebuilding });
  };
  const executorOff = () => { stopExecutor?.(); stopExecutor = null; };

  const onDataChange = (cb: () => void) => {
    type Listener = Parameters<typeof browser.storage.onChanged.addListener>[0];
    const writtenAt = (v: unknown) => (v && typeof v === "object" ? (v as { writtenAt?: number }).writtenAt : undefined);
    const listener: Listener = (changes, area) => {
      if (area !== "local") return;
      if (Object.entries(changes).some(([k, c]) => k.startsWith("release:") && writtenAt(c.newValue) !== writtenAt(c.oldValue))) cb();
    };
    browser.storage.onChanged.addListener(listener);
    const offCollectors = onCollectorsChanged(cb);
    return () => { try { browser.storage.onChanged.removeListener(listener); } catch { /* gone */ } offCollectors(); };
  };

  // Followed fans come from the collection summary, one request per six hours per fan; until it
  // has answered the badge shows supporters only rather than a false zero.
  let followed: Set<number> | null = null;
  let followedPending: Promise<Set<number> | null> | null = null;
  const followedFans = () => {
    if (followed) return Promise.resolve(followed);
    if (!followedPending) followedPending = collection(fanId).then((c) => { if (c) followed = new Set(c.following); return followed; }).catch(() => null).finally(() => { followedPending = null; });
    return followedPending;
  };
  cleanups.push(startArtMarks(doc, {
    enqueue: async (task) => { await updateState((s) => (s.queue.some((t) => taskKey(t) === taskKey(task)) ? raise(s, taskKey(task), task.priority) : enqueue(s, task))); },
    getRelease: (key) => getRelease(key),
    getCollectors: (keys) => getCollectorsMany(keys),
    followedFans,
    info,
    onDataChange,
  }));

  // The rail (receipt inside it) and the seen observer.
  const list = findStoryList(doc);
  let rail: RailHandle | null = null;
  if (list) {
    const controller = new RailController({
      doc, list, fanId, holder, newestStoryDate: pageData.newestStoryDate, info,
      render: () => rail?.refresh(),
      onBusy: (busy) => { rebuilding = busy; if (!busy) void updateState((s) => s).catch(() => undefined); /* wakes the executor */ },
      // After a Rebuild the page has scrolled to the bottom loading cards; go all the way back up.
      scrollToReceipt: () => { try { window.scrollTo(0, 0); } catch { /* fine */ } },
      curtain: (text, onCancel) => showCurtain(doc, text, onCancel),
      collection,
    });
    rail = mountRail(doc, RailView, () => ({ rail: controller.railProps(), receipt: controller.receiptProps() }), getURL);
    void controller.start().catch((e) => { if (import.meta.env.DEV) console.debug(`[bandpass] rail start failed: ${(e as Error).name}: ${(e as Error).message}`); });
    cleanups.push(() => { controller.stop(); rail?.unmount(); });
    cleanups.push(observePlayback(doc, (key) => { void markSeen(fanId, key, Math.floor(Date.now() / 1000)).catch(() => undefined); }));
  }

  if (background) executorOn();

  return {
    setBackground: (on) => { background = on; if (on) executorOn(); else executorOff(); },
    stop: () => { executorOff(); for (const c of cleanups.splice(0)) { try { c(); } catch { /* best effort */ } } },
    railMounted: () => rail?.mounted() ?? false,
  };
}
