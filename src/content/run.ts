// The content script's whole behaviour, kept apart from WXT's wrapper so it can be
// tested against the fixture. One entrypoint per page hands in its page module (the per-page
// split, 2026-09-10 night); this dispatcher owns the handover, the popup's channel, the pass
// driver and the watcher that idles on any other page (BP-1).
import { startResearchFetcher } from "../research/fetcher";
import { PORT_RESEARCH } from "../worker/research";
import { browser } from "wxt/browser";
import { PageState, PageStateRequest } from "../messages";
import { getSettings, onSettingsChanged } from "../storage/settings";
import { watchHostAudio } from "../player/hostWatch";
import { readLoggedInFanId, readPageData } from "../host/pagedata";
import { isBandHost, readTralbumPage } from "../host/bandpage";
import { markOwnedRows } from "../band/ownedRows";
import { collection } from "../feed/collectionCache";
import { startCollecting, type CollectHandle, type CollectOptions } from "../recommend/collect";
import type { PageModule } from "./pages";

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
  /** The page modules this script can draw with, in dispatch order; a shipped entrypoint hands in one, the tests all. */
  pages?: PageModule[];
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

  const pages = hooks.pages ?? [];
  // 009: the collection pass runs only where Bandpass draws (the rail or the grid shows its state); the driver watches the switches itself.
  try {
    const host = (loc as URL).host ?? (loc as Location).host;
    const fanId = host === "bandcamp.com" ? readLoggedInFanId(doc) : null;
    if (fanId !== null && pages.some((p) => p.matches(loc))) {
      const holder = `pass-${Math.random().toString(36).slice(2, 10)}`;
      // 010: the followed bands the page knows (the feed's partial map), so the person's own unfollowed bands are asked first.
      const followedBands = () => { try { const pd = readPageData(doc); return pd ? Object.keys(pd.followingBands).filter((k) => pd.followingBands[k]).map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, 5_000) : []; } catch { return []; } };
      const collecting = (hooks.startCollecting ?? startCollecting)({ fanId, holder, followedBands });
      cleanups.push(() => collecting.stop());
    }
  } catch (e) { debug(`collect not started: ${(e as Error).name}`); }
  // 012: the research fetcher, development build only, while this profile's switch is on (ml/README.md).
  if (import.meta.env.DEV) { try { cleanups.push(startResearchFetcher(loc, () => { try { return browser.runtime.connect({ name: PORT_RESEARCH }) as never; } catch { return null; } })); } catch (e) { debug(`research fetcher not started: ${(e as Error).name}`); } }

  try {
    const ctx = { getURL, alive, teardown: cleanup, debug, cleanups, setState: (s: () => PageState) => { state = s; } };
    for (const page of pages) {
      if (!page.matches(loc)) continue;
      if (await page.mount(doc, loc, ctx)) return controller;
    }
    // Any other bandcamp.com page: only the watcher that pauses Bandpass when Bandcamp's player starts (004 AC-3).
    // 011: on a release's own page on a band's subdomain, the same watcher marks what Bandcamp's player plays as heard.
    let stopWatch: (() => void) | null = null;
    const heardOptions = () => {
      if (!isBandHost(loc)) return {};
      const fanId = readLoggedInFanId(doc); const page = fanId ? readTralbumPage(doc) : null;
      return fanId && page ? { heard: { fanId, page } } : {};
    };
    const applyWatch = (s: { enabled: boolean }) => {
      if (s.enabled && !stopWatch) stopWatch = watchHostAudio(doc, (name) => browser.runtime.connect({ name }) as never, heardOptions());
      else if (!s.enabled && stopWatch) { stopWatch(); stopWatch = null; }
    };
    // An album page on a band's subdomain: the tracks the person owns marked on its track list (2026-11-17).
    let stopOwned: (() => void) | null = null;
    const applyOwned = (s: { enabled: boolean }) => {
      if (!s.enabled) { stopOwned?.(); stopOwned = null; return; }
      if (stopOwned || !isBandHost(loc)) return;
      const fanId = readLoggedInFanId(doc); const page = fanId ? readTralbumPage(doc) : null;
      if (!fanId || !page?.key.startsWith("a")) return;
      let off = false; stopOwned = () => { off = true; };
      void collection(fanId).then((c) => {
        if (off || !alive() || !c?.owned.length) return;
        const owned = new Set(c.owned);
        stopOwned = markOwnedRows(doc, page, (k) => owned.has(k));
      }).catch(() => undefined);
    };
    cleanups.push(() => { stopWatch?.(); stopWatch = null; stopOwned?.(); stopOwned = null; });
    cleanups.push(onSettingsChanged((s) => { if (!alive()) { cleanup(); return; } applyWatch(s); applyOwned(s); }));
    const settings = await getSettings();
    applyWatch(settings); applyOwned(settings);
  } catch (e) {
    debug(`not started: ${(e as Error).name}`);
    // Keep answering the popup; only the badge goes.
    for (const c of cleanups.splice(1)) { try { c(); } catch { /* best effort */ } }
  }
  return controller;
}
