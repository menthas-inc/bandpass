// The content script's whole behaviour, kept apart from WXT's wrapper so it can be
// tested against the fixture. Runs on every https bandcamp.com page; mounts only on
// the feed, only when enabled; idles otherwise (BP-1).
import { browser } from "wxt/browser";
import { mountBadge, type BadgeHandle } from "../badge/mount";
import { registerFonts } from "../fonts";
import { countStories, findStoryList, isFeedUrl, observeStories } from "../host/feed";
import { PageState, PageStateRequest } from "../messages";
import { getSettings, onSettingsChanged } from "../storage/settings";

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
function alive(): boolean {
  try { return Boolean(browser.runtime?.id); } catch { return false; }
}

export async function startBandpass(doc: Document, loc: URL | Location, getURL: (p: string) => string): Promise<Controller> {
  const cleanups: Array<() => void> = [];
  let state: () => PageState = () => ({ kind: "bandcamp" });

  const listener = (message: unknown, sender: { id?: string }, sendResponse: (r: unknown) => void) => {
    if (!alive()) return;
    const answer = handlePageState(message, sender, browser.runtime.id, state);
    if (answer !== undefined) sendResponse(answer);
  };
  try {
    browser.runtime.onMessage.addListener(listener);
    cleanups.push(() => { try { browser.runtime.onMessage.removeListener(listener); } catch { /* context gone */ } });
  } catch (e) { debug(`no message channel: ${(e as Error).message}`); }

  const controller: Controller = {
    state: () => state(),
    stop: () => { for (const c of cleanups.splice(0)) c(); },
  };

  try {
    if (!isFeedUrl(loc)) return controller;

    const list = findStoryList(doc);
    if (!list) {
      state = () => ({ kind: "feed-unreadable" });
      debug("feed url without a story list; nothing mounted");
      return controller;
    }

    registerFonts(doc, getURL);

    let handle: BadgeHandle | null = null;
    const mounted = () => handle !== null;
    const count = () => countStories(list);
    state = () => ({ kind: "feed", stories: count(), mounted: mounted() });

    const mount = () => { if (!handle) handle = mountBadge(doc, count); };
    const unmount = () => { handle?.unmount(); handle = null; };
    cleanups.push(unmount);

    const settings = await getSettings();
    if (settings.enabled) mount();

    cleanups.push(observeStories(list, () => handle?.refresh()));
    cleanups.push(onSettingsChanged((s) => {
      if (!alive()) return;
      if (s.enabled) mount(); else unmount();
    }));
  } catch (e) {
    debug(`not started: ${(e as Error).message}`);
    controller.stop();
  }
  return controller;
}
