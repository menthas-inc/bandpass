// Feed adapter: the only code that knows the fan feed's markup (BP-4).
// Fixture: src/host/__fixtures__/feed.html, cut from research/feed/feed-snapshot.html.
// Reference: research/feed/FEED_REFERENCE.md.

const FEED_HOST = "bandcamp.com";
const FEED_PATH = /^\/[^/]+\/feed\/?$/;
const STORY_LIST = "ol#story-list";
// Bandcamp's own stories are `li.story` with a `.story-innards` child. Bandcamp
// Enhancement Suite may add classes to those (kept) and inserts rows of its own,
// which have no innards (skipped). Never keyed on a `bes-` class (003 review).
const STORY = ":scope > li.story:has(> .story-innards)";
const CONTAINER = "#dash-container";
// The heading over the story list; the receipt mounts before it (tweak 2026-09-09). Bandcamp refills the list, never the heading.
const STORIES_HEADER = "#stories > h2";

/** Bandcamp's centered content block, measured 2026-09-07. */
export const HOST_CONTAINER_WIDTH = 975;
/** Where the container's top sat on the capture, used when it cannot be measured. */
export const HOST_CONTAINER_TOP_FALLBACK = 166;
/** The story column (sidebar avatar plus the 595 px card), measured 2026-09-08, at the container's left edge. */
export const HOST_STORY_COLUMN_WIDTH = 645;

/** The fan feed lives at https://bandcamp.com/<fan>/feed, on the apex host only. */
export function isFeedUrl(loc: URL | Location): boolean {
  return loc.protocol === "https:" && loc.hostname === FEED_HOST && FEED_PATH.test(loc.pathname);
}

/** The list Bandcamp's JS empties and refills; null when the page has none. */
export function findStoryList(root: ParentNode): HTMLOListElement | null {
  const el = root.querySelector(STORY_LIST);
  return el instanceof HTMLOListElement ? el : null;
}

/** The "Fan Activity" heading above the story list, the receipt's anchor; null when the page has none. */
export function findStoriesHeader(root: ParentNode): HTMLElement | null {
  const el = root.querySelector(STORIES_HEADER);
  return el instanceof HTMLElement ? el : null;
}

export function countStories(list: HTMLOListElement): number {
  return list.querySelectorAll(STORY).length;
}

/** A batch made only of moves (every added node was also removed) is ours; anything else is Bandcamp's. */
function realChange(records: MutationRecord[]): boolean {
  const added = new Set<Node>(); const removed = new Set<Node>();
  for (const r of records) { for (const n of r.addedNodes) added.add(n); for (const n of r.removedNodes) removed.add(n); }
  for (const n of added) if (!removed.has(n)) return true;
  for (const n of removed) if (!added.has(n)) return true;
  return false;
}

/** Calls back with the new count whenever the list's children change, ignoring our own reorders. Scoped to the list, never to document. */
/**
 * One stylesheet rule, so the browser skips layout and paint for story cards off screen (the person, 2026-10-06:
 * a feed rebuilt to hundreds of cards made the page slow). The DOM, Bandcamp's handlers and lazy images, the
 * reorder adapter and our marks are untouched: a card is still there, only not rendered until it nears the
 * viewport, with a placeholder height close to a card's so the scroll range holds. Off removes the rule, exactly.
 */
const CONTAINMENT = "story-containment";
export function containStories(doc: Document, on: boolean): void {
  const existing = doc.querySelector(`style[data-bandpass='${CONTAINMENT}']`);
  if (!on) { existing?.remove(); return; }
  if (existing) return;
  const style = doc.createElement("style");
  style.setAttribute("data-bandpass", CONTAINMENT);
  style.textContent = `ol#story-list > li.story { content-visibility: auto; contain-intrinsic-size: auto 420px; }`;
  (doc.head ?? doc.documentElement).append(style);
}

/** The details column under a story's art (Bandcamp's title link, Preview): the album's track list mounts at its end (2026-11-10). */
export function storyDetails(card: StoryCard): HTMLElement | null { return card.li.querySelector<HTMLElement>(".story-innards .tralbum-details"); }

export function observeStories(list: HTMLOListElement, onCount: (n: number) => void): () => void {
  const observer = new MutationObserver((records) => { if (realChange(records)) onCount(countStories(list)); });
  observer.observe(list, { childList: true });
  return () => observer.disconnect();
}

/** Document top of the host's content block (where it sits at scroll 0), the rail's anchor. Null when the container is absent. */
export function hostContainerTop(root: ParentNode): number | null {
  const el = root.querySelector(CONTAINER);
  if (!el) return null;
  const rect = el.getBoundingClientRect();
  const scrollY = (el.ownerDocument?.defaultView?.scrollY ?? 0) || 0;
  return Math.round(rect.top + scrollY);
}

/** A story card on the page: its identity and the art the marks sit on, nothing more. */
export interface StoryCard {
  li: HTMLElement; key: string; type: "a" | "t"; tralbumId: number; bandId: number; art: HTMLElement | null;
  /** Bandcamp's story type, the second class on the li: `fp` a purchase by a fan, `nr` a release by an artist you follow, `np` a compact "also bought" notice; "" when absent. */
  storyType: string;
  /** The buying fan, from the story's own attribute; 0 when absent. */
  fanId: number;
  /** The fan's display name as Bandcamp prints it on the card; "" when absent. Read, never stored. */
  fanName: string;
  /** The fan's avatar as Bandcamp prints it, only from Bandcamp's image host; null otherwise. Read, never stored. */
  fanImage: string | null;
  /** Bandcamp's "supported by" block beside the art, and its header line; the supporters note mounts between the header and the thumbs. */
  supportedBy: HTMLElement | null;
  supportedByHeader: HTMLElement | null;
  /** Bandcamp's play control inside the art; Bandpass covers it with its own state while it plays. */
  playButton: HTMLElement | null;
  /** The track the card plays (the featured track of an album story); 0 when absent. */
  featuredTrackId: number;
  /** Bandcamp's wishlist block under the art (`.collect-item`, class `wishlisted` when it is, `purchased` when owned). */
  collect: HTMLElement | null;
  /** The actions list inside it (buy now, wishlist); the Queue control is appended to it. */
  collectList: HTMLUListElement | null;
  /** The release's page as the card links it, on bandcamp.com over https only; null otherwise. */
  itemUrl: string | null;
  /** Title and artist as the card prints them; "" when absent. Read for the run, never stored beyond the player record. */
  title: string;
  artist: string;
  /** The art id parsed from Bandcamp's own art image; 0 when absent. */
  artId: number;
  /** Whether the person follows the artist, when the card says (the sidebar's tiles do); undefined otherwise. */
  following?: boolean;
}
/** An album story on the page: what the track-count mark needs and nothing more. */
export type AlbumStory = StoryCard & { type: "a" };

const STORY_ITEM = ":scope > .story-innards[data-itemtype][data-tralbumid][data-bandid]";
// The story's art container is also Bandcamp's play trigger; a mark host goes inside it as a
// transparent layer that takes no pointer events. Subscription stories round-clip the container
// (fan_dash.css `.subscription-item ... overflow: hidden`), so they get no marks.
const STORY_ART = ".tralbum-art-container";
const UNMARKABLE = ".subscription-item";
const markable = (art: HTMLElement | null): HTMLElement | null => (art && !art.closest(UNMARKABLE) ? art : null);
const FAN_NAME = ".story-title a.fan-name";
const FAN_IMAGE = ":scope > .story-sidebar img.fan-image";
const SUPPORTED_BY = ".collected-by";
const SUPPORTED_BY_HEADER = ".collected-by-header";
const PLAY_BUTTON = ".play-button";
// Bandcamp serves avatars from one image host; anything else is not an avatar we will show.
const IMAGE_HOST = /^https:\/\/f4\.bcbits\.com\/img\/[A-Za-z0-9_./-]+$/;
const COLLECT = ".tralbum-wrapper-collect-controls .collect-item";
const ITEM_LINK = "a.item-link";
const PAGE_BODY = "#pgBd";
const ITEM_TITLE = ".collection-item-title";
const ITEM_ARTIST = ".collection-item-artist";
const ART_IMAGE = "img.tralbum-art-large";
const ART_ID = /\/img\/a(\d{1,16})_\d+\.jpg/;
const artIdOf = (item: HTMLElement): number => {
  const src = item.querySelector<HTMLImageElement>(ART_IMAGE)?.getAttribute("src") ?? "";
  const m = ART_ID.exec(src);
  return m ? Number(m[1]) : 0;
};
const ITEM_HOST = /^https:\/\/[a-z0-9-]+\.bandcamp\.com\/(album|track)\/[^\s"'<>]+$/i;
const itemUrlOf = (item: HTMLElement): string | null => {
  const href = item.querySelector<HTMLAnchorElement>(ITEM_LINK)?.getAttribute("href") ?? "";
  const clean = href.split("?")[0] ?? "";
  return ITEM_HOST.test(clean) ? clean : null;
};
const fanImageOf = (li: HTMLElement): string | null => {
  const src = li.querySelector<HTMLImageElement>(FAN_IMAGE)?.getAttribute("src") ?? "";
  return IMAGE_HOST.test(src) ? src : null;
};

const int = (v: string | undefined): number | null => (v && /^\d{1,16}$/.test(v) ? Number(v) : null);
/** The story type is the class beside `story` on the li (`fp`, `nr`, `np`, `bp`); a foreign class never qualifies. */
const storyTypeOf = (li: HTMLElement): string => Array.from(li.classList).find((c) => c !== "story" && /^[a-z]{1,8}$/.test(c)) ?? "";
/** Release stories: an artist you follow put something out. (`np` is the compact "also bought" purchase notice, not a preorder: observed 2026-09-08.) */
export const RELEASE_STORY_TYPES: ReadonlySet<string> = new Set(["nr"]);

/** Every story card in the list, in document order; stories missing an id are skipped. */
export function stories(list: HTMLOListElement): StoryCard[] {
  const out: StoryCard[] = [];
  for (const li of list.querySelectorAll<HTMLElement>(STORY)) {
    const item = li.querySelector<HTMLElement>(STORY_ITEM);
    if (!item) continue;
    const type = item.dataset.itemtype;
    if (type !== "a" && type !== "t") continue;
    const tralbumId = int(item.dataset.tralbumid);
    const bandId = int(item.dataset.bandid);
    if (tralbumId === null || bandId === null) continue;
    out.push({
      li, key: `${type}${tralbumId}`, type, tralbumId, bandId, art: markable(item.querySelector<HTMLElement>(STORY_ART)),
      storyType: storyTypeOf(li),
      fanId: int(li.dataset.storyFanId) ?? 0,
      fanName: (item.querySelector(FAN_NAME)?.textContent ?? "").trim(),
      fanImage: fanImageOf(li),
      supportedBy: item.querySelector<HTMLElement>(SUPPORTED_BY),
      supportedByHeader: item.querySelector<HTMLElement>(`${SUPPORTED_BY} > ${SUPPORTED_BY_HEADER}`),
      playButton: item.querySelector<HTMLElement>(`${STORY_ART} ${PLAY_BUTTON}`),
      featuredTrackId: int(item.dataset.trackid) ?? 0,
      collect: item.querySelector<HTMLElement>(COLLECT),
      collectList: item.querySelector<HTMLUListElement>(`${COLLECT} > ul`),
      itemUrl: itemUrlOf(item),
      title: (item.querySelector(ITEM_TITLE)?.textContent ?? "").trim().slice(0, 400),
      artist: (item.querySelector(ITEM_ARTIST)?.textContent ?? "").trim().replace(/^by\s+/i, "").slice(0, 400),
      artId: artIdOf(item),
    });
  }
  return out;
}

// The sidebar's "New releases from artists you follow": a grid of tiles, each a
// `li.new-release` carrying the same item attributes as a story plus Bandcamp's own
// item json. Bandcamp shows four and hides the rest with a stylesheet rule until
// "show more" (2026-09-08). Their play control and Preview button are taken over
// like a story's art (004 AC-20); a tile gets no Queue control (135 px wide).
const NEW_RELEASES = "#new-releases-vm";
const TILE = "li.new-release.collection-item-container[data-itemtype][data-tralbumid]";
const TILE_ART = ".collection-item-art-container";
const TILE_COLLECT = ".collect-item";
const TILE_ART_IMAGE = "img.collection-item-art";
const ItemJson = { parse(raw: string | undefined): { bandId: number | null; artId: number; itemUrl: string | null; following: boolean | undefined } | null {
  if (!raw) return null;
  try {
    const j: unknown = JSON.parse(raw);
    if (!j || typeof j !== "object") return null;
    const o = j as Record<string, unknown>;
    const num = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v >= 0 && v < 1e16 ? v : null);
    const url = typeof o.item_url === "string" ? o.item_url.split("?")[0] ?? "" : "";
    return { bandId: num(o.band_id), artId: num(o.item_art_id) ?? 0, itemUrl: ITEM_HOST.test(url) ? url : null, following: typeof o.is_following === "boolean" ? o.is_following : undefined };
  } catch { return null; }
} };

/** The sidebar block that holds the tiles; null when the page has none. */
export function findNewReleases(root: ParentNode): HTMLElement | null {
  return root.querySelector<HTMLElement>(NEW_RELEASES);
}

/** Every tile in the sidebar block (or under `root` when it is the block), as cards the player can run. */
export function newReleases(root: ParentNode): StoryCard[] {
  const block = root instanceof Element && root.matches(NEW_RELEASES) ? root : findNewReleases(root);
  if (!block) return [];
  const out: StoryCard[] = [];
  for (const li of block.querySelectorAll<HTMLElement>(TILE)) {
    const type = li.dataset.itemtype;
    if (type !== "a" && type !== "t") continue;
    const tralbumId = int(li.dataset.tralbumid);
    const json = ItemJson.parse(li.dataset.itemJson);
    if (tralbumId === null || !json || json.bandId === null) continue;
    const art = li.querySelector<HTMLElement>(TILE_ART);
    const imgSrc = li.querySelector<HTMLImageElement>(TILE_ART_IMAGE)?.getAttribute("src") ?? "";
    const m = ART_ID.exec(imgSrc);
    out.push({
      li, key: `${type}${tralbumId}`, type, tralbumId, bandId: json.bandId, art,
      storyType: "nr",
      fanId: 0, fanName: "", fanImage: null, supportedBy: null, supportedByHeader: null,
      playButton: art?.querySelector<HTMLElement>(PLAY_BUTTON) ?? null,
      featuredTrackId: int(li.dataset.trackid) ?? 0,
      collect: li.querySelector<HTMLElement>(TILE_COLLECT),
      collectList: null,
      itemUrl: itemUrlOf(li) ?? json.itemUrl,
      title: (li.querySelector(ITEM_TITLE)?.textContent ?? "").trim().slice(0, 400),
      artist: (li.querySelector(ITEM_ARTIST)?.textContent ?? "").trim().replace(/^by\s+/i, "").slice(0, 400),
      artId: m ? Number(m[1]) : json.artId,
      following: json.following,
    });
  }
  return out;
}

/** False when Bandcamp hides the element (its own rule or an inline style); the run takes shown tiles only. */
export function isShown(el: HTMLElement): boolean {
  if (el.style.display === "none") return false;
  try { return (el.ownerDocument.defaultView?.getComputedStyle(el).display ?? "block") !== "none"; } catch { return true; }
}

/** The story column's viewport left and width as laid out, or null when the page cannot be measured (no list, no layout). */
export function storyColumn(root: ParentNode): { left: number; width: number } | null {
  const list = findStoryList(root);
  if (!list) return null;
  const rect = list.getBoundingClientRect();
  return rect.width > 0 ? { left: rect.left, width: rect.width } : null;
}

/** Bandcamp's page body, the parent of everything below the menubar; the player's spacer goes at its end. */
export function pageBody(doc: Document): HTMLElement | null {
  return doc.querySelector<HTMLElement>(PAGE_BODY);
}

/** Album stories only. */
export function albumStories(list: HTMLOListElement): AlbumStory[] {
  return stories(list).filter((s): s is AlbumStory => s.type === "a");
}

// ---- the supporter thumbs (followed fans first, 2026-09-10) ----
const THUMB_ANCHOR = "a.fan.pic";
const SLUG = /^[a-z0-9_.-]{1,64}$/;
export interface SupporterThumb { a: HTMLAnchorElement; img: HTMLImageElement | null; /** The fan's page slug from the link, lower-cased; null when the link is not a fan page on the apex. */ slug: string | null }
/** Bandcamp's thumbs in a story's supported-by block and the element that holds them; null without the block or with no thumbs. */
export function supporterThumbs(card: Pick<StoryCard, "supportedBy">): { container: HTMLElement; thumbs: SupporterThumb[] } | null {
  if (!card.supportedBy) return null;
  const anchors = Array.from(card.supportedBy.querySelectorAll<HTMLAnchorElement>(THUMB_ANCHOR));
  const container = anchors[0]?.parentElement ?? null;
  if (!container) return null;
  const thumbs: SupporterThumb[] = [];
  for (const a of anchors) {
    if (a.parentElement !== container) continue;
    let slug: string | null = null;
    try { const u = new URL(a.getAttribute("href") ?? "", "https://bandcamp.com"); const seg = u.pathname.replace(/^\/+|\/+$/g, "").toLowerCase(); if (u.hostname === "bandcamp.com" && SLUG.test(seg)) slug = seg; } catch { slug = null; }
    thumbs.push({ a, img: a.querySelector<HTMLImageElement>("img.thumb"), slug });
  }
  return { container, thumbs };
}
