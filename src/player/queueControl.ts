// The per-card Queue control: a Bandpass `li` in Bandcamp's own actions list under
// the card, holding the kit's QueueButton in a shadow root. Removed on switch-off.
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { QueueButton } from "@kit/FeedMarks/FeedMarks";
import { findStoryList, observeStories, stories, type StoryCard } from "../host/feed";

/** The keys a queue marks as queued: each track's, and its album's, so an album story reads Queued once any of its tracks is in the queue (usability run 2, 2026-09-14). */
export function queuedKeysOf(queue: ReadonlyArray<{ trackId: number; albumId: number }>): Set<string> {
  const out = new Set<string>();
  for (const q of queue) { out.add(`t${q.trackId}`); if (q.albumId) out.add(`a${q.albumId}`); }
  return out;
}
export const QUEUE_HOST_SELECTOR = 'li[data-bandpass="queue"]';

export interface QueueControlDeps {
  onQueue(card: StoryCard): Promise<boolean>;
  queuedKeys(): Set<string>;
  /** Fires when the queue changes so buttons can read "Queued"; returns the unsubscribe. */
  onQueueChange(cb: () => void): () => void;
}

export function startQueueControls(doc: Document, deps: QueueControlDeps): () => void {
  const list = findStoryList(doc);
  if (!list) return () => undefined;
  const roots = new Map<HTMLElement, { host: HTMLElement; root: Root }>();
  let stopped = false;

  const paint = (card: StoryCard, root: Root) => {
    const queued = deps.queuedKeys().has(card.key);
    flushSync(() => root.render(createElement(QueueButton, { queued, onClick: () => { void deps.onQueue(card).then(() => scan()); } })));
  };
  const scan = () => {
    if (stopped) return;
    try {
      for (const [li, entry] of roots) if (!li.isConnected || !entry.host.isConnected) { try { entry.root.unmount(); } catch { /* stale */ } entry.host.remove(); roots.delete(li); }
      for (const card of stories(list)) {
        if (!card.featuredTrackId) continue;
        const ul = card.collectList;
        if (!ul) continue;
        const existing = roots.get(card.li);
        if (existing) { paint(card, existing.root); continue; }
        // Chrome allows a shadow root on a span, not on an li: the li is Bandcamp's list item, the span is ours.
        const host = doc.createElement("li");
        host.setAttribute("data-bandpass", "queue");
        // Inline like Bandcamp's own items, on their baseline; the span inside carries the shadow root.
        Object.assign(host.style, { display: "inline", verticalAlign: "baseline" });
        const mount = doc.createElement("span");
        mount.style.verticalAlign = "baseline";
        host.append(mount);
        const root = createRoot(mount.attachShadow({ mode: "open" }));
        roots.set(card.li, { host, root });
        paint(card, root);
        ul.append(host);
      }
    } catch { /* never reaches the page */ }
  };
  const cleanups = [observeStories(list, scan), deps.onQueueChange(scan)];
  scan();
  return () => {
    stopped = true;
    for (const c of cleanups) { try { c(); } catch { /* best effort */ } }
    for (const [, e] of roots) { try { e.root.unmount(); } catch { /* stale */ } e.host.remove(); }
    roots.clear();
    for (const h of doc.querySelectorAll(QUEUE_HOST_SELECTOR)) h.remove();
  };
}
