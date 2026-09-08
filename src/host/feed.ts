// Feed adapter: the only code that knows the fan feed's markup (BP-4).
// Fixture: src/host/__fixtures__/feed.html, cut from research/feed/feed-snapshot.html.
// Reference: research/feed/FEED_REFERENCE.md.

const FEED_HOST = "bandcamp.com";
const FEED_PATH = /^\/[^/]+\/feed\/?$/;
const STORY_LIST = "ol#story-list";
// Bandcamp's own stories are `li.story`; anything carrying a `bes-` class belongs to
// Bandcamp Enhancement Suite and is never ours to count.
const STORY = ":scope > li.story:not([class*='bes-'])";

/** The fan feed lives at https://bandcamp.com/<fan>/feed, on the apex host only. */
export function isFeedUrl(loc: URL | Location): boolean {
  return loc.protocol === "https:" && loc.hostname === FEED_HOST && FEED_PATH.test(loc.pathname);
}

/** The list Bandcamp's JS empties and refills; null when the page has none. */
export function findStoryList(root: ParentNode): HTMLOListElement | null {
  const el = root.querySelector(STORY_LIST);
  return el instanceof HTMLOListElement ? el : (el as HTMLOListElement | null);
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
