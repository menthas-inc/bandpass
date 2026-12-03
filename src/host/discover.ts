// The discover page adapter (007): the app's context blob, the url-to-query grammar, the
// results call and its projection, the cards, the layout, the play takeover and the results
// observer. Every selector and the endpoint live here (BP-4); fixtures `discover.html`,
// `discover-results.json`, `discover-context.json`; reference `research/discover/DISCOVER_REFERENCE.md`.
import * as z from "zod/mini";
import { bandcampFetch, type Result } from "./http";
import { minorDigits } from "./cart";
import type { GridCard } from "./fanpage";

// ---- url ----
export function isDiscoverUrl(loc: URL | Location): boolean {
  return loc.hostname === "bandcamp.com" && (loc.pathname === "/discover" || loc.pathname.startsWith("/discover/"));
}

// ---- context ----
const Id = z.number().check(z.int(), z.minimum(0));
const Option = z.object({ id: z.number().check(z.int()), slug: z.string().check(z.maxLength(80)) });
const Blob = z.object({
  appData: z.object({ initialState: z.object({
    genres: z.optional(z.array(z.unknown())), subgenres: z.optional(z.array(z.unknown())), categories: z.optional(z.array(z.unknown())),
    slices: z.optional(z.array(z.unknown())), times: z.optional(z.array(z.unknown())),
  }) }),
  pageContext: z.object({ identity: z.optional(z.nullable(z.object({ fanId: z.optional(z.nullable(z.number())), isLoggedIn: z.optional(z.nullable(z.boolean())) }))) }),
});
export interface DiscoverTables { genres: Map<string, number>; subgenres: Map<string, number>; categories: Map<string, number>; slices: Set<string>; times: Map<string, number> }
export interface DiscoverContext { fanId: number; loggedIn: boolean; tables: DiscoverTables }

const APP = "#DiscoverApp";
function table(list: unknown[] | undefined): Map<string, number> {
  const out = new Map<string, number>();
  for (const o of list ?? []) { const p = Option.safeParse(o); if (p.success) out.set(p.data.slug, p.data.id); }
  return out;
}
/** The keys Bandpass reads from the app blob: who is signed in and the slug tables; null when the blob is missing or unreadable. */
export function readDiscoverContext(doc: Document): DiscoverContext | null {
  try {
    const raw = doc.querySelector<HTMLElement>(APP)?.getAttribute("data-blob");
    if (!raw) return null;
    const p = Blob.safeParse(JSON.parse(raw));
    if (!p.success) return null;
    const st = p.data.appData.initialState;
    const fanId = p.data.pageContext.identity?.fanId;
    return {
      fanId: typeof fanId === "number" && Number.isInteger(fanId) && fanId > 0 ? fanId : 0,
      loggedIn: p.data.pageContext.identity?.isLoggedIn === true,
      tables: { genres: table(st.genres), subgenres: table(st.subgenres), categories: table(st.categories), slices: new Set(table(st.slices).keys()), times: table(st.times) },
    };
  } catch { return null; }
}

// ---- query ----
export interface DiscoverQuery { category_id: number; tag_norm_names: string[]; geoname_id: number; slice: string; time_facet_id: number | null; followed_bands: boolean }
const SLUG = /^[a-z0-9-]{1,80}$/;
/**
 * `/discover[/<genre>[+<subgenre>]][/<category>]?s=<slice>&t=<time>&loc=<geoname>&fb=1&tags=a,b`
 * (observed 2026-09-09). Unknown slugs fall back to the defaults so a stale table never sends garbage.
 */
export function queryFromUrl(loc: URL | Location, tables: DiscoverTables): DiscoverQuery {
  const q: DiscoverQuery = { category_id: 0, tag_norm_names: [], geoname_id: 0, slice: "top", time_facet_id: null, followed_bands: false };
  const segs = loc.pathname.split("/").filter(Boolean).slice(1);
  for (const seg of segs) {
    if (tables.categories.has(seg)) { q.category_id = tables.categories.get(seg)!; continue; }
    const [genre, sub] = seg.split("+");
    if (genre && tables.genres.has(genre)) {
      q.tag_norm_names.push(genre);
      if (sub && tables.subgenres.has(sub)) q.tag_norm_names.push(sub);
    }
  }
  const params = new URLSearchParams(loc.search);
  const s = params.get("s"); if (s && tables.slices.has(s)) q.slice = s;
  const t = params.get("t"); if (t && tables.times.has(t)) q.time_facet_id = tables.times.get(t)!;
  const l = params.get("loc"); if (l && /^\d{1,12}$/.test(l)) q.geoname_id = Number(l);
  if (params.get("fb") === "1") q.followed_bands = true;
  const tags = params.get("tags"); if (tags) for (const tag of tags.split(",")) if (SLUG.test(tag)) q.tag_norm_names.push(tag);
  return q;
}
export function stateKey(q: DiscoverQuery): string {
  return JSON.stringify({ c: q.category_id, t: q.tag_norm_names, g: q.geoname_id, s: q.slice, f: q.time_facet_id, b: q.followed_bands });
}

// ---- results ----
export interface DiscoverItem {
  key: string; itemId: number; type: "a" | "t"; bandId: number; title: string; artist: string; artId: number;
  featuredTrackId: number; featuredTitle: string; featuredDuration: number; trackCount: number;
  price?: number; currency?: string; purchasable: boolean; preorder: boolean; owned: boolean; wishlisted: boolean;
}
const Short = z.string().check(z.maxLength(400));
const RawResult = z.object({
  item_id: Id, item_type: z.union([z.literal("a"), z.literal("t")]), band_id: z.optional(z.nullable(Id)), title: z.optional(z.nullable(Short)), band_name: z.optional(z.nullable(Short)),
  track_count: z.optional(z.nullable(z.number())),
  featured_track: z.optional(z.nullable(z.object({ id: Id, title: z.optional(z.nullable(Short)), duration: z.optional(z.nullable(z.number())) }))),
  price: z.optional(z.nullable(z.object({ amount: z.optional(z.nullable(z.number())), currency: z.optional(z.nullable(z.string())), is_money: z.optional(z.nullable(z.boolean())) }))),
  is_owned: z.optional(z.nullable(z.boolean())), is_wishlisted: z.optional(z.nullable(z.boolean())), is_album_preorder: z.optional(z.nullable(z.boolean())),
  primary_image: z.optional(z.nullable(z.object({ image_id: z.optional(z.nullable(Id)) }))),
});
const RawPage = z.object({ results: z.array(z.unknown()), cursor: z.optional(z.nullable(z.string().check(z.maxLength(200)))), result_count: z.optional(z.nullable(z.number())), batch_result_count: z.optional(z.nullable(z.number())) });
export const DISCOVER_PATH = "/api/discover/1/discover_web";
export const DISCOVER_PAGE_SIZE = 60;

/** One page of results, the page's own call and body; the projection keeps ids, names, counts and the minimum in major units, never a url or a stream. */
export async function fetchDiscoverPage(q: DiscoverQuery, cursor = "*", size = DISCOVER_PAGE_SIZE): Promise<Result<{ items: DiscoverItem[]; cursor: string | null; count: number }>> {
  const r = await bandcampFetch(DISCOVER_PATH, { json: { ...q, cursor, size, include_result_types: ["a", "s"] } as Record<string, unknown> });
  if (!r.ok) return r;
  const p = RawPage.safeParse(r.value);
  if (!p.success) return { ok: false, failure: { kind: "shape" } };
  const items: DiscoverItem[] = [];
  for (const raw of p.data.results) {
    const x = RawResult.safeParse(raw);
    if (!x.success) continue;
    const d = x.data;
    const currency = typeof d.price?.currency === "string" && /^[A-Z]{3}$/.test(d.price.currency) ? d.price.currency : undefined;
    const amount = typeof d.price?.amount === "number" && d.price.amount >= 0 ? d.price.amount : undefined;
    const price = amount !== undefined ? amount / 10 ** minorDigits(currency) : undefined;
    items.push({
      key: `${d.item_type}${d.item_id}`, itemId: d.item_id, type: d.item_type, bandId: d.band_id ?? 0,
      title: (d.title ?? "").trim(), artist: (d.band_name ?? "").trim(), artId: d.primary_image?.image_id ?? 0,
      featuredTrackId: d.featured_track?.id ?? 0, featuredTitle: (d.featured_track?.title ?? "").trim(), featuredDuration: Math.max(0, Math.round(d.featured_track?.duration ?? 0)),
      trackCount: Math.max(0, Math.trunc(d.track_count ?? 0)),
      ...(price !== undefined ? { price } : {}), ...(currency ? { currency } : {}),
      purchasable: !(d.is_owned === true), preorder: d.is_album_preorder === true, owned: d.is_owned === true, wishlisted: d.is_wishlisted === true,
    });
  }
  const next = p.data.cursor && p.data.results.length > 0 ? p.data.cursor : null;
  return { ok: true, value: { items, cursor: next, count: Math.max(0, Math.trunc(p.data.result_count ?? items.length)) } };
}

// ---- the grid and its cards ----
const CONTAINER = "div.results-container";
const GRID = "div.results-grid > ul.card-grid";
const CARD = ":scope > li.card-item.tralbum-card.results-grid-item[data-test^='results-grid-item-']";
const CARD_ANY = "li.card-item.tralbum-card.results-grid-item[data-test^='results-grid-item-']";
const ART = "div.image-container";
const ART_IMAGE = "img.card-image-carousel-cover-fade";
const ART_ID = /\/img\/a(\d{1,16})_\d+\.jpg/;
const PLAY = "button.play-pause-button";
const HOVER = "div.focus-target";
const CONTENT = "div.content";
const HEADER = ":scope > div.header";
const LINK = "a.stretch-link";
const TITLE = "div.title";
const ARTIST = "div.attribution-meta";
const DIVIDER = ":scope > div.divider";
const FOCUSED = ":scope > div.focused-result";
const ITEM_URL = /^https:\/\/[a-z0-9-]+\.bandcamp\.com\/(album|track)\/[A-Za-z0-9._~-]+$/;

export interface DiscoverCard extends GridCard { header: HTMLElement; hoverTarget: HTMLElement | null }

export function findResultsContainer(root: ParentNode): HTMLElement | null { return root.querySelector<HTMLElement>(CONTAINER); }
export function findCardGrid(root: ParentNode): HTMLElement | null { return root.querySelector<HTMLElement>(GRID); }

export function discoverCardFrom(li: HTMLElement): DiscoverCard | null {
  if (!li.matches(CARD_ANY)) return null;
  const id = Number((li.getAttribute("data-test") ?? "").replace("results-grid-item-", ""));
  if (!Number.isInteger(id) || id <= 0) return null;
  const details = li.querySelector<HTMLElement>(CONTENT);
  const header = details?.querySelector<HTMLElement>(HEADER) ?? null;
  const playAnchor = li.querySelector<HTMLElement>(PLAY);
  if (!details || !header || !playAnchor) return null;
  const link = li.querySelector<HTMLAnchorElement>(LINK);
  const rawHref = link?.getAttribute("href") ?? "";
  // The card's link carries a tracking query; the url kept is the release's page alone.
  const href = (rawHref.startsWith("//") ? `https:${rawHref}` : rawHref).split(/[?#]/)[0]!;
  const itemUrl = ITEM_URL.test(href) ? href : null;
  const type: "a" | "t" = /\/track\//.test(href) ? "t" : "a";
  const artId = Number(ART_ID.exec(li.querySelector<HTMLImageElement>(ART_IMAGE)?.getAttribute("src") ?? "")?.[1] ?? 0);
  const title = (li.querySelector(TITLE)?.textContent ?? "").trim().slice(0, 400);
  const artist = (li.querySelector(ARTIST)?.textContent ?? "").trim().replace(/^by\s+/i, "").slice(0, 400);
  return {
    li, key: `${type}${id}`, type, tralbumId: id, bandId: 0, art: li.querySelector<HTMLElement>(ART),
    storyType: "", fanId: 0, fanName: "", fanImage: null, supportedBy: null, supportedByHeader: null,
    playButton: playAnchor, featuredTrackId: 0, collect: null, collectList: null, itemUrl, title, artist, artId,
    playAnchor, details, header, hoverTarget: li.querySelector<HTMLElement>(HOVER),
    tagline: null, actions: null, collectedByHeader: null, alsoLink: null, purchasableAttr: true, ownedAttr: false, supportersFromLine: null, artistLine: null,
  };
}
export function discoverCards(grid: HTMLElement): DiscoverCard[] {
  const out: DiscoverCard[] = [];
  for (const li of grid.querySelectorAll<HTMLElement>(CARD)) { const c = discoverCardFrom(li); if (c) out.push(c); }
  return out;
}
/** The card with what the results call knows: the band id (the release call needs it) and the featured track. */
export function withItem(card: DiscoverCard, item: DiscoverItem): DiscoverCard {
  return { ...card, bandId: item.bandId, featuredTrackId: item.featuredTrackId, title: card.title || item.title, artist: card.artist || item.artist, artId: card.artId || item.artId };
}
/** The extras go after the title block, inside the card's content. */
export function extrasMountPoint(card: DiscoverCard): { parent: HTMLElement; before: Element | null } {
  return { parent: card.details, before: card.header.nextElementSibling };
}

// ---- inline styles, with what was there before ----
const prior = new WeakMap<HTMLElement, Map<string, string>>();
function setStyle(el: HTMLElement | null, prop: string, value: string, on: boolean): void {
  if (!el) return;
  if (on) {
    let m = prior.get(el); if (!m) { m = new Map(); prior.set(el, m); }
    if (!m.has(prop)) m.set(prop, el.style.getPropertyValue(prop));
    el.style.setProperty(prop, value);
  } else {
    const m = prior.get(el);
    if (!m || !m.has(prop)) return; // never ours: Bandcamp's own inline value stays (host-page review 2026-09-15)
    const was = m.get(prop);
    if (was) el.style.setProperty(prop, was); else el.style.removeProperty(prop);
    m.delete(prop); if (m.size === 0) prior.delete(el);
    if (!el.getAttribute("style")) el.removeAttribute("style");
  }
}
function isStatic(el: HTMLElement): boolean {
  try { const p = el.ownerDocument.defaultView?.getComputedStyle(el).position; return !p || p === "static"; } catch { return true; }
}
export function treatDiscoverCard(card: DiscoverCard, on: boolean): void {
  if (card.art && (on ? isStatic(card.art) : true)) setStyle(card.art, "position", "relative", on);
}

/**
 * The details column and its divider go, the container becomes one column, and the grid takes
 * five columns when it is wide enough (the person, 2026-09-09). Returns `relayout` for resizes;
 * `on: false` restores every inline value to what it was.
 *
 * The SSR payload carries only `div.results-grid`; Vue draws `ul.card-grid`, `div.divider` and
 * `div.focused-result` client-side after mount, and a filter change replaces the grid (observed
 * 2026-09-14). So the nodes are resolved on every pass, the container is watched, and every node
 * styled is remembered for the restore.
 */
const layouts = new WeakMap<Document, { styled: Set<HTMLElement>; observer: MutationObserver | null }>();
export function applyDiscoverLayout(doc: Document, on: boolean, opts: { minGridWidth?: number } = {}): () => void {
  const min = opts.minGridWidth ?? 1250;
  const container = findResultsContainer(doc);
  if (!on) {
    const state = layouts.get(doc);
    state?.observer?.disconnect();
    for (const el of state?.styled ?? []) for (const prop of ["display", "grid-template-columns"]) setStyle(el, prop, "", false);
    layouts.delete(doc);
    return () => undefined;
  }
  const state = layouts.get(doc) ?? { styled: new Set<HTMLElement>(), observer: null };
  layouts.set(doc, state);
  const hide = (el: HTMLElement | null) => { if (el) { state.styled.add(el); setStyle(el, "display", "none", true); } };
  const relayout = () => {
    const grid = findCardGrid(doc);
    if (!grid) return;
    state.styled.add(grid);
    setStyle(grid, "grid-template-columns", "repeat(5, minmax(0, 1fr))", grid.getBoundingClientRect().width >= min);
  };
  const pass = () => {
    for (const el of state.styled) if (!el.isConnected) { state.styled.delete(el); prior.delete(el); } // Vue replaced it: nothing to restore, nothing to keep
    hide(container?.querySelector<HTMLElement>(DIVIDER) ?? null);
    hide(container?.querySelector<HTMLElement>(FOCUSED) ?? null);
    relayout();
  };
  if (container) { state.styled.add(container); setStyle(container, "grid-template-columns", "1fr", true); }
  pass();
  if (container && !state.observer) {
    // The grid sits one level down (div.results-grid > ul.card-grid), so the subtree is watched; an inline style is not a childList change.
    state.observer = new MutationObserver(() => { try { pass(); } catch { /* the next pass */ } });
    state.observer.observe(container, { childList: true, subtree: true });
  }
  return relayout;
}

// ---- 026: the drawn order, and the row's place ----
/**
 * Draws the given cards first, in the given order, without moving one: `ul.card-grid` is `display: grid`, so an inline `order`
 * places a card, and Vue's list stays as Vue left it (a moved node is one Vue would lose track of). The handed cards sort below
 * zero, the default, so a card not handed over (a batch not sorted in yet, another extension's node) is untouched and draws after
 * them in Bandcamp's own order. Returns the restore: it takes back exactly what this call set; `null`, having set nothing, when the
 * container is not laid out as a grid or a flex row (the caller then stays on Bandcamp's order). A filter change replaces the grid
 * node and our styles go with it. shortcut: keyboard focus still follows Bandcamp's order while the eye follows ours; if the
 * live pass reads that as broken, discover gets a grid of our own (013's pattern) in place of this.
 */
export function visualOrder(grid: HTMLElement, lis: HTMLElement[]): (() => void) | null {
  // `order` places a child only in a grid or a flex container: in anything else nothing would move while the row said "sorted" (host-page review 3).
  let display = ""; try { display = grid.ownerDocument.defaultView?.getComputedStyle(grid).display ?? ""; } catch { display = ""; }
  if (!/^(inline-)?(grid|flex)$/.test(display)) { if (import.meta.env.DEV) console.debug(`[bandpass] discover: the results are laid out as "${display || "nothing"}", not a grid: Bandcamp's order stands`); return null; }
  const mine = lis.filter((li) => li.parentElement === grid);
  mine.forEach((li, i) => setStyle(li, "order", String(i - mine.length), true));
  return () => { for (const li of mine) setStyle(li, "order", "", false); };
}
/** Where Bandpass's row goes: in the results container, before the block that holds the grid. Both are in the server's own HTML, so
 * they outlive a filter change (which replaces the grid inside the block); it is below Bandcamp's filter banner and its sort menu, not in it. */
export function discoverRowAnchor(root: ParentNode): { parent: HTMLElement; before: HTMLElement } | null {
  const parent = findResultsContainer(root);
  const before = parent?.querySelector<HTMLElement>(":scope > div.results-grid") ?? null;
  return parent && before ? { parent, before } : null;
}

// ---- the takeover ----
/** A trusted press on Bandcamp's play control or on the art's hover target of a card in the treated list is Bandpass's; anything else goes on to Bandcamp (BP-1 as amended). */
export function interceptDiscoverPlay(container: HTMLElement, onPlay: (card: DiscoverCard) => void, opts: { trusted?: (e: Event) => boolean; within?: () => HTMLElement | null } = {}): () => void {
  const trusted = opts.trusted ?? ((e: Event) => e.isTrusted);
  const handler = (e: Event) => {
    try {
      const target = e.target as Element | null;
      const control = target?.closest?.(`${PLAY}, ${HOVER}`);
      if (!control || !container.contains(control)) return;
      if (!trusted(e)) return;
      const li = control.closest<HTMLElement>(CARD_ANY);
      if (!li) return;
      if (opts.within) { const list = opts.within(); if (!list || !list.contains(li)) return; }
      const card = discoverCardFrom(li);
      if (!card) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      onPlay(card);
    } catch { /* the click goes on to Bandcamp */ }
  };
  container.addEventListener("click", handler, { capture: true });
  return () => container.removeEventListener("click", handler, { capture: true });
}

// ---- the results observer ----
/** Cards appended by "View more results" or a grid replaced by a filter change; one call per burst. */
export function observeResults(container: HTMLElement, cb: () => void, debounceMs = 150): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const fire = () => { if (timer) clearTimeout(timer); timer = setTimeout(() => { timer = null; cb(); }, debounceMs); };
  const observer = new MutationObserver((records) => {
    for (const r of records) {
      for (const n of r.addedNodes) if (n instanceof Element && (n.matches("li, ul") || n.querySelector("li"))) { fire(); return; }
      for (const n of r.removedNodes) if (n instanceof Element && (n.matches("li, ul") || n.querySelector("li"))) { fire(); return; }
    }
  });
  observer.observe(container, { childList: true, subtree: true });
  return () => { observer.disconnect(); if (timer) clearTimeout(timer); };
}

