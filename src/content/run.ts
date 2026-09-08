// The content script's whole behaviour, kept apart from WXT's wrapper so it can be
// tested against the fixture. Runs on every https bandcamp.com page; mounts only on
// the feed, only when enabled; idles otherwise (BP-1).
import { browser } from "wxt/browser";
import { mountBadge, type BadgeHandle } from "../badge/mount";
import { countStories, findStoryList, isFeedUrl, observeStories } from "../host/feed";
import { PageState, PageStateRequest } from "../messages";
import { getSettings, onSettingsChanged } from "../storage/settings";
import { readPageData } from "../host/pagedata";
import { startFeedData, type FeedDataHandles } from "../feed/wiring";

export interface Controller {
  state(): PageState;
  stop(): void;
}

function debug(message: string): void {
  if (import.meta.env.DEV) console.debug(`[bandpass] ${message}`);
}

/** Pure handler for the popup's request: our extension only, the one message only. */
export function handlePageState(
  message: unknown,
  sender: { id?: string },
  ownId: string | undefined,
  state: () => PageState,
): PageState | undefined {
  if (!ownId || sender.id !== ownId) return undefined;
  if (!PageStateRequest.safeParse(message).success) return undefined;
  return state();
}

/** True while this content script's extension context is still alive. */
export function alive(): boolean {
  try { return Boolean(browser.runtime?.id); } catch { return false; }
}

export async function startBandpass(doc: Document, loc: URL | Location, getURL: (p: string) => string): Promise<Controller> {
  const cleanups: Array<() => void> = [];
  const cleanup = () => {
    for (const c of cleanups.splice(0)) { try { c(); } catch (e) { debug(`cleanup failed: ${(e as Error).name}`); } }
  };
  let state: () => PageState = () => ({ kind: "bandcamp" });

  // A dead extension context unhooks itself the first time it is poked.
  const listener = (message: unknown, sender: { id?: string }, sendResponse: (r: unknown) => void) => {
    if (!alive()) { cleanup(); return; }
    const answer = handlePageState(message, sender, browser.runtime.id, state);
    if (answer !== undefined) sendResponse(answer);
  };
  try {
    browser.runtime.onMessage.addListener(listener);
    cleanups.push(() => browser.runtime.onMessage.removeListener(listener));
  } catch (e) { debug(`no message channel: ${(e as Error).name}`); }

  const controller: Controller = { state: () => state(), stop: cleanup };

  try {
    if (!isFeedUrl(loc)) return controller;

    const list = findStoryList(doc);
    if (!list) {
      state = () => ({ kind: "feed-unreadable" });
      debug("feed url without a story list; nothing mounted");
      return controller;
    }

    let handle: BadgeHandle | null = null;
    let feedData: FeedDataHandles | null = null;
    const count = () => countStories(list);
    state = () => ({ kind: "feed", stories: count(), mounted: handle !== null });
    // 002: page data gates the marks and the scheduler; the badge needs neither.
    const pageData = readPageData(doc);

    const mount = (settings: { background: boolean }) => {
      if (!handle) handle = mountBadge(doc, count, getURL);
      if (pageData && !feedData) feedData = startFeedData(doc, { enabled: true, background: settings.background });
      else feedData?.setBackground(settings.background);
    };
    const unmount = () => { handle?.unmount(); handle = null; feedData?.stop(); feedData = null; };
    cleanups.push(unmount);

    // Subscribe before the first read so a toggle during the read is not lost.
    let wanted: { enabled: boolean; background: boolean } | null = null;
    const apply = (s: { enabled: boolean; background: boolean }) => { if (s.enabled) mount(s); else unmount(); };
    cleanups.push(onSettingsChanged((s) => {
      if (!alive()) { cleanup(); return; }
      wanted = s;
      apply(s);
    }));
    const settings = await getSettings();
    apply(wanted ?? settings);

    cleanups.push(observeStories(list, () => handle?.refresh()));
  } catch (e) {
    debug(`not started: ${(e as Error).name}`);
    // Keep answering the popup; only the badge goes.
    for (const c of cleanups.splice(1)) { try { c(); } catch { /* best effort */ } }
  }
  return controller;
}
