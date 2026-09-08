// The first tier-3 mark: TrackCount on album stories, one ink chip in the art's
// top-left corner. The art container is Bandcamp's play trigger, so the chip never
// takes a pointer event and never joins the accessibility tree (BP-1).
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { TrackCount } from "@kit/FeedMarks/FeedMarks";
import { albumStories, findStoryList, observeStories, type AlbumStory } from "../host/feed";
import type { Release } from "../host/release";
import type { Task } from "../scheduler/queue";

export const CHIP_HOST_SELECTOR = '[data-bandpass="track-count"]';

export interface TrackCountDeps {
  enqueue(task: Task): Promise<void>;
  getRelease(key: string): Promise<Release | null>;
  /** Called whenever a release lands in the cache; returns the unsubscribe. */
  onReleaseChange(cb: () => void): () => void;
}

function debug(message: string): void {
  if (import.meta.env.DEV) console.debug(`[bandpass] track counts: ${message}`);
}

export function startTrackCounts(doc: Document, deps: TrackCountDeps): () => void {
  const list = findStoryList(doc);
  if (!list) return () => undefined;
  /** One root per story key; a host Bandcamp detached with its card is unmounted on the next scan. */
  const roots = new Map<string, { host: HTMLElement; root: Root }>();
  const seen = new Set<string>();
  const observedLis = new WeakSet<Element>();
  const cleanups: Array<() => void> = [];
  let stopped = false;

  const io = typeof IntersectionObserver === "function"
    ? new IntersectionObserver((entries) => {
        for (const e of entries) {
          const story = current.find((s) => s.li === e.target);
          if (!story || !e.isIntersecting) continue;
          void deps.getRelease(story.key).then((cached) => {
            if (!cached && !stopped) return deps.enqueue({ kind: "release", tralbumType: "a", tralbumId: story.tralbumId, bandId: story.bandId, priority: 1 });
          }).catch(() => undefined);
        }
      })
    : null;
  let current: AlbumStory[] = [];

  const unmountKey = (key: string) => {
    const entry = roots.get(key);
    if (!entry) return;
    try { entry.root.unmount(); } catch { /* stale */ }
    roots.delete(key);
    entry.host.remove();
  };

  // Bandcamp's own stylesheet positions the art container (fan_dash.css), so the
  // host needs nothing from us on the host element (BP-1).
  const mountChip = (story: AlbumStory, release: Release) => {
    if (!story.art) return;
    const existing = roots.get(story.key);
    if (existing && existing.host.isConnected && story.art.contains(existing.host)) return;
    if (existing) unmountKey(story.key);
    const host = doc.createElement("div");
    host.setAttribute("data-bandpass", "track-count");
    host.setAttribute("aria-hidden", "true");
    // The host is a transparent layer the size of the art, so the kit's absolutely
    // positioned chip has the art as its containing block and lays out on one line.
    Object.assign(host.style, { position: "absolute", top: "0px", right: "0px", bottom: "0px", left: "0px", zIndex: "2", pointerEvents: "none" });
    const root = createRoot(host.attachShadow({ mode: "open" }));
    roots.set(story.key, { host, root });
    flushSync(() => root.render(createElement(TrackCount, { count: release.trackCount, itemType: "album", corner: "top-left" })));
    story.art.append(host);
  };

  const scan = async () => {
    if (stopped) return;
    try {
      // Stale hosts from a previous extension load, and roots whose card Bandcamp rebuilt.
      const ours = new Set(Array.from(roots.values(), (r) => r.host));
      for (const host of doc.querySelectorAll<HTMLElement>(CHIP_HOST_SELECTOR)) if (!ours.has(host)) host.remove();
      for (const [key, entry] of roots) if (!entry.host.isConnected) unmountKey(key);
      current = albumStories(list);
      for (const story of current) {
        if (io && !observedLis.has(story.li)) { observedLis.add(story.li); io.observe(story.li); }
        const release = await deps.getRelease(story.key);
        if (!release && !seen.has(story.key)) {
          seen.add(story.key);
          await deps.enqueue({ kind: "release", tralbumType: "a", tralbumId: story.tralbumId, bandId: story.bandId, priority: 2 });
        }
        if (release && release.trackCount >= 2) mountChip(story, release);
      }
    } catch (e) {
      debug(`scan failed: ${(e as Error).name}`);
    }
  };

  cleanups.push(observeStories(list, () => void scan()));
  cleanups.push(deps.onReleaseChange(() => void scan()));
  if (io) cleanups.push(() => io.disconnect());
  void scan();

  return () => {
    stopped = true;
    for (const c of cleanups.splice(0)) { try { c(); } catch { /* best effort */ } }
    for (const key of Array.from(roots.keys())) unmountKey(key);
    for (const host of doc.querySelectorAll<HTMLElement>(CHIP_HOST_SELECTOR)) host.remove();
  };
}
