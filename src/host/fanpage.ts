// Fan page adapter (005): the person's own collection and wishlist grids at
// bandcamp.com/<fan> and /<fan>/wishlist. The only code that knows this page's
// markup and page data (BP-4). Fixtures: src/host/__fixtures__/wishlist.html,
// wishlist-not-mine.html, wishlist-pagedata.json. Reference: research/wishlist/WISHLIST_REFERENCE.md.
//
// Bandcamp switches tabs in page: it moves `active` between the grid wrappers and
// rewrites the URL with pushState, so callers follow the active grid, never the URL.
import * as z from "zod/mini";
import type { StoryCard } from "./feed";

const HOST = "bandcamp.com";
const FAN_PATH = /^\/([^/]+)\/?(wishlist\/?)?$/;
/** First path segments that are Bandcamp's own pages, never a fan. The page data is the real gate; this only spares a read. */
const NOT_A_FAN = new Set(["discover", "login", "signup", "logout", "cart", "help", "about", "tag", "tags", "search", "settings", "artists", "api", "feed", "radio", "contact", "jobs", "press", "terms_of_use", "privacy", "fair_trade_music_policy", "wishlist", "collection", "dashboard", "download", "stream_redirect", "app", "apps", "developer", "buttons", "merch", "vinyl"]);

export function isFanPageUrl(loc: URL | Location): boolean {
  if (loc.protocol !== "https:" || loc.hostname !== HOST) return false;
  const m = FAN_PATH.exec(loc.pathname);
  return Boolean(m && !NOT_A_FAN.has(m[1]!.toLowerCase()));
}

// ---- page data ----
const Id = z.number().check(z.int(), z.minimum(0), z.maximum(2 ** 53));
const RawItem = z.object({
  item_type: z.optional(z.nullable(z.string())), tralbum_type: z.string(), tralbum_id: Id, album_id: z.optional(z.nullable(Id)), band_id: Id,
  featured_track: z.optional(z.nullable(Id)), also_collected_count: z.optional(z.nullable(z.number())), item_art_id: z.optional(z.nullable(Id)),
  // 013: a boolean on the person's own page, a 24-character date on another fan's (research 2026-10-15); only the own page's boolean is ever ownership.
  is_purchasable: z.optional(z.nullable(z.boolean())), is_preorder: z.optional(z.nullable(z.boolean())), purchased: z.optional(z.nullable(z.union([z.boolean(), z.string()]))),
  url_hints: z.optional(z.nullable(z.object({ subdomain: z.optional(z.nullable(z.string())) }))),
  num_streamable_tracks: z.optional(z.nullable(z.number())),
});
const RawFeatured = z.object({ id: Id, title: z.optional(z.nullable(z.string())), track_number: z.optional(z.nullable(z.number())), duration: z.optional(z.nullable(z.number())) });
const RawCount = z.optional(z.nullable(z.object({ item_count: z.optional(z.nullable(z.number())), /** 026: `true` read as a wishlist that cannot be read; the captures hold a list there (`[]`), which is not that. Unobserved as `true`. */ hidden: z.optional(z.unknown()) })));
const RawBlob = z.object({
  fan_data: z.object({ fan_id: Id, is_own_page: z.optional(z.nullable(z.boolean())) }),
  /** 013: the viewer's own relation to the items on this page (`item_id` → `{item_type, purchased}`). */
  current_fan: z.optional(z.nullable(z.object({ item_lookup: z.optional(z.nullable(z.record(z.string(), z.unknown()))) }))),
  collection_count: z.optional(z.nullable(z.unknown())),
  identities: z.optional(z.nullable(z.object({ fan: z.optional(z.nullable(z.object({ id: Id }))) }))),
  active_tab: z.optional(z.nullable(z.string())),
  wishlist_data: RawCount,
  collection_data: RawCount,
  item_cache: z.optional(z.nullable(z.object({ wishlist: z.optional(z.nullable(z.record(z.string(), z.unknown()))), collection: z.optional(z.nullable(z.record(z.string(), z.unknown()))) }))),
  tracklists: z.optional(z.nullable(z.object({ wishlist: z.optional(z.nullable(z.record(z.string(), z.unknown()))), collection: z.optional(z.nullable(z.record(z.string(), z.unknown()))) }))),
});
/** An integer count Bandcamp printed, kept only when it survives as one; never a fabricated 0. */
function nonNegInt(n: unknown): number | undefined {
  return typeof n === "number" && Number.isInteger(n) && n >= 0 ? n : undefined;
}

export interface FanItem {
  key: string; type: "a" | "t"; tralbumId: number; albumId: number; bandId: number; featuredTrackId: number;
  /** `also_collected_count` as the page prints it; -1 when absent. */
  supporters: number; artId: number; purchasable: boolean; preorder: boolean; owned: boolean;
  /** A merch package rather than the release: never bought through Bandpass. */
  packageOnly: boolean;
  /** The artist's Bandcamp subdomain, when the page gives it; validated by `artistUrl`. */
  subdomain?: string;
  /** `num_streamable_tracks`, an integer ≥ 0; absent when the page didn't give one. */
  trackCount?: number;
}
export interface FeaturedTrack { trackId: number; title: string; num: number; duration: number }
export interface FanPageData {
  /** The logged-in fan (every store's key), from `identities`. */
  fanId: number;
  pageFanId: number;
  ownPage: boolean;
  activeTab: string;
  items: Map<string, FanItem>;
  featured: Map<string, FeaturedTrack>;
  /** The grid totals Bandcamp prints (`wishlist_data`/`collection_data` `item_count`), not the DOM's loaded batch. */
  counts: { wishlist?: number; collection?: number };
  /** 013: the collection's size as the page prints it (`collection_data.item_count`, else `collection_count`); absent when neither is an integer. */
  collectionCount?: number;
  /** 013: item keys the logged-in fan owns, from the page's viewer lookup (memory only; never stored). */
  viewerOwned: Set<string>;
  /** 026 (host-page review 8): `wishlist_data.hidden` is `true`, read as a wishlist that cannot be read. Absent otherwise. */
  wishlistHidden?: true;
}

const SUBDOMAIN = /^[a-z0-9-]{1,63}$/;

const LOOKUP = z.object({ item_type: z.optional(z.nullable(z.string())), purchased: z.optional(z.nullable(z.boolean())) });
const LOOKUP_TYPE: Record<string, "a" | "t"> = { a: "a", t: "t", album: "a", track: "t" };
/** The viewer's owned items from a lookup keyed by item id (013; on the fan collections `item_id` is the release's id, research 2026-10-15). */
export function viewerOwnedFrom(lookup: Record<string, unknown> | null | undefined): Set<string> {
  const out = new Set<string>();
  for (const [id, v] of Object.entries(lookup ?? {})) {
    const p = LOOKUP.safeParse(v);
    const type = p.success ? LOOKUP_TYPE[p.data.item_type ?? ""] : undefined;
    if (type && p.success && p.data.purchased === true && /^\d{1,16}$/.test(id)) out.add(`${type}${id}`);
  }
  return out;
}

/** The narrow projection of a fan page's blob, the person's own or another fan's (013); null when it is not a fan page with a logged-in viewer. */
export function readFanPageData(doc: Document): FanPageData | null {
  try {
    const raw = doc.querySelector("#pagedata")?.getAttribute("data-blob");
    if (!raw) return null;
    const p = RawBlob.safeParse(JSON.parse(raw));
    if (!p.success) return null;
    const b = p.data;
    const ownPage = b.fan_data.is_own_page === true;
    /** Never `fan_data.fan_id`: that is the page owner, not necessarily the logged-in fan (005 review). */
    const fanId = b.identities?.fan?.id;
    if (fanId === undefined) return null;
    const items = new Map<string, FanItem>();
    const featured = new Map<string, FeaturedTrack>();
    for (const cache of [b.item_cache?.wishlist, b.item_cache?.collection]) {
      for (const [k, v] of Object.entries(cache ?? {})) {
        const r = RawItem.safeParse(v);
        if (!r.success || (r.data.tralbum_type !== "a" && r.data.tralbum_type !== "t") || !/^[at]\d{1,16}$/.test(k)) continue;
        const d = r.data;
        const type = d.tralbum_type as "a" | "t";
        const sub = d.url_hints?.subdomain ?? undefined;
        items.set(k, {
          key: k, type, tralbumId: d.tralbum_id, albumId: d.album_id ?? (type === "a" ? d.tralbum_id : 0), bandId: d.band_id,
          featuredTrackId: d.featured_track ?? 0, supporters: typeof d.also_collected_count === "number" && d.also_collected_count >= 0 ? Math.trunc(d.also_collected_count) : -1,
          artId: d.item_art_id ?? 0, purchasable: d.is_purchasable !== false, preorder: d.is_preorder === true, owned: ownPage && d.purchased === true,
          packageOnly: Boolean(d.item_type && d.item_type !== "album" && d.item_type !== "track"),
          ...(sub && SUBDOMAIN.test(sub) ? { subdomain: sub } : {}),
          ...(nonNegInt(d.num_streamable_tracks) !== undefined ? { trackCount: nonNegInt(d.num_streamable_tracks) } : {}),
        });
      }
    }
    for (const lists of [b.tracklists?.wishlist, b.tracklists?.collection]) {
      for (const [k, v] of Object.entries(lists ?? {})) {
        const first = Array.isArray(v) ? v[0] : undefined;
        const r = RawFeatured.safeParse(first);
        if (!r.success || !/^[at]\d{1,16}$/.test(k)) continue;
        featured.set(k, { trackId: r.data.id, title: (r.data.title ?? "").slice(0, 400), num: Math.max(0, Math.trunc(r.data.track_number ?? 0)), duration: Math.max(0, r.data.duration ?? 0) });
      }
    }
    const counts = {
      ...(nonNegInt(b.wishlist_data?.item_count) !== undefined ? { wishlist: nonNegInt(b.wishlist_data?.item_count) } : {}),
      ...(nonNegInt(b.collection_data?.item_count) !== undefined ? { collection: nonNegInt(b.collection_data?.item_count) } : {}),
    };
    const collectionCount = counts.collection ?? nonNegInt(b.collection_count);
    // The lookup is keyed by item id; it counts only for items the page itself carries (host-page review: one probe said item and release ids agree).
    const viewerOwned = new Set([...viewerOwnedFrom(b.current_fan?.item_lookup)].filter((k) => items.has(k)));
    return { fanId, pageFanId: b.fan_data.fan_id, ownPage, activeTab: b.active_tab ?? "", items, featured, counts, ...(collectionCount !== undefined ? { collectionCount } : {}), viewerOwned, ...(b.wishlist_data?.hidden === true ? { wishlistHidden: true as const } : {}) };
  } catch { return null; }
}

// ---- the grids ----
const CONTAINER = "#fan-container.fan-container, .fan-container";
const TABS = "ol#grid-tabs > li[data-tab]";
const ACTIVE_WRAPPER = "div.grid.active";
/** A direct child of an element carrying `.collection-items` (`#collection-items`, `#wishlist-items-container`):
 * never `#hidden-items`, which holds the collection's hidden cards under its own, class-less div (005 review). */
const LIST = ".collection-items > ol.collection-grid";
/** The grids Bandpass treats; the other tabs are people, genres and playlists. */
const TREATED_TABS = new Set(["collection", "wishlist"]);

export function findFanContainer(root: ParentNode): HTMLElement | null {
  return root.querySelector<HTMLElement>(CONTAINER);
}
/** Bandcamp marks the owner's own page with `mine` on the container; the page data says it too. Both must agree. */
export function isOwnPage(container: HTMLElement): boolean {
  return container.classList.contains("mine");
}

/** 013: the collection tab's wrapper, the inner block Bandpass's row and grid mount in, and Bandcamp's grid with its pager (research 2026-10-15: `#collection-grid > div.inner > #collection-items > (ol, div.expand-container > button.show-more)`). */
export interface CollectionParts { grid: HTMLElement; inner: HTMLElement; items: HTMLElement; /** "view all": inside `items` in the capture, resolved on its own so a pager Bandcamp moves is hidden too (host-page review). */ pager: HTMLElement | null;
  /** 026, the wishlist: the child of `inner` that Bandpass's row and grid go before. Absent (the collection), the row is at the head of `inner` and the grid before `items`. */ before?: HTMLElement }
export function collectionWrapper(container: HTMLElement): CollectionParts | null {
  const grid = container.querySelector<HTMLElement>("#collection-grid");
  const items = grid?.querySelector<HTMLElement>("#collection-items.collection-items") ?? null;
  const inner = items?.parentElement ?? null;
  const pager = grid?.querySelector<HTMLElement>("button.show-more") ?? null;
  return grid && items && inner && grid.contains(inner) ? { grid, inner, items, pager } : null;
}
/** 026 C3: the wishlist tab's wrapper, in the collection's shape (fixtures wishlist.html, wishlist-not-mine.html and research/wishlist/capture: `#wishlist-grid > <one block> … ol.collection-grid`,
 * the block's id and depth differing between them, so it is found by its shape: the grid's child that holds the list). The whole block is Bandcamp's grid, its "view all" and its
 * loader, and it is what the takeover hides; so Bandpass's row and grid cannot go inside it. They go beside the wishlist's grid: in its parent (`#grids`), before it.
 * Never inside `#grid-tabs-sticky`, which goes `position: fixed` on scroll (005's bug): a grid that sits there is not this shape. */
export function wishlistWrapper(container: HTMLElement): CollectionParts | null {
  const grid = container.querySelector<HTMLElement>("#wishlist-grid");
  // The grid's own child that holds the list, whatever sits between them: the captures disagree on the nesting (the list directly in the block, or one more div in).
  let items = grid?.querySelector<HTMLElement>("ol.collection-grid") ?? null;
  while (items && items.parentElement !== grid) items = items.parentElement;
  const inner = grid?.parentElement ?? null;
  const pager = grid?.querySelector<HTMLElement>("button.show-more") ?? null;
  return grid && items && inner && !inner.closest("#grid-tabs-sticky") ? { grid, inner, items, pager, before: grid } : null;
}
/** A search in the wishlist tab: Bandcamp shows its own results grid, and Bandpass's row and grid step aside. */
export function isWishlistSearchActive(container: HTMLElement): boolean {
  return container.querySelector("#wishlist-search-grid.active") !== null;
}
/** 013 AC-11, the named takeover: Bandcamp's collection grid and its "view all" button hidden by one inline style while Bandpass's grid stands; given back exactly. */
export function hideHostCollection(parts: CollectionParts, on: boolean): void {
  setStyle(parts.items, "display", "none", on);
  if (parts.pager && !parts.items.contains(parts.pager)) setStyle(parts.pager, "display", "none", on);
}
/** Bandcamp's own grid width while it is laid out (1,256 px at five columns); 0 when hidden or not measurable. */
export function hostGridWidth(parts: CollectionParts): number {
  try { return parts.items.querySelector<HTMLElement>("ol.collection-grid")?.getBoundingClientRect().width ?? 0; } catch { return 0; }
}
/** Where focus goes when Bandcamp's grid comes back: its first card's link. */
export function firstHostCardLink(parts: CollectionParts): HTMLElement | null {
  return parts.items.querySelector<HTMLElement>("li.collection-item-container a[href]");
}
/** The page fan's slug from the page's own path, for the recommendations' row; undefined on anything else. */
export function fanSlug(loc: URL | Location): string | undefined {
  const m = FAN_PATH.exec(loc.pathname);
  return m && !NOT_A_FAN.has(m[1]!.toLowerCase()) && /^[a-z0-9_.-]{1,64}$/i.test(m[1]!) ? m[1] : undefined;
}
/** A search in the collection tab: Bandcamp shows its own results grid, and Bandpass's grid steps aside. */
export function isCollectionSearchActive(container: HTMLElement): boolean {
  return container.querySelector("#collection-search-grid.active") !== null;
}
/** Read as private only when Bandcamp says exactly "true" (it was always "false" in the captures). */
export function isPrivateGrid(container: HTMLElement): boolean {
  return container.querySelector('#collection-items ol.collection-grid[data-isprivate="true"]') !== null;
}

export function activeGrid(container: HTMLElement): { tab: string; list: HTMLOListElement } | null {
  const tab = Array.from(container.querySelectorAll<HTMLElement>(TABS)).find((li) => li.classList.contains("active"))?.dataset.tab ?? "";
  if (!TREATED_TABS.has(tab)) return null;
  const wrappers = Array.from(container.querySelectorAll<HTMLElement>(ACTIVE_WRAPPER));
  // The wrapper whose id names the tab wins; a search grid for the same tab is also that tab's.
  const wrapper = wrappers.find((w) => w.id.startsWith(tab)) ?? wrappers[0];
  const list = wrapper?.querySelector<HTMLOListElement>(LIST) ?? null;
  return list ? { tab, list } : null;
}

/** One observer on the container: wrappers' class flips and cards added to any list; debounced. */
export function observeGrids(container: HTMLElement, cb: () => void, debounceMs = 150): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const fire = () => { if (timer) clearTimeout(timer); timer = setTimeout(() => { timer = null; cb(); }, debounceMs); };
  const observer = new MutationObserver((records) => {
    for (const r of records) {
      if (r.type === "attributes") { fire(); return; }
      for (const n of r.addedNodes) if (n instanceof Element && (n.matches("li") || n.querySelector("li"))) { fire(); return; }
      for (const n of r.removedNodes) if (n instanceof Element && (n.matches("li") || n.querySelector("li"))) { fire(); return; }
    }
  });
  observer.observe(container, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });
  return () => { observer.disconnect(); if (timer) clearTimeout(timer); };
}

// ---- cards ----
const CARD = ":scope > li.collection-item-container[data-tralbumtype][data-tralbumid][data-bandid]";
const ART = ".collection-item-art-container";
const PLAY_ANCHOR = "a.track_play_auxiliary";
const PLAY_WIDGET = ".item_link_play";
// The wishlist's cards keep their details in `.item-details-container`; the collection's in `.collection-item-details-container` (2026-09-09).
const DETAILS = ".item-details-container, .collection-item-details-container";
const TAGLINE = ".collection-item-fav-track";
const ACTIONS = ".collection-item-actions";
const COLLECTED_HEADER = ".collected-by > .collected-by-header";
const ALSO_LINK = ".collected-by a.also-link";
const ITEM_LINK = ".collection-title-details a.item-link";
const TITLE = ".collection-title-details .collection-item-title";
const ARTIST = ".collection-title-details .collection-item-artist";
const ART_IMAGE = "img.collection-item-art";
const ART_ID = /\/img\/a(\d{1,16})_\d+\.jpg/;
const ITEM_HOST = /^https:\/\/[a-z0-9-]+\.bandcamp\.com\/(album|track)\/[^\s"'<>]+$/i;
const ORIGIN = /^https:\/\/[a-z0-9-]+\.bandcamp\.com$/i;
const int = (v: string | undefined): number | null => (v && /^\d{1,16}$/.test(v) ? Number(v) : null);

/** A grid card: a StoryCard the player and the marks accept, plus the parts the treatment touches. */
export interface GridCard extends StoryCard {
  playAnchor: HTMLElement;
  details: HTMLElement;
  tagline: HTMLElement | null;
  actions: HTMLElement | null;
  collectedByHeader: HTMLElement | null;
  alsoLink: HTMLElement | null;
  purchasableAttr: boolean;
  ownedAttr: boolean;
  /** The count in Bandcamp's own "appears in N collections", or null when the line is absent or unreadable. */
  supportersFromLine: number | null;
  /** Bandcamp's own artist line; hidden by `treatCard` so the extras can draw it instead.
   * Optional (rather than required alongside `tagline`/`actions`) so existing `GridCard`
   * builders elsewhere need not be touched for this one addition; `cardFrom` always sets it. */
  artistLine?: HTMLElement | null;
}

function countFrom(text: string): number | null {
  const m = /(\d[\d,.\s\u00a0\u2009]*)/.exec(text);
  if (!m) return null;
  const n = Number(m[1]!.replace(/[^\d]/g, ""));
  return Number.isFinite(n) && n >= 0 && n < 1e12 ? n : null;
}

export function cardFrom(li: HTMLElement): GridCard | null {
  if (Array.from(li.classList).some((c) => c.startsWith("bes-"))) return null;
  const type = li.dataset.tralbumtype;
  if (type !== "a" && type !== "t") return null;
  const tralbumId = int(li.dataset.tralbumid); const bandId = int(li.dataset.bandid);
  if (tralbumId === null || bandId === null) return null;
  const details = li.querySelector<HTMLElement>(DETAILS);
  const playAnchor = li.querySelector<HTMLElement>(`${ART} ${PLAY_ANCHOR}`);
  const actions = details?.querySelector<HTMLElement>(ACTIONS) ?? null;
  if (!details || !playAnchor || !actions) return null;
  const href = li.querySelector<HTMLAnchorElement>(ITEM_LINK)?.getAttribute("href") ?? "";
  const clean = href.split("?")[0] ?? "";
  const src = li.querySelector<HTMLImageElement>(ART_IMAGE)?.getAttribute("src") ?? "";
  const m = ART_ID.exec(src);
  const alsoLink = details.querySelector<HTMLElement>(ALSO_LINK);
  return {
    li, key: `${type}${tralbumId}`, type, tralbumId, bandId, art: li.querySelector<HTMLElement>(ART),
    storyType: "wl", fanId: 0, fanName: "", fanImage: null, supportedBy: null, supportedByHeader: null,
    playButton: playAnchor.querySelector<HTMLElement>(PLAY_WIDGET), featuredTrackId: int(li.dataset.trackid) ?? 0,
    collect: actions, collectList: null, itemUrl: ITEM_HOST.test(clean) ? clean : null,
    // The card's own attribute first: the title element can nest a note such as "(gift given)" (seen on the collection tab, 2026-09-09).
    title: (li.dataset.title?.trim() || li.querySelector(TITLE)?.textContent || "").trim().slice(0, 400),
    artist: (li.querySelector(ARTIST)?.textContent ?? "").trim().replace(/^by\s+/i, "").slice(0, 400),
    artId: m ? Number(m[1]) : 0,
    playAnchor, details, tagline: details.querySelector<HTMLElement>(TAGLINE), actions,
    collectedByHeader: details.querySelector<HTMLElement>(COLLECTED_HEADER), alsoLink,
    purchasableAttr: li.dataset.ispurchasable !== "false", ownedAttr: actions.classList.contains("purchased"),
    supportersFromLine: alsoLink ? countFrom(alsoLink.textContent ?? "") : null,
    artistLine: li.querySelector<HTMLElement>(ARTIST),
  };
}

/** Every recognisable card in a grid, in document order. */
export function gridCards(list: HTMLOListElement): GridCard[] {
  const out: GridCard[] = [];
  for (const li of list.querySelectorAll<HTMLElement>(CARD)) { const c = cardFrom(li); if (c) out.push(c); }
  return out;
}

/** The artist's page: the item link's origin when it is a Bandcamp subdomain, else the hinted subdomain; a custom domain or anything else is no link. */
export function artistUrl(card: Pick<GridCard, "itemUrl">, subdomain: string | undefined): string | null {
  if (card.itemUrl) {
    try { const o = new URL(card.itemUrl).origin; if (ORIGIN.test(o)) return o; } catch { /* fall through */ }
  }
  if (subdomain && SUBDOMAIN.test(subdomain)) return `https://${subdomain}.bandcamp.com`;
  return null;
}

/** The inline value an element carried the moment Bandpass first touched a property on it, so `treatCard(card, false)` can give it back exactly rather than just clearing the property. */
const PRIOR_INLINE_STYLE = new WeakMap<HTMLElement, Map<string, string>>();

function setStyle(el: HTMLElement | null | undefined, prop: string, value: string, on: boolean): void {
  if (!el) return;
  if (on) {
    let prior = PRIOR_INLINE_STYLE.get(el);
    if (!prior) { prior = new Map(); PRIOR_INLINE_STYLE.set(el, prior); }
    if (!prior.has(prop)) prior.set(prop, el.style.getPropertyValue(prop));
    el.style.setProperty(prop, value);
    return;
  }
  const prior = PRIOR_INLINE_STYLE.get(el)?.get(prop) ?? "";
  if (prior) el.style.setProperty(prop, prior); else el.style.removeProperty(prop);
  PRIOR_INLINE_STYLE.get(el)?.delete(prop);
  if (!el.getAttribute("style")) el.removeAttribute("style");
}

/** The four inline styles of the treatment (BP-1 as amended: named, and undone to whatever the element carried before, not just cleared). Never a class on the card. */
export function treatCard(card: GridCard, on: boolean): void {
  setStyle(card.actions, "visibility", "visible", on);
  setStyle(card.tagline, "display", "none", on);
  setStyle(card.collectedByHeader, "display", "none", on);
  setStyle(card.artistLine, "display", "none", on);
  // The art container is static on the live page, so anything absolutely positioned in it would size to the card (usability run 1: a 228 × 522 px cover).
  if (card.art && (on ? isStatic(card.art) : true)) setStyle(card.art, "position", "relative", on);
}
function isStatic(el: HTMLElement): boolean {
  try { const p = el.ownerDocument.defaultView?.getComputedStyle(el).position; return !p || p === "static"; } catch { return true; }
}

/**
 * Where the extras host goes: before the tagline when it is a direct child of the details block (the wishlist),
 * otherwise before the details' own child that holds it (the collection nests it in `span > .knockout-container`,
 * beside the owner's edit box, which is not ours to sit in). Null when there is no tagline: prepend to the details.
 */
export function extrasAnchor(card: GridCard): Element | null {
  let el: Element | null = card.tagline;
  while (el && el.parentElement !== card.details) el = el.parentElement;
  return el;
}

const COLLECTORS_DETAILS = ".deets";
/** True while Bandcamp's collectors list under the card is shown (it toggles an inline display on `.deets`). */
export function collectorsOpen(card: GridCard): boolean {
  const block = card.collectedByHeader?.parentElement?.querySelector<HTMLElement>(COLLECTORS_DETAILS) ?? null;
  if (!block) return false;
  if (block.style.display === "none") return false;
  try { return (block.ownerDocument.defaultView?.getComputedStyle(block).display ?? "none") !== "none"; } catch { return block.style.display !== "none"; }
}

/** Bandcamp's collectors list opens from its own link; the chip forwards the press. */
export function pressCollectors(card: GridCard): boolean {
  if (!card.alsoLink) return false;
  try { card.alsoLink.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })); return true; } catch { return false; }
}

/**
 * The takeover (BP-1 as amended, 005 AC-6): a trusted click on a treated card's art play
 * anchor, capture phase on the fan container. `trusted` is injectable because tests
 * cannot dispatch trusted events. `within`, when given, is the treated list (005 review):
 * a card outside it (e.g. the collection's hidden items) is not Bandpass's business, so the
 * click goes on to Bandcamp's own player untouched.
 */
export function interceptGridPlay(container: HTMLElement, onPlay: (card: GridCard) => void, opts: { trusted?: (e: Event) => boolean; within?: () => HTMLElement | null } = {}): () => void {
  const trusted = opts.trusted ?? ((e: Event) => e.isTrusted);
  const handler = (e: Event) => {
    try {
      const target = e.target as Element | null;
      const anchor = target?.closest?.(PLAY_ANCHOR);
      if (!anchor || !container.contains(anchor)) return;
      if (!trusted(e)) return;
      if (opts.within) {
        const list = opts.within();
        if (!list || !list.contains(anchor)) return;
      }
      const li = anchor.closest<HTMLElement>("li.collection-item-container");
      const card = li ? cardFrom(li) : null;
      if (!card) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      onPlay(card);
    } catch { /* the click goes on to Bandcamp */ }
  };
  container.addEventListener("click", handler, { capture: true });
  return () => container.removeEventListener("click", handler, { capture: true });
}
