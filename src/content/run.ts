// The content script's whole behaviour, kept apart from WXT's wrapper so it can be
// tested against the fixture. Runs on every https bandcamp.com page; mounts only on
// the feed, only when enabled; idles otherwise (BP-1).
import { browser } from "wxt/browser";
import { countStories, findStoryList, isFeedUrl } from "../host/feed";
import { PageState, PageStateRequest } from "../messages";
import { getSettings, onSettingsChanged } from "../storage/settings";
import { readPageData } from "../host/pagedata";
import { startFeedData, type FeedDataHandles } from "../feed/wiring";
import { isFanPageUrl, readFanPageData } from "../host/fanpage";
import { startFanPage, type FanPageHandles } from "../wishlist/wiring";
import { isDiscoverUrl, readDiscoverContext } from "../host/discover";
import { startDiscover, type DiscoverHandles } from "../discover/wiring";
import { watchHostAudio } from "../player/hostWatch";
import { readLoggedInFanId } from "../host/pagedata";
import { startCollecting, type CollectHandle, type CollectOptions } from "../recommend/collect";

export interface Controller {
  state(): PageState;
  stop(): void;
}

/**
 * A fresh content script (the extension reloaded or updated under an open tab) announces
 * itself on the document before it mounts anything; the script it replaces hears it and
 * tears down. The DOM is shared between the two isolated worlds; nothing else is.
 */
export const HANDOVER_EVENT = "bandpass:handover";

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

export interface StartHooks {
  /** 009: the collection pass driver; tests hand in a fake. */
  startCollecting?: (o: CollectOptions) => CollectHandle;
}

export async function startBandpass(doc: Document, loc: URL | Location, getURL: (p: string) => string, hooks: StartHooks = {}): Promise<Controller> {
  // Whoever ran here before us goes first; then we listen for whoever comes after.
  try { doc.dispatchEvent(new CustomEvent(HANDOVER_EVENT)); } catch { /* fine */ }
  // One attribute naming the build, so a person or a driver can tell which build a page runs.
  try { doc.documentElement.setAttribute("data-bandpass-build", typeof __BANDPASS_BUILD__ === "string" ? __BANDPASS_BUILD__ : "?"); } catch { /* fine */ }
  const cleanups: Array<() => void> = [];
  const cleanup = () => {
    for (const c of cleanups.splice(0)) { try { c(); } catch (e) { debug(`cleanup failed: ${(e as Error).name}`); } }
  };
  const onHandover = () => { debug("replaced by a newer script; tearing down"); cleanup(); };
  doc.addEventListener(HANDOVER_EVENT, onHandover);
  cleanups.push(() => doc.removeEventListener(HANDOVER_EVENT, onHandover));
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

  // 009: any apex bandcamp.com tab with a logged-in fan may run the collection pass; the driver watches the switches itself.
  try {
    const host = (loc as URL).host ?? (loc as Location).host;
    const fanId = host === "bandcamp.com" ? readLoggedInFanId(doc) : null;
    // Only on the pages Bandpass draws on, where the rail or the grid can show the pass's state (host-page review 2026-09-10 night); never on /cart or /search.
    const ours = isFeedUrl(loc) || isFanPageUrl(loc) || isDiscoverUrl(loc);
    if (fanId !== null && ours) {
      const holder = `pass-${Math.random().toString(36).slice(2, 10)}`;
      const collecting = (hooks.startCollecting ?? startCollecting)({ fanId, holder });
      cleanups.push(() => collecting.stop());
    }
  } catch (e) { debug(`collect not started: ${(e as Error).name}`); }

  try {
    // The discover page (007): the layout, the cards and the player, joined to the page's own results call.
    const discoverCtx = isDiscoverUrl(loc) ? readDiscoverContext(doc) : null;
    if (discoverCtx) {
      let disc: DiscoverHandles | null = null;
      const mountDisc = (s: { background: boolean }) => { if (!disc) disc = startDiscover(doc, { enabled: true, background: s.background }, discoverCtx, getURL, { alive, onDead: () => { debug("extension context gone; tearing down"); cleanup(); } }); else disc.setBackground(s.background); };
      const unmountDisc = () => { disc?.stop(); disc = null; };
      cleanups.push(unmountDisc);
      let wantedDisc: { enabled: boolean; background: boolean } | null = null;
      const applyDisc = (s: { enabled: boolean; background: boolean }) => { if (s.enabled) mountDisc(s); else unmountDisc(); };
      cleanups.push(onSettingsChanged((s) => { if (!alive()) { cleanup(); return; } wantedDisc = s; applyDisc(s); }));
      const s0 = await getSettings();
      applyDisc(wantedDisc ?? s0);
      return controller;
    }
    // The person's own fan page (005): the wishlist and collection grids get the toolbar, the cards and the player.
    const fanData = isFanPageUrl(loc) ? readFanPageData(doc) : null;
    if (fanData) {
      let fan: FanPageHandles | null = null;
      const mountFan = (s: { background: boolean }) => { if (!fan) fan = startFanPage(doc, { enabled: true, background: s.background }, fanData, getURL, { alive, onDead: () => { debug("extension context gone; tearing down"); cleanup(); } }); else fan.setBackground(s.background); };
      const unmountFan = () => { fan?.stop(); fan = null; };
      cleanups.push(unmountFan);
      let wantedFan: { enabled: boolean; background: boolean } | null = null;
      const applyFan = (s: { enabled: boolean; background: boolean }) => { if (s.enabled) mountFan(s); else unmountFan(); };
      cleanups.push(onSettingsChanged((s) => { if (!alive()) { cleanup(); return; } wantedFan = s; applyFan(s); }));
      const s0 = await getSettings();
      applyFan(wantedFan ?? s0);
      return controller;
    }
    if (!isFeedUrl(loc)) {
      // Any other bandcamp.com page: only the watcher that pauses Bandpass when Bandcamp's player starts (004 AC-3).
      let stopWatch: (() => void) | null = null;
      const applyWatch = (s: { enabled: boolean }) => {
        if (s.enabled && !stopWatch) stopWatch = watchHostAudio(doc, (name) => browser.runtime.connect({ name }) as never);
        else if (!s.enabled && stopWatch) { stopWatch(); stopWatch = null; }
      };
      cleanups.push(() => { stopWatch?.(); stopWatch = null; });
      cleanups.push(onSettingsChanged((s) => { if (!alive()) { cleanup(); return; } applyWatch(s); }));
      applyWatch(await getSettings());
      return controller;
    }

    const list = findStoryList(doc);
    if (!list) {
      state = () => ({ kind: "feed-unreadable" });
      debug("feed url without a story list; nothing mounted");
      return controller;
    }

    let feedData: FeedDataHandles | null = null;
    const count = () => countStories(list);
    state = () => ({ kind: "feed", stories: count(), mounted: feedData !== null });
    // Page data gates everything: the rail needs the fan id, the marks need the track list.
    const pageData = readPageData(doc);

    const mount = (settings: { background: boolean }) => {
      if (pageData && !feedData) feedData = startFeedData(doc, { enabled: true, background: settings.background }, pageData, getURL, { alive, onDead: () => { debug("extension context gone; tearing down"); cleanup(); } });
      else feedData?.setBackground(settings.background);
    };
    const unmount = () => { feedData?.stop(); feedData = null; };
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
  } catch (e) {
    debug(`not started: ${(e as Error).name}`);
    // Keep answering the popup; only the badge goes.
    for (const c of cleanups.splice(1)) { try { c(); } catch { /* best effort */ } }
  }
  return controller;
}
