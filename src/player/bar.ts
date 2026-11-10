// The bar's host: fixed at the bottom, its own shadow root, a Bandpass spacer at the
// end of the page body so the last story stays reachable (never a change to
// Bandcamp's own layout), the rail told to keep clear, and the drawers' focus
// handled here because the kit only draws them.
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { HOST_CONTAINER_WIDTH, HOST_STORY_COLUMN_WIDTH, pageBody, storyColumn } from "../host/feed";
import { registerFonts } from "../fonts";
import type { Current, PlayerCommand, PlayerView } from "../messages";
import { albumOf, drawerRow, renderBar, type Drawer } from "./PlayerView";

export const BAR_HOST_SELECTOR = '[data-bandpass="player"]';
/** The bar's shadow root is closed (security review 2026-09-14 evening): a page script cannot reach its buttons. This seam is for tests. */
const shadows = new WeakMap<HTMLElement, ShadowRoot>();
export function barShadow(host: HTMLElement): ShadowRoot | undefined { return shadows.get(host); }
export const SPACER_SELECTOR = '[data-bandpass="bar-spacer"]';
export const BAR_HEIGHT = 104;
/** The bar is a fifth wider than the story column and centred on it (2026-09-08, the person: a full-width bar put the controls too far apart). */
export const BAR_WIDTH_FACTOR = 1.2;
/** The volume column snapped to the bar's right (2026-09-09): the bar grows by this much rather than squeezing its controls. */
export const VOLUME_COLUMN_WIDTH = 44;
const Z_INDEX = "2147483000";
export const TITLE_MARK = "\u25B6 ";

export interface BarDeps {
  getURL?: (p: string) => string;
  onCommand(c: PlayerCommand): void;
  onWishlist(kind: "track" | "release"): void;
  onFollow(): void;
  /** `amount` when the person chose one in the picker (2026-09-14); the minimum otherwise. */
  onCart(kind: "track" | "release", trackId?: number, amount?: number): void;
  /** "Buy at the minimum" off: a cart press opens the picker first (2026-09-14). */
  askPrice?(): boolean;
  inCart(kind: "track" | "release", trackId?: number): boolean;
  cartPrice(kind: "track" | "release", trackId?: number): { amount: number; currency: string } | null;
  /** The person owns this key (`t<id>`, `a<id>`): the bar and the album drawer mark it (tweak 2026-10-14). */
  owned?(key: string): boolean;
  onOpen(kind: "track" | "release"): void;
  /** The drawer opened or closed (2026-09-14): the wiring expands the current album ahead of the run while the album drawer is open. */
  onDrawerChange?(d: Drawer): void;
  /** A track of the drawer's album in the person's wishlist, and the toggle for one (2026-09-14: Bandcamp keeps a track under its own key). */
  trackWishlisted?(trackId: number): boolean;
  onWishlistTrack?(trackId: number): void;
  wishlisted(): boolean;
  /** Null when the artist is unknown: no follow control. */
  following(): boolean | null;
  hasLink(kind: "track" | "release"): boolean;
  /** False: no Album pill and no album drawer. Default true; every page keeps it on since 2026-09-14 (the bars alike). */
  albumDrawer?: boolean;
  /** Which events count as the person's; default `isTrusted`. A press that is not theirs never follows, wishlists or adds to the cart (SEC-1). Injectable for tests. */
  trusted?(e: Event): boolean;
  /** The album a single track belongs to, once the wiring has it (2026-09-09); null until then. */
  album?(c: Current): Current | null;
  /** The album drawer was opened: the wiring loads a single track's album. */
  onAlbumOpen?(): void;
  /** A track pressed in a single track's album drawer: play it in the album. */
  onPlayIn?(trackId: number): void;
  /** The column the bar centres on when the page is not the feed (005: the grid's centre at the feed's column width); null falls back to the feed's measurement. */
  column?(): { left: number; width: number } | null;
}
export interface BarHandle {
  render(view: PlayerView): void; setWishlistPending(on: boolean): void; setFollowPending(on: boolean): void; setCartPending(p: "release" | number | null): void; setDrawer(d: Drawer): void; /** Which drawer is open now (2026-09-14). */ drawer(): Drawer; unmount(): void; mounted(): boolean;
  /** A press outside the bar closes a drawer; a play that follows within three seconds calls this to bring it back (fix 2026-09-10: pressing play on a card must not lose the player's state). */
  restoreDrawer(): void;
  /** The digit shortcut (2026-11-10): press the row that draws n in the open drawer; false when nothing was played. */
  playRow(n: number): boolean;
}
/** How long after an outside press a play may still restore the drawer it closed. */
const RESTORE_WINDOW_MS = 3_000;

export function mountBar(doc: Document, deps: BarDeps): BarHandle {
  let host: HTMLElement | null = null;
  let spacer: HTMLElement | null = null;
  let root: Root | null = null;
  let removeFonts: () => void = () => undefined;
  let drawer: Drawer = "none";
  let wishlistPending = false;
  /** The open price picker, tied to the current it opened for: a change of track closes it, so an amount chosen for one is never posted against the next (UX review 2026-09-14 evening). */
  let picking: { kind: "track" | "release"; trackId?: number; amount: number; min: number; currency: string; label?: string; forKey: string; forTrack: number } | null = null;
  // Set in the capture phase before any handler, cleared in the bubble phase after them; never a microtask (see cards.ts).
  const trusted = deps.trusted ?? ((e: Event) => e.isTrusted);
  let lastTrusted = false;
  const guard = <A extends unknown[]>(fn: ((...a: A) => void) | undefined) => (...a: A) => { if (lastTrusted) fn?.(...a); };
  const onWishlist = guard(deps.onWishlist.bind(deps)); const onFollow = guard(deps.onFollow.bind(deps)); const onCartPress = guard(deps.onCart.bind(deps));
  const onWishlistTrack = deps.onWishlistTrack ? guard(deps.onWishlistTrack.bind(deps)) : undefined;
  let followPending = false;
  let cartPending: "release" | number | null = null;
  let announce = "";
  let lastTrack = -1;
  let view: PlayerView | null = null;
  let titleObserver: MutationObserver | null = null;

  // The audio lives in an offscreen document, so Chrome shows no playing icon on the tab; the title carries one while we play (tweak 2026-09-09).
  // Always strip first so the mark never stacks, and a host rename while playing is re-marked by the observer.
  const markTitle = () => {
    try {
      const bare = doc.title.startsWith(TITLE_MARK) ? doc.title.slice(TITLE_MARK.length) : doc.title;
      const next = host && view?.playing ? TITLE_MARK + bare : bare;
      if (doc.title !== next) doc.title = next;
    } catch { /* fine */ }
  };
  const watchTitle = () => {
    if (titleObserver || typeof MutationObserver === "undefined") return;
    const el = doc.querySelector("title"); if (!el) return;
    titleObserver = new MutationObserver(markTitle);
    titleObserver.observe(el, { childList: true, characterData: true, subtree: true });
  };

  const paint = (sync = true) => {
    if (!root || !view) return;
    try {
      const run = () => root!.render(renderBar(view!, {
        drawer, wishlisted: deps.wishlisted(), wishlistPending, following: deps.following(), followPending, announce,
        onCart: (kind, trackId) => {
          if (!lastTrusted) return;
          const c = view!.current;
          // Already in the cart, or the setting off: post as before; the wiring answers with its note.
          if (!c || !deps.askPrice?.() || deps.inCart(kind, trackId)) { onCartPress(kind, trackId); return; }
          const p = deps.cartPrice(kind, trackId); if (!p) return;
          const tracks = albumOf(c, deps.album?.(c) ?? null).release.tracks;
          picking = { kind, ...(trackId !== undefined ? { trackId } : {}), amount: p.amount, min: p.amount, currency: p.currency, ...(kind === "track" ? { label: tracks.find((t) => t.trackId === trackId)?.title } : {}), forKey: c.storyKey, forTrack: c.trackId };
          paint();
        },
        pricePicker: picking ? { amount: picking.amount, min: picking.min, currency: picking.currency, label: picking.label, onChange: (amount: number) => { if (picking) picking = { ...picking, amount }; paint(); }, onCancel: () => { picking = null; paint(); }, onConfirm: () => { const p = picking; picking = null; paint(); if (p) onCartPress(p.kind, p.trackId, p.amount); } } : null,
        inCart: deps.inCart, cartPrice: deps.cartPrice, cartPending, ...(deps.owned ? { owned: deps.owned } : {}),
        hasTrackLink: deps.hasLink("track"), hasReleaseLink: deps.hasLink("release"), albumDrawer: deps.albumDrawer !== false,
        album: view!.current ? deps.album?.(view!.current) ?? null : null, onPlayIn: (id) => deps.onPlayIn?.(id),
        onCommand: deps.onCommand,
        onDrawer: (d) => { const opening = d !== "none"; const wasOpen = drawer !== "none"; if (opening) opener = d; drawer = d; closedByPress = null; paint(); if (opening) focusDrawer(); else if (wasOpen) focusPill(); if (d === "album") deps.onAlbumOpen?.(); deps.onDrawerChange?.(d); },
        onWishlist, onFollow, onOpen: deps.onOpen, trackWishlisted: deps.trackWishlisted, onWishlistTrack,
      }));
      // Position ticks arrive four times a second: those render on Preact's own schedule; changes that focus or announce render at once.
      if (sync) flushSync(run); else run();
    } catch { /* the page keeps working */ }
  };
  let opener: "queue" | "album" | null = null;
  // Focus goes to the drawer region itself (its first button would be Clear); back to the pill that opened it.
  const focusDrawer = () => { try { (host?.shadowRoot?.querySelector("#bp-drawer") as HTMLElement | null)?.focus(); } catch { /* fine */ } };
  const focusPill = () => {
    try {
      const pills = Array.from(host?.shadowRoot?.querySelectorAll<HTMLElement>("button[aria-controls='bp-drawer']") ?? []);
      const want = opener === "album" ? pills.find((b) => /^Albm/.test(b.textContent ?? "")) : opener === "queue" ? pills.find((b) => /^Que/.test(b.textContent ?? "")) : undefined;
      (want ?? pills[0] ?? (host?.shadowRoot?.querySelector("[aria-label='Pause'],[aria-label='Play']") as HTMLElement | null))?.focus();
    } catch { /* fine */ }
  };
  const onKey = (e: Event) => {
    if ((e as KeyboardEvent).key === "Escape" && drawer !== "none") { e.stopPropagation(); drawer = "none"; closedByPress = null; paint(); focusPill(); deps.onDrawerChange?.("none"); }
  };
  // A press anywhere outside the bar closes an open drawer (the grids sit under it, 005 AC-5).
  let closedByPress: { drawer: Drawer; at: number } | null = null;
  const onOutside = (e: Event) => {
    if (drawer === "none" || !host) return;
    const path = typeof e.composedPath === "function" ? e.composedPath() : [];
    if (path.includes(host)) return;
    closedByPress = { drawer, at: Date.now() };
    drawer = "none"; paint(false); deps.onDrawerChange?.("none");
  };

  /** Under the cards: the measured story column, or the design's geometry when the page cannot be measured; clamped to the viewport. */
  const placeBar = (el: HTMLElement) => {
    const viewport = window.innerWidth || 0;
    const col = deps.column?.() ?? storyColumn(doc) ?? { left: Math.max(0, (viewport - HOST_CONTAINER_WIDTH) / 2), width: HOST_STORY_COLUMN_WIDTH };
    // The bar proper is centred on the column; the volume column is added to its right (2026-09-09), so the left edge stays put.
    const base = Math.round(col.width * BAR_WIDTH_FACTOR);
    const width = base + VOLUME_COLUMN_WIDTH;
    const left = Math.max(0, Math.min(Math.floor(col.left + col.width / 2 - base / 2), Math.max(0, viewport - width)));
    el.style.left = `${left}px`;
    el.style.width = `${width}px`;
  };
  const replace = () => { if (host) placeBar(host); };

  const attach = () => {
    if (host) return;
    for (const stale of doc.querySelectorAll(`${BAR_HOST_SELECTOR}, ${SPACER_SELECTOR}`)) stale.remove();
    const el = doc.createElement("div");
    el.setAttribute("data-bandpass", "player");
    Object.assign(el.style, { position: "fixed", bottom: "0px", zIndex: Z_INDEX });
    placeBar(el);
    const shadow = el.attachShadow({ mode: "closed" });
    shadows.set(el, shadow);
    shadow.addEventListener("keydown", onKey);
    shadow.addEventListener("click", (e) => { lastTrusted = trusted(e); }, true);
    shadow.addEventListener("click", () => { lastTrusted = false; }, false);
    doc.addEventListener("pointerdown", onOutside, true);
    root = createRoot(shadow);
    host = el;
    removeFonts = registerFonts(doc, deps.getURL ?? ((p) => p));
    doc.body.append(el);
    window.addEventListener("resize", replace);
    const sp = doc.createElement("div");
    sp.setAttribute("data-bandpass", "bar-spacer");
    sp.setAttribute("aria-hidden", "true");
    Object.assign(sp.style, { height: `${BAR_HEIGHT}px`, width: "100%", pointerEvents: "none" });
    (pageBody(doc) ?? doc.body).append(sp);
    spacer = sp;
    try { window.dispatchEvent(new Event("resize")); } catch { /* rail re-places on resize */ }
    watchTitle();
  };

  return {
    render(v) {
      view = v;
      if (picking && (v.current?.storyKey !== picking.forKey || v.current.trackId !== picking.forTrack)) picking = null;
      if (!v.current) { this.unmount(); return; }
      attach();
      const changed = v.current.trackId !== lastTrack;
      if (changed) { lastTrack = v.current.trackId; announce = `Now playing ${v.current.title} by ${v.current.artist}`; }
      paint(changed);
      markTitle();
    },
    setWishlistPending(on) { wishlistPending = on; paint(); },
    setFollowPending(on) { followPending = on; paint(); },
    setCartPending(p) { cartPending = p; paint(); },
    setDrawer(d) { if (!host) return; const opening = d !== "none"; if (opening) opener = d; drawer = d; closedByPress = null; paint(); if (opening) focusDrawer(); if (d === "album") deps.onAlbumOpen?.(); deps.onDrawerChange?.(d); },
    drawer: () => drawer,
    restoreDrawer() {
      const c = closedByPress; closedByPress = null;
      if (!c || !host || drawer !== "none" || Date.now() - c.at > RESTORE_WINDOW_MS) return;
      drawer = c.drawer; paint(false);
    },
    playRow(n) {
      if (!host || !view) return false;
      const r = drawerRow(view, { drawer, albumDrawer: deps.albumDrawer !== false, album: view.current ? deps.album?.(view.current) ?? null : null }, n);
      if (!r) return false;
      if ("playIn" in r) deps.onPlayIn?.(r.playIn); else deps.onCommand(r.command);
      return true;
    },
    unmount() {
      try { root?.unmount(); } catch { /* stale */ }
      root = null; host?.remove(); host = null; spacer?.remove(); spacer = null;
      titleObserver?.disconnect(); titleObserver = null; markTitle();
      window.removeEventListener("resize", replace);
      doc.removeEventListener("pointerdown", onOutside, true);
      removeFonts(); removeFonts = () => undefined; drawer = "none"; lastTrack = -1;
      try { window.dispatchEvent(new Event("resize")); } catch { /* fine */ }
    },
    mounted: () => host !== null,
  };
}
