// Feed adapter: the only code that knows the fan feed's markup (BP-4).
// Fixture: src/host/__fixtures__/feed.html, cut from research/feed/feed-snapshot.html.
// Reference: research/feed/FEED_REFERENCE.md.

const FEED_HOST = "bandcamp.com";
const FEED_PATH = /^\/[^/]+\/feed\/?$/;
const STORY_LIST = "ol#story-list";
// Bandcamp's own stories are `li.story`; anything carrying a `bes-` class belongs to
// Bandcamp Enhancement Suite and is never ours to count.
const STORY = ":scope > li.story:not([class*='bes-'])";
const CONTAINER = "#dash-container";

/** Bandcamp's centered content block, measured 2026-09-07. */
export const HOST_CONTAINER_WIDTH = 975;
/** Where the container's top sat on the capture, used when it cannot be measured. */
export const HOST_CONTAINER_TOP_FALLBACK = 166;

/** The fan feed lives at https://bandcamp.com/<fan>/feed, on the apex host only. */
export function isFeedUrl(loc: URL | Location): boolean {
  return loc.protocol === "https:" && loc.hostname === FEED_HOST && FEED_PATH.test(loc.pathname);
}

/** The list Bandcamp's JS empties and refills; null when the page has none. */
export function findStoryList(root: ParentNode): HTMLOListElement | null {
  const el = root.querySelector(STORY_LIST);
  return el instanceof HTMLOListElement ? el : null;
}

export function countStories(list: HTMLOListElement): number {
  return list.querySelectorAll(STORY).length;
}

/** Calls back with the new count whenever the list's children change. Scoped to the list, never to document. */
export function observeStories(list: HTMLOListElement, onCount: (n: number) => void): () => void {
  const observer = new MutationObserver(() => onCount(countStories(list)));
  observer.observe(list, { childList: true });
  return () => observer.disconnect();
}

/** Viewport top of the host's content block, the rail's anchor. Null when the container is absent. */
export function hostContainerTop(root: ParentNode): number | null {
  const el = root.querySelector(CONTAINER);
  if (!el) return null;
  const rect = el.getBoundingClientRect();
  return Math.round(rect.top);
}

/** An album story on the page: what the track-count mark needs and nothing more. */
export interface AlbumStory { li: HTMLElement; key: string; tralbumId: number; bandId: number; art: HTMLElement | null }

const STORY_ITEM = ":scope > .story-innards[data-itemtype][data-tralbumid][data-bandid]";
// The story's art container is also Bandcamp's play trigger; marks sit on it, never in it.
const STORY_ART = ".tralbum-art-container";

const int = (v: string | undefined): number | null => (v && /^\d{1,16}$/.test(v) ? Number(v) : null);

/** Album stories in the list, in document order; stories missing an id are skipped. */
export function albumStories(list: HTMLOListElement): AlbumStory[] {
  const out: AlbumStory[] = [];
  for (const li of list.querySelectorAll<HTMLElement>(STORY)) {
    const item = li.querySelector<HTMLElement>(STORY_ITEM);
    if (!item || item.dataset.itemtype !== "a") continue;
    const tralbumId = int(item.dataset.tralbumid);
    const bandId = int(item.dataset.bandid);
    if (tralbumId === null || bandId === null) continue;
    out.push({ li, key: `a${tralbumId}`, tralbumId, bandId, art: item.querySelector<HTMLElement>(STORY_ART) });
  }
  return out;
}
