// The band page adapter (011): a band's or a label's own page on its Bandcamp subdomain, the discography
// grid and its cards, the art press, and the album page's release data for the heard watcher. Every
// selector here, nowhere else (BP-4). Fixtures `bandpage.html`, `bandpage-album.html`; reference
// `research/band/BAND_REFERENCE.md`. Nothing is written to the page but the art's position, remembered and
// restored; nothing of the page's world is touched (BP-1).
import * as z from "zod/mini";
import type { GridCard } from "./fanpage";

// ---- where ----
const BAND_HOST = /^(?!www\.)[a-z0-9-]{1,63}\.bandcamp\.com$/;
/** A band's own subdomain: https, no port, one label under bandcamp.com. Custom domains never match (BP-5). */
export function isBandHost(loc: URL | Location): boolean {
  return loc.protocol === "https:" && loc.port === "" && BAND_HOST.test(loc.hostname);
}

// ---- the grid ----
const GRID = "ol#music-grid";
const CARD = ":scope > li.music-grid-item[data-item-id]";
const ITEM_ID = /^(album|track)-(\d{1,16})$/;
const BAND_ID = /^\d{1,16}$/;
const ART_ID = /\/img\/a(\d{1,16})_\d+\.jpg/;
const RELEASE_URL = /^https:\/\/[a-z0-9-]{1,63}\.bandcamp\.com\/(album|track)\/[A-Za-z0-9._~%-]{1,200}$/;

export interface BandCard extends GridCard { header: HTMLElement }

export function findMusicGrid(root: ParentNode): HTMLElement | null { return root.querySelector<HTMLElement>(GRID); }

const clean = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim().slice(0, 400);
function hidden(li: HTMLElement): boolean {
  if (li.hasAttribute("data-bandpass-hidden")) return false;   // 033: hidden by Bandpass's scene filter, still the page's card
  try { return li.ownerDocument.defaultView?.getComputedStyle(li).display === "none"; } catch { return li.style.display === "none"; }
}

const FEATURED = "ol.featured-grid > li.featured-item";
const COLUMN = "div.leftMiddleColumns";

/**
 * One card from its `li`: both ids by strict pattern, album or track, shown; null otherwise. `origin` is the page's own.
 * `ids` is the element carrying the ids: the card itself in the grid, or, for a featured release drawn above the grid
 * (which carries none), its hidden copy in the grid.
 */
export function bandCardFrom(li: HTMLElement, origin: string, ids: HTMLElement = li): BandCard | null {
  if (!ids.matches("li.music-grid-item[data-item-id]") || (ids !== li && !li.matches("li.featured-item"))) return null;
  const m = ITEM_ID.exec(ids.getAttribute("data-item-id") ?? "");
  const band = ids.getAttribute("data-band-id") ?? "";
  if (!m || !BAND_ID.test(band) || hidden(li)) return null;
  const tralbumId = Number(m[2]); const bandId = Number(band);
  if (!Number.isSafeInteger(tralbumId) || tralbumId <= 0 || !Number.isSafeInteger(bandId) || bandId <= 0) return null;
  const link = li.querySelector<HTMLAnchorElement>(":scope > a[href]");
  const art = link?.querySelector<HTMLElement>(":scope > div.art") ?? null;
  const header = link?.querySelector<HTMLElement>(":scope > p.title") ?? null;
  if (!link || !art || !header) return null;
  const type: "a" | "t" = m[1] === "album" ? "a" : "t";
  const override = header.querySelector("span.artist-override");
  const title = clean(Array.from(header.childNodes).filter((n) => n.nodeType === 3).map((n) => n.textContent).join(" "));
  const img = art.querySelector("img");
  const artId = Number(ART_ID.exec(img?.getAttribute("data-original") ?? "")?.[1] ?? ART_ID.exec(img?.getAttribute("src") ?? "")?.[1] ?? 0);
  let itemUrl: string | null = null;
  try {
    const u = new URL(link.getAttribute("href") ?? "", origin);
    const bare = `${u.origin}${u.pathname}`;
    const r = RELEASE_URL.exec(bare);
    if (r && (r[1] === "album") === (type === "a")) itemUrl = bare;
  } catch { /* not a release page */ }
  return {
    li, key: `${type}${tralbumId}`, type, tralbumId, bandId, art,
    storyType: "", fanId: 0, fanName: "", fanImage: null, supportedBy: null, supportedByHeader: null,
    playButton: null, featuredTrackId: 0, collect: null, collectList: null, itemUrl, title, artist: clean(override?.textContent), artId: Number.isSafeInteger(artId) ? artId : 0,
    playAnchor: art, details: li, header, tagline: null, actions: null, collectedByHeader: null, alsoLink: null, purchasableAttr: true, ownedAttr: false, supportersFromLine: null, artistLine: null,
  };
}

/** The grid's cards in the page's order, those Bandpass treats only. */
export function gridCards(grid: HTMLElement, origin: string): BandCard[] {
  const out: BandCard[] = [];
  for (const li of grid.querySelectorAll<HTMLElement>(CARD)) { const c = bandCardFrom(li, origin); if (c) out.push(c); }
  return out;
}

/** The column holding the featured releases and the grid: the one root for the cards' hosts and the art press. */
export function bandColumn(grid: HTMLElement): HTMLElement {
  return grid.closest<HTMLElement>(COLUMN) ?? grid.parentElement ?? grid;
}

/** The featured releases above the grid that have a copy in the grid to take their ids from, then the grid's cards; the page's order. */
export function bandCards(root: ParentNode, grid: HTMLElement, origin: string): BandCard[] {
  // The ids go on to the cart, so the match is by the release's path, normalised, and must be unique (security review 2026-10-14).
  const pathOf = (li: Element): string | null => { try { const h = li.querySelector(":scope > a[href]")?.getAttribute("href"); return h ? new URL(h, origin).pathname : null; } catch { return null; } };
  const byPath = new Map<string, HTMLElement | null>();
  for (const li of grid.querySelectorAll<HTMLElement>(CARD)) { const p = pathOf(li); if (p) byPath.set(p, byPath.has(p) ? null : li); }
  const out: BandCard[] = [];
  // Only the band's own column, and only where the page hides the grid's copy: a shown copy is a card of its own (host-page review 2026-10-14).
  void root;
  for (const li of bandColumn(grid).querySelectorAll<HTMLElement>(FEATURED)) {
    const p = pathOf(li);
    const copy = p ? byPath.get(p) ?? undefined : undefined;
    const c = copy && hidden(copy) ? bandCardFrom(li, origin, copy) : null;
    if (c) out.push(c);
  }
  return out.concat(gridCards(grid, origin));
}

/** The extras go inside the card, after its one link (the card has a minimum height and grows). */
export function extrasMountPoint(card: BandCard): { parent: HTMLElement; before: Element | null } {
  return { parent: card.li, before: null };
}

/**
 * The art's box inside the card, for the art host: the host is the card's, beside Bandcamp's link and never inside it,
 * so a press on our own control does not follow the link and the link's name is not ours (UX review 2026-10-14).
 */
export function artBox(card: BandCard): { left: number; top: number; width: number; height: number } | null {
  const a = card.art; if (!a) return null;
  try {
    const l = card.li.getBoundingClientRect(); const r = a.getBoundingClientRect();
    return { left: r.left - l.left, top: r.top - l.top, width: r.width, height: r.height };
  } catch { return null; }
}

// ---- the featured block's size, remembered and restored ----
const FEATURED_GRID = "ol.featured-grid";
const featuredPrior = new WeakMap<HTMLElement, Map<string, string>>();
function setRemembered(el: HTMLElement, prop: string, value: string, on: boolean): void {
  if (on) {
    let m = featuredPrior.get(el); if (!m) { m = new Map(); featuredPrior.set(el, m); }
    if (!m.has(prop)) m.set(prop, el.style.getPropertyValue(prop));
    el.style.setProperty(prop, value);
  } else {
    const m = featuredPrior.get(el); if (!m || !m.has(prop)) return;
    const was = m.get(prop)!; m.delete(prop); if (!m.size) featuredPrior.delete(el);
    if (was) el.style.setProperty(prop, was); else el.style.removeProperty(prop);
    if (!el.getAttribute("style")) el.removeAttribute("style");
  }
}
/**
 * Bandcamp fixes the featured block's height (410 px for music, `tralbum.css`), so the extras under its covers spilled
 * over the grid (live pass 2026-10-14): while Bandpass is on the block takes its content's height and its items align at
 * the top. `on: false` restores every value exactly.
 */
export function openFeatured(grid: HTMLElement, on: boolean): void {
  const ol = bandColumn(grid).querySelector<HTMLElement>(FEATURED_GRID);
  if (!ol) return;
  setRemembered(ol, "height", "auto", on);
  for (const li of ol.querySelectorAll<HTMLElement>(":scope > li.featured-item")) setRemembered(li, "vertical-align", "top", on);
}

// ---- the card's position, remembered and restored (the art host is placed against it) ----
const prior = new WeakMap<HTMLElement, string>();
export function treatBandCard(card: BandCard, on: boolean): void {
  const el = card.li;
  if (on) {
    if (prior.has(el)) return;
    let isStatic = true;
    try { const p = el.ownerDocument.defaultView?.getComputedStyle(el).position; isStatic = !p || p === "static"; } catch { /* treat as static */ }
    if (!isStatic) return;
    prior.set(el, el.style.getPropertyValue("position"));
    el.style.setProperty("position", "relative");
  } else {
    if (!prior.has(el)) return; // never ours: the band's own value stays
    const was = prior.get(el)!; prior.delete(el);
    if (was) el.style.setProperty("position", was); else el.style.removeProperty("position");
    if (!el.getAttribute("style")) el.removeAttribute("style");
  }
}

// ---- the art press ----
/**
 * A trusted, primary, unmodified press on the art of a treated card plays it (011 AC-10, BP-1 as amended): the
 * album page does not open. Everything else is Bandcamp's: a modified or middle press (a new tab), the title,
 * an untreated card, a press inside Bandpass's own host or another extension's node. Capture phase on the grid.
 */
export function interceptBandPlay(root: HTMLElement, onPlay: (card: BandCard) => void, opts: { trusted?: (e: Event) => boolean; cardOf: (li: HTMLElement) => BandCard | null }): () => void {
  const trusted = opts.trusted ?? ((e: Event) => e.isTrusted);
  const handler = (ev: Event) => {
    try {
      const e = ev as MouseEvent;
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const target = e.target as Element | null;
      if (!target?.closest || target.closest("[data-bandpass], [class^='bes-'], [class*=' bes-']")) return;
      const art = target.closest("div.art");
      const li = art?.closest<HTMLElement>("li");
      if (!art || !li || !root.contains(li)) return;
      if (!trusted(e)) return;
      const card = opts.cardOf(li);
      if (!card || card.art !== art) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      onPlay(card);
    } catch { /* the press goes on to Bandcamp */ }
  };
  root.addEventListener("click", handler, { capture: true });
  return () => root.removeEventListener("click", handler, { capture: true });
}

/** Cards the page adds or removes after load; one call per burst. */
export function observeGrid(grid: HTMLElement, cb: () => void, debounceMs = 150): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const observer = new MutationObserver(() => { if (timer) clearTimeout(timer); timer = setTimeout(() => { timer = null; cb(); }, debounceMs); });
  observer.observe(grid, { childList: true });
  return () => { observer.disconnect(); if (timer) clearTimeout(timer); };
}

// ---- the album and track page, for the heard watcher ----
const Id = z.number().check(z.int(), z.minimum(1), z.maximum(2 ** 53));
const RawTralbum = z.object({
  current: z.object({ id: Id, type: z.union([z.literal("album"), z.literal("track")]), album_id: z.optional(z.nullable(z.number())) }),
  trackinfo: z.array(z.unknown()).check(z.maxLength(1_000)),
});
const RawTrack = z.object({ track_id: Id, track_num: z.optional(z.nullable(z.number())) });
const TRALBUM = "script[data-tralbum]";
const PLAYING_ROW = "table#track_table tr.track_row_view.current_track[rel]";
const TRACK_NUM = /^tracknum=(\d{1,4})$/;

/** What the watcher needs of a release's own page: its key, its album's on a track page, its tracks by number. */
export interface TralbumPage { key: string; albumKey?: string; tracks: Map<number, number> }

/**
 * The release's data from the page's own script tag, read as an attribute from the isolated world. Projected to
 * ids alone: the streams (`trackinfo[].file`, signed), prices, flags and titles never survive (BP-3, BP-6).
 */
/** One DEV line with the kind alone when the release data is not there or not as observed, so a change surfaces (BP-4, BP-6). */
function noRelease(kind: "absent" | "json" | "shape"): null { if (import.meta.env.DEV) console.debug(`[bandpass] release page data: ${kind}`); return null; }
export function readTralbumPage(doc: Document): TralbumPage | null {
  try {
    const raw = doc.querySelector(TRALBUM)?.getAttribute("data-tralbum");
    if (!raw) return noRelease("absent");
    let json: unknown;
    try { json = JSON.parse(raw); } catch { return noRelease("json"); }
    const p = RawTralbum.safeParse(json);
    if (!p.success) return noRelease("shape");
    const c = p.data.current;
    const tracks = new Map<number, number>();
    for (const t of p.data.trackinfo) {
      const r = RawTrack.safeParse(t);
      const n = r.success ? r.data.track_num : null;
      if (r.success && typeof n === "number" && Number.isInteger(n) && n > 0 && n < 10_000) tracks.set(n, r.data.track_id);
    }
    const album = c.album_id;
    return { key: `${c.type === "album" ? "a" : "t"}${c.id}`, ...(c.type === "track" && typeof album === "number" && Number.isSafeInteger(album) && album > 0 ? { albumKey: `a${album}` } : {}), tracks };
  } catch { return null; }
}

/** The track Bandcamp's own player is on: a track page's own, or an album page's current row through the release's numbers. */
export function playingTrackOf(doc: Document, page: TralbumPage): string | null {
  if (page.key.startsWith("t")) return page.key;
  try {
    const m = TRACK_NUM.exec(doc.querySelector(PLAYING_ROW)?.getAttribute("rel") ?? "");
    const id = m ? page.tracks.get(Number(m[1])) : undefined;
    return id ? `t${id}` : null;
  } catch { return null; }
}

const TRACK_ROW = "table#track_table tr.track_row_view[rel]";
/** An album page's track rows (2026-11-17): each row's track id through the release's own numbers, and the row's title line
    (`td.title-col .title`, the title link and the time) to draw beside. Rows the release does not number are skipped. */
export function trackTitleCells(doc: Document, page: TralbumPage): Array<{ trackId: number; title: HTMLElement }> {
  try {
    return [...doc.querySelectorAll<HTMLElement>(TRACK_ROW)].flatMap((row) => {
      const m = TRACK_NUM.exec(row.getAttribute("rel") ?? "");
      const id = m ? page.tracks.get(Number(m[1])) : undefined;
      const title = row.querySelector<HTMLElement>("td.title-col .title");
      return id && title ? [{ trackId: id, title }] : [];
    });
  } catch { return []; }
}

/** 017's takeover (BP-1, named in its spec): the grid's own cards in a new order, the same nodes moved, nothing else touched.
    Cards not in the grid are ignored. The returned restore puts every child of the grid back exactly where it was. */
export function reorderGrid(grid: HTMLElement, lis: readonly HTMLElement[]): () => void {
  const original = [...grid.children];
  // The moved cards take the slots the cards held, in the new order; every other child keeps its place.
  const moving = new Set(lis.filter((li) => li.parentElement === grid));
  const queue = lis.filter((li) => moving.has(li));
  for (const el of original.map((el) => (moving.has(el as HTMLElement) ? queue.shift()! : el))) grid.appendChild(el);
  return () => { for (const el of original) if (el.parentElement === grid) grid.appendChild(el); };
}

/** 033: the scene filter's hidden cards stay in the grid, hidden in place and marked as Bandpass's, so `gridCards` and the
    featured releases' reading still see them (`hidden` passes over the mark). Only the grid's own cards; each restored as it was. */
const OURS_HIDDEN = "data-bandpass-hidden";
export function hideGridCards(grid: HTMLElement, lis: readonly HTMLElement[]): () => void {
  const was = lis.filter((li) => li.parentElement === grid && !li.hasAttribute(OURS_HIDDEN)).map((li) => [li, li.style.display] as const);
  for (const [li] of was) { li.setAttribute(OURS_HIDDEN, ""); li.style.display = "none"; }
  return () => { for (const [li, d] of was) { li.removeAttribute(OURS_HIDDEN); li.style.display = d; if (li.getAttribute("style") === "") li.removeAttribute("style"); } };
}

/** 017: jQuery lazyload walks the grid in its first order and stops at the first card below the fold (research/band), so a
    card moved up waits for its art forever. Bandpass swaps in the pending source of the given cards' lazy images itself
    as they near the viewport (500 px, lazyload's own threshold), from Bandcamp's image host only. Returns a stop. */
export function loadPendingArt(lis: readonly HTMLElement[], IO: typeof IntersectionObserver | undefined = globalThis.IntersectionObserver): () => void {
  const pending = lis.flatMap((li) => [...li.querySelectorAll<HTMLImageElement>("img.lazy[data-original]")].filter((img) => img.getAttribute("src") !== img.getAttribute("data-original")));
  if (!pending.length || !IO) return () => undefined;
  const io = new IO((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      const img = e.target as HTMLImageElement; io.unobserve(img);
      const u = img.getAttribute("data-original") ?? "";
      if (/^https:\/\/f\d+\.bcbits\.com\/img\//.test(u)) { img.setAttribute("src", u); img.style.display = "inline"; }
    }
  }, { rootMargin: "500px" });
  for (const img of pending) io.observe(img);
  return () => io.disconnect();
}
