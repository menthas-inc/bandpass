// Asks Bandcamp's own page for more cards the only way it offers: by scrolling to
// the bottom, which trips its infinite-scroll waypoint. Never calls into the page
// (BP-1, no MAIN world). Paced like the queue; gives up on a stall or at the cap.
import { countStories, observeStories } from "../host/feed";
import { SCHEDULER } from "../scheduler/config";

export type LoadStop = "covered" | "cap" | "stalled" | "cancelled";

export interface LoadOptions {
  list: HTMLOListElement;
  /** Stop once this many stories are in the list. */
  wanted: number;
  cap: number;
  signal?: AbortSignal;
  onProgress?: (p: { loaded: number; wanted: number }) => void;
  scrollToBottom?: () => void;
  stallMs?: number;
  gapMs?: number;
}

// Bandcamp's loader is a window scroll handler; a scrollTo that lands where the page
// already is fires no event, so step back two pixels first.
const defaultScroll = () => {
  const h = Math.max(document.documentElement.scrollHeight, document.body.scrollHeight);
  window.scrollTo(0, Math.max(0, h - 2));
  requestAnimationFrame(() => window.scrollTo(0, h));
};

/** Resolves true when the list grows, false on timeout or abort. */
function growth(list: HTMLOListElement, from: number, ms: number, signal?: AbortSignal): Promise<boolean> {
  return new Promise((resolve) => {
    let stop: () => void = () => undefined;
    const finish = (grew: boolean) => { clearTimeout(t); stop(); signal?.removeEventListener("abort", onAbort); resolve(grew); };
    const onAbort = () => finish(false);
    const t = setTimeout(() => finish(false), ms);
    stop = observeStories(list, (n) => { if (n > from) finish(true); });
    signal?.addEventListener("abort", onAbort, { once: true });
    if (countStories(list) > from) finish(true);
  });
}

const sleep = (ms: number, signal?: AbortSignal) => new Promise<void>((resolve) => {
  const t = setTimeout(done, ms);
  function done() { clearTimeout(t); signal?.removeEventListener("abort", done); resolve(); }
  signal?.addEventListener("abort", done, { once: true });
});

export async function loadCards(o: LoadOptions): Promise<LoadStop> {
  const scroll = o.scrollToBottom ?? defaultScroll;
  const stallMs = o.stallMs ?? SCHEDULER.loadStallMs;
  const gapMs = o.gapMs ?? SCHEDULER.minIntervalMs;
  const wanted = Math.min(o.wanted, o.cap);
  let stalls = 0;
  for (;;) {
    const loaded = countStories(o.list);
    o.onProgress?.({ loaded, wanted });
    if (o.signal?.aborted) return "cancelled";
    if (loaded >= wanted) return loaded >= o.cap && o.wanted > o.cap ? "cap" : "covered";
    if (loaded >= o.cap) return "cap";
    try { scroll(); } catch { /* nothing to scroll */ }
    const grew = await growth(o.list, loaded, stallMs, o.signal);
    if (o.signal?.aborted) return "cancelled";
    if (!grew) { if (++stalls >= 2) return "stalled"; continue; }
    stalls = 0;
    await sleep(gapMs, o.signal);
  }
}
