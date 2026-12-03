// Bandpass's grid in Bandcamp's place (013 AC-11 to AC-14). The named takeover: Bandcamp's
// `#collection-items` (its grid and its "view all" button) is hidden by one inline style while
// Bandpass's grid stands, and given back exactly. The grid is one shadow root at the head of the
// collection tab's inner block: Bandcamp's own card anatomy from the kit, each card handed to the
// fan page's card machinery as a GridCard whose extras and art slots are ours. Every string from
// the read reaches the page through the kit's text nodes (SEC-1); art only by its numeric id.
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { CollectionCard, CollectionFrame } from "@kit/Collection/Collection";
import { firstHostCardLink, hideHostCollection, hostGridWidth, type CollectionParts, type GridCard } from "../host/fanpage";
import { buyNowUrl, releaseUrl } from "../host/fan";
import { artUrl } from "../messages";
import type { CollectionItem } from "./store";
import { ownShadow } from "../player/shortcuts";

export type StandInItem = CollectionItem;
export const STAND_IN_SELECTOR = '[data-bandpass="fc-grid"]';
const shadows = new WeakMap<HTMLElement, ShadowRoot>();
/** The grid's closed root, for tests and for nothing on the page. */
export function standInShadow(host: HTMLElement): ShadowRoot | undefined { return shadows.get(host); }

export interface StandInDeps {
  doc: Document;
  parts: CollectionParts;
  owned(key: string): boolean;
  wishlisted(key: string): boolean;
  /** The art's press; the caller checks the event is the person's. */
  onPlay(card: GridCard, e: Event): void;
  onWishlist(card: GridCard, e: Event): void;
  onShowHost(e: Event): void;
  onMore(e: Event): void;
  /** Where focus goes when Bandcamp's grid comes back with no card to land on: the row's chosen order. */
  focusFallback?(): void;
  /** 026: the region's name on a wishlist; the collection's when absent. */
  label?: string;
}
export interface StandIn {
  /** `focus`: "head" when the person swapped the grids, "end" when the last "Show more" went, else none. */
  show(items: StandInItem[], o: { moreLabel: string | null; heading: string; focus?: "head" | "end" }): void;
  /** Repaints the cards' own state (owned, wishlisted) without changing what is shown. */
  repaint(): void;
  hide(o: { focus: boolean }): void;
  cards(): GridCard[];
  /** The block, for the player bar's column while Bandcamp's grid is hidden. */
  box(): HTMLElement | null;
  shadow(): ShadowRoot;
  unmount(): void;
}

export function mountStandIn(d: StandInDeps): StandIn {
  let host: HTMLElement | null = null;
  let root: Root | null = null;
  let shadowRoot: ShadowRoot | null = null;
  let shown: StandInItem[] = [];
  let more: string | null = null;
  let cards: GridCard[] = [];
  let head: HTMLElement | null = null;
  let end: HTMLElement | null = null;
  let heading = "";
  /** Bandcamp's grid width, measured while it is still laid out (live pass: five columns need its 1,256 px). */
  let gridWidth = 0;
  /** One detached state holder per item: the fan page's wiring reads and writes the wishlist state on it as it does on Bandcamp's own control. */
  const holders = new Map<string, HTMLElement>();
  // Seeded from the caller once; after that the holder is the state, written by this card's control and by the bar's heart alike.
  const holder = (key: string) => { let h = holders.get(key); if (!h) { h = d.doc.createElement("span"); h.classList.toggle("wishlisted", d.wishlisted(key)); holders.set(key, h); watch.observe(h, { attributes: true, attributeFilter: ["class"] }); } return h; };
  const isWished = (key: string) => holder(key).classList.contains("wishlisted");
  let repaintTimer: ReturnType<typeof setTimeout> | null = null;
  const watch = new MutationObserver(() => { if (repaintTimer) return; repaintTimer = setTimeout(() => { repaintTimer = null; if (host) render(); }, 0); });
  const byKey = new Map<string, GridCard>();

  const ensure = () => {
    if (host && shadowRoot && root) return;
    host = d.doc.createElement("div");
    host.setAttribute("data-bandpass", "fc-grid");
    shadowRoot = host.attachShadow({ mode: "closed" }); ownShadow(host, shadowRoot);
    shadows.set(host, shadowRoot);
    root = createRoot(shadowRoot);
    d.parts.inner.insertBefore(host, d.parts.before ?? d.parts.items);
  };

  const render = () => {
    if (!root || !shadowRoot) return;
    const children = shown.map((i) => {
      const own = d.owned(i.key);
      const url = releaseUrl(i.url);
      const buy = own ? undefined : buyNowUrl(url);
      return createElement("div", { key: i.key, "data-key": i.key, style: { display: "contents" } }, createElement(CollectionCard, {
        title: i.title, playLabel: `Play ${i.title} by ${i.artist}, ${i.type === "a" ? "album" : "track"}`, artUrl: artUrl(i.artId, 16), ...(url ? { itemUrl: url } : {}), ...(buy ? { buyUrl: buy } : {}), owned: own, wishlisted: isWished(i.key),
        onPlay: (e: Event) => { const c = byKey.get(i.key); if (c) d.onPlay(c, e); },
        onWishlist: (e: Event) => { const c = byKey.get(i.key); if (c) d.onWishlist(c, e); },
      }));
    });
    try {
      flushSync(() => root!.render(createElement(CollectionFrame, { heading, ...(d.label ? { label: d.label } : {}), ...(gridWidth > 0 ? { gridWidth } : {}), onShowHost: d.onShowHost, ...(more ? { onMore: d.onMore, moreLabel: more } : {}), headRef: (el: HTMLElement | null) => { head = el; }, endRef: (el: HTMLElement | null) => { end = el; } }, ...children)));
    } catch { /* the page keeps working */ }
    // The cards as the fan page's machinery takes them: the slots are ours, the state holder is detached.
    byKey.clear();
    cards = [];
    for (const i of shown) {
      const li = shadowRoot.querySelector<HTMLElement>(`[data-key="${i.key}"] > *`);
      const art = li?.querySelector<HTMLElement>('[data-slot="art"]') ?? null;
      const details = li?.querySelector<HTMLElement>('[data-slot="extras"]') ?? null;
      if (!li || !art || !details) continue;
      const collect = holder(i.key);
      if (collect.classList.contains("purchased") !== d.owned(i.key)) collect.classList.toggle("purchased", d.owned(i.key));
      const card: GridCard = {
        li, key: i.key, type: i.type, tralbumId: i.id, bandId: i.bandId, art, storyType: "wl", fanId: 0, fanName: "", fanImage: null,
        supportedBy: null, supportedByHeader: null, playButton: null, featuredTrackId: i.featuredTrackId, collect, collectList: null,
        itemUrl: releaseUrl(i.url) ?? null, title: i.title, artist: i.artist, artId: i.artId,
        playAnchor: art, details, tagline: null, actions: null, collectedByHeader: null, alsoLink: null,
        purchasableAttr: i.purchasable, ownedAttr: d.owned(i.key), supportersFromLine: i.supporters >= 0 ? i.supporters : null, artistLine: null,
      };
      byKey.set(i.key, card);
      cards.push(card);
    }
  };

  return {
    show(items, o) {
      ensure();
      shown = items;
      more = o.moreLabel;
      heading = o.heading;
      const w = hostGridWidth(d.parts);
      if (w > 0) gridWidth = w;
      hideHostCollection(d.parts, true);
      render();
      try { if (o.focus === "head") head?.focus(); else if (o.focus === "end") end?.focus(); } catch { /* fine */ }
    },
    repaint() { if (host) render(); },
    hide(o) {
      try { root?.unmount(); } catch { /* stale */ }
      host?.remove();
      host = null; root = null; shadowRoot = null; cards = []; byKey.clear(); shown = [];
      hideHostCollection(d.parts, false);
      if (o.focus) { try { const link = firstHostCardLink(d.parts); if (link) link.focus(); else d.focusFallback?.(); } catch { /* fine */ } }
    },
    cards: () => cards,
    box: () => host,
    shadow: () => { ensure(); return shadowRoot!; },
    unmount() { this.hide({ focus: false }); watch.disconnect(); if (repaintTimer) clearTimeout(repaintTimer); holders.clear(); },
  };
}
