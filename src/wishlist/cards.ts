// Per-card treatment on the wishlist/collection grids (005 D2): an extras host in
// place of the featured-track tagline (WishlistExtras) and an art host over the art
// (StoryBadge, NowPlayingCover), mounted only for cards near the viewport. Pattern
// copied from src/marks/artMarks.ts (per-card roots keyed by an element, hosts
// carrying data-bandpass, foreign-host cleanup, unmount when the li is gone) and
// src/player/queueControl.ts (a scan the caller drives).
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { WishlistExtras } from "@kit/WishlistExtras/WishlistExtras";
import { ArtPlay, HeardChip, NowPlayingCover, StoryBadge } from "@kit/FeedMarks/FeedMarks";
import { extrasAnchor, treatCard, type GridCard } from "../host/fanpage";
import { ownShadow } from "../player/shortcuts";
import type { LikeCards } from "../recommend/likeOn";

export const EXTRAS_HOST_SELECTOR = '[data-bandpass="wl-extras"]';
export const ART_HOST_SELECTOR = '[data-bandpass="wl-art"]';

const CAPPED_NOTE = "Tracks load when played";
/** The chip's name groups its digits as the chip draws them. */
const grouped = (n: number) => n.toLocaleString("en-US");
const FAILED_NOTE = "Could not load the tracks";

export type CartState = "idle" | "pending" | "incart" | "owned" | "preorder" | "unpurchasable";

export interface CardView {
  tracks: Array<{ id: number; n: number; title: string; duration: number; price?: number; /** 011: Bandcamp streams no audio for it. */ streamable?: false }>;
  trackCount?: number;
  price?: number;
  currency?: string;
  setPrice?: boolean;
  loading: boolean;
  status: "idle" | "loading" | "loaded" | "capped" | "failed";
  cartState: CartState;
  trackStates: Record<string, "idle" | "pending" | "incart" | "none">;
  /** Bandcamp's collectors list under the card is open: the chip's `aria-expanded`. */
  collectorsOpen?: boolean;
  /** The host's colours on a page whose ground is not the kit's paper (007). */
  palette?: { ink: string; muted: string; rule: string; passband: string; passbandSoft: string };
  /** A line under the list: why the tracks are still loading (the queue's state), when the caller knows (007). */
  note?: string;
  cartError?: string;
  playingTrackId?: number;
  cover?: { playing: boolean } | null;
  /** 011: the person has heard this release (the heard record holds the card's key). */
  heard?: boolean;
  /** 011: the art's own play control, named this ("Play <title>"), where the host draws none (the band page). */
  playLabel?: string;
  supporters: number | null;
  /** 013: the chip opens nothing (Bandpass's own card: no collectors line to forward to); it is a named image instead of a button. */
  chipInert?: boolean;
  /** 013: how many fans the person follows bought it, once its buyer list is known; drawn inside the supporters chip. */
  following?: number;
  artist: string;
  artistUrl: string | null;
  label?: string;
  albumTitle: string;
}

export interface CardsDeps {
  doc: Document;
  container: HTMLElement;
  cards(): GridCard[];
  view(card: GridCard): CardView;
  /** Injectable for tests; default: an IntersectionObserver with rootMargin "200%" marks
      near, and a second with rootMargin "400%" whose exit marks far. */
  near?(li: HTMLElement): "near" | "far" | "gone";
  onPlayTrack(card: GridCard, trackId: number): void;
  /** `amount` when the person chose one in the picker (2026-09-14); the minimum otherwise. */
  onBuyTrack(card: GridCard, trackId: number, amount?: number): void;
  onAddToCart(card: GridCard, amount?: number): void;
  /** "Buy at the minimum" off: the cards' cart controls open the picker first (2026-09-14). */
  askPrice?(): boolean;
  onCover(card: GridCard): void;
  onChip(card: GridCard): void;
  /** Which events count as the person's; default `isTrusted`. Injectable for tests (review 2026-09-09, SEC-1). */
  trusted?(e: Event): boolean;
  /** How a card is treated while mounted (inline styles on and off); default the fan page's `treatCard` (007 B1). */
  treat?(card: GridCard, on: boolean): void;
  /** Where the extras host goes; default before the tagline's top-level holder in the details block (007 B1). */
  mountPoint?(card: GridCard): { parent: HTMLElement; before: Element | null } | null;
  getURL?(p: string): string;
  /** 027 AC-4, A7: More like this on a card: the list's address (none while Like this is off: Recommendations off, or not connected to the Bandpass server) and the press that writes its record. Absent, no card draws it. */
  like?: Pick<LikeCards, "href" | "press">;
  coarse?: boolean;
  /** 011: the card is narrower than the grids' (the band page's 168 px cards): the extras draw their narrow variant. */
  narrow?(card: GridCard): boolean;
  /** 011: closed shadow roots (the band page); `cardShadow` reaches them for tests. */
  closed?: boolean;
  /** 011: where the art host goes and over which box, when the art sits inside a host link (the band page): the card, beside the link. Default: inside `card.art`, over all of it. */
  artPlace?(card: GridCard): { parent: HTMLElement; box(): { left: number; top: number; width: number; height: number } | null } | null;
}

const shadows = new WeakMap<HTMLElement, ShadowRoot>();
/** A card host's root, open or closed, for tests and for nothing on the page (011). */
export function cardShadow(host: HTMLElement): ShadowRoot | undefined { return shadows.get(host); }

export interface CardsHandle { scan(): void; refresh(card?: GridCard): void; mountedCount(): number; stop(): void }

interface Entry {
  card: GridCard;
  /** 011: the card is hovered or holds focus: the art's play control is drawn. */
  revealed: boolean;
  /** 011: the card is narrow, measured once at mount (a layout read per repaint cost every card on every refresh). */
  narrow: boolean;
  unlisten: () => void;
  extrasHost: HTMLElement;
  extrasRoot: Root;
  artHost: HTMLElement | null;
  artRoot: Root | null;
}

/** The default proximity tracker: two IntersectionObservers over whatever cards are
    handed to `observe`, so `near(li)` is a cheap synchronous lookup. */
function createDefaultNear(onChange: () => void) {
  const state = new Map<Element, "near" | "far">();
  // Every classification change asks for one rescan, so cards mount as the person scrolls to them and not only when something else repaints.
  const observedNear = typeof IntersectionObserver === "function" ? new IntersectionObserver((entries) => {
    let changed = false;
    for (const e of entries) if (e.isIntersecting && state.get(e.target) !== "near") { state.set(e.target, "near"); changed = true; }
    if (changed) onChange();
  }, { rootMargin: "200%" }) : null;
  const observedFar = typeof IntersectionObserver === "function" ? new IntersectionObserver((entries) => {
    let changed = false;
    for (const e of entries) if (!e.isIntersecting && state.get(e.target) !== "far") { state.set(e.target, "far"); changed = true; }
    if (changed) onChange();
  }, { rootMargin: "400%" }) : null;
  const observed = new WeakSet<Element>();
  return {
    near(li: HTMLElement): "near" | "far" | "gone" {
      if (!li.isConnected) return "gone";
      if (!observed.has(li)) {
        observed.add(li);
        observedNear?.observe(li);
        observedFar?.observe(li);
        return "far";
      }
      return state.get(li) ?? "far";
    },
    stop() {
      observedNear?.disconnect();
      observedFar?.disconnect();
      state.clear();
    },
  };
}

export function startCards(deps: CardsDeps): CardsHandle {
  const doc = deps.doc;
  const roots = new Map<HTMLElement, Entry>();
  let stopped = false;
  // A capture listener on each host records whether the click now running is the person's; the
  // component's handlers act only then, so a synthetic click from the page world cannot spend (SEC-1).
  const trusted = deps.trusted ?? ((e: Event) => e.isTrusted);
  let lastTrusted = false;
  // Set in the capture phase before any handler, cleared in the bubble phase after them. Never a
  // microtask: in a browser microtasks run between listeners, which would clear it before the handler.
  const watchTrust = (host: HTMLElement) => {
    host.addEventListener("click", (e) => { lastTrusted = trusted(e); }, true);
    host.addEventListener("click", () => { lastTrusted = false; }, false);
  };
  const guard = <A extends unknown[]>(fn: (...a: A) => void) => (...a: A) => { if (lastTrusted) fn(...a); };
  const guarded = { onPlayTrack: guard(deps.onPlayTrack.bind(deps)), onBuyTrack: guard(deps.onBuyTrack.bind(deps)), onAddToCart: guard(deps.onAddToCart.bind(deps)), onCover: guard(deps.onCover.bind(deps)), onChip: guard(deps.onChip.bind(deps)) };
  let scanTimer: ReturnType<typeof setTimeout> | null = null;
  const scheduleScan = () => { if (stopped || scanTimer) return; scanTimer = setTimeout(() => { scanTimer = null; if (!stopped) scan(); }, 0); };
  const internal = deps.near ? null : createDefaultNear(scheduleScan);
  const nearOf = deps.near ?? ((li: HTMLElement) => internal!.near(li));

  const paintExtras = (entry: Entry) => {
    const v = deps.view(entry.card);
    const props = {
      artist: v.artist,
      artistUrl: typeof v.artistUrl === "string" && v.artistUrl.startsWith("https://") ? v.artistUrl : undefined,
      label: v.label,
      tracks: v.tracks,
      trackCount: v.trackCount,
      currency: v.currency,
      price: v.price,
      cartState: v.cartState,
      trackStates: v.trackStates,
      playingTrackId: v.playingTrackId,
      loading: v.status === "loading",
      albumTitle: v.albumTitle,
      cartError: v.cartError,
      note: v.status === "capped" ? CAPPED_NOTE : v.status === "failed" ? FAILED_NOTE : v.note,
      palette: v.palette,
      coarse: deps.coarse,
      narrow: entry.narrow,
      onPlayTrack: (t: { id?: number | string }) => guarded.onPlayTrack(entry.card, Number(t.id)),
      askPrice: deps.askPrice?.() ?? false, setPrice: v.setPrice ?? false,
      onBuyTrack: (t: { id?: number | string }, amount?: number) => guarded.onBuyTrack(entry.card, Number(t.id), amount),
      onAddToCart: (amount?: number) => guarded.onAddToCart(entry.card, amount),
      likeHref: deps.like?.href(deps.doc, entry.card.key), onLikePress: () => { deps.like?.press({ key: entry.card.key, bandId: entry.card.bandId }); },
    };
    try { flushSync(() => entry.extrasRoot.render(createElement(WishlistExtras, props))); } catch { /* the page keeps working */ }
  };

  const placeArt = (entry: Entry) => {
    const place = entry.artHost ? deps.artPlace?.(entry.card) : null;
    const b = place?.box();
    if (!entry.artHost || !b) return;
    Object.assign(entry.artHost.style, { inset: "", left: `${b.left}px`, top: `${b.top}px`, width: `${b.width}px`, height: `${b.height}px` });
  };
  const paintArt = (entry: Entry) => {
    if (!entry.artRoot) return;
    placeArt(entry);
    const v = deps.view(entry.card);
    const children: Array<ReturnType<typeof createElement>> = [];
    if (v.supporters !== null) {
      // Keyed (live pass 2026-10-14): the row's children come and go (the play control gives way to the cover); unkeyed, preact
      // patched the cover into the play control's node, which still held the press's focus state, and the cover stayed on "Play".
      children.push(createElement(
        "div",
        // An inert chip takes no presses: the art under it plays (UX review, 013).
        { key: "supporters", style: { pointerEvents: v.chipInert ? "none" : "auto" } },
        createElement(StoryBadge, v.chipInert ? {
          supporters: v.supporters, corner: "top-right",
          // 013: StoryBadge counts the slice past the first, so one more than the followed buyers draws "+N you follow".
          ...(v.following ? { following: v.following + 1, label: "you follow", compact: true } : {}),
          name: v.following ? `${grouped(v.supporters)} supporters, ${grouped(v.following)} you follow` : `${grouped(v.supporters)} supporters`,
        } : {
          supporters: v.supporters,
          // 011: the top row's left end is the heard chip's on every surface; the supporters chip takes the right.
          corner: "top-right",
          onClick: () => guarded.onChip(entry.card),
          label: `${v.supporters} supporters, show collectors`,
          expanded: Boolean(v.collectorsOpen),
        }),
      ));
    }
    if (v.heard) {
      children.push(createElement("div", { key: "heard", style: { position: "absolute", top: "0px", left: "0px", display: "flex", zIndex: 1 } }, createElement(HeardChip, { inline: true })));
    }
    // Where the card draws its own play control (the band page) it is the one control: it stays at the bottom left while the
    // card plays and turns into pause (the person, 2026-10-14), so the centred cover is not drawn. Never unmounted between the
    // two (live pass: swapping it for the cover while it held focus left the root one render behind).
    if (v.playLabel) {
      children.push(createElement(ArtPlay, { key: "play", label: v.cover ? (v.cover.playing ? "Pause" : v.playLabel) : v.playLabel, ...(v.cover ? { playing: v.cover.playing } : {}), revealed: Boolean(deps.coarse || entry.revealed), onClick: () => guarded.onCover(entry.card) }));
    }
    if (v.cover && !v.playLabel) {
      children.push(createElement(
        "div",
        { key: "cover", style: { pointerEvents: "auto", position: "absolute", inset: 0 } },
        createElement(NowPlayingCover, {
          playing: v.cover.playing,
          onClick: () => guarded.onCover(entry.card),
          label: v.cover.playing ? "Pause" : "Play",
        }),
      ));
    }
    try {
      flushSync(() => entry.artRoot!.render(createElement(
        "div",
        { style: { position: "relative", width: "100%", height: "100%", pointerEvents: "none" } },
        ...children,
      )));
    } catch { /* the page keeps working */ }
  };

  const mount = (card: GridCard) => {
    (deps.treat ?? treatCard)(card, true);

    const extrasHost = doc.createElement("div");
    extrasHost.setAttribute("data-bandpass", "wl-extras");
    // Above a host overlay that stretches over the card (discover's stretch link), so the wheel and the presses reach the list (007).
    Object.assign(extrasHost.style, { position: "relative", zIndex: "2" });
    watchTrust(extrasHost);
    const mode: ShadowRootMode = deps.closed ? "closed" : "open";
    const extrasShadow = extrasHost.attachShadow({ mode }); ownShadow(extrasHost, extrasShadow);
    shadows.set(extrasHost, extrasShadow);
    const extrasRoot = createRoot(extrasShadow);
    const point = deps.mountPoint ? deps.mountPoint(card) : null;
    if (point) point.parent.insertBefore(extrasHost, point.before);
    else { const anchor = extrasAnchor(card); if (anchor) anchor.before(extrasHost); else card.details.prepend(extrasHost); }

    let artHost: HTMLElement | null = null;
    let artRoot: Root | null = null;
    if (card.art) {
      artHost = doc.createElement("div");
      artHost.setAttribute("data-bandpass", "wl-art");
      watchTrust(artHost);
      Object.assign(artHost.style, { position: "absolute", inset: "0px", zIndex: "2", pointerEvents: "none" });
      const artShadow = artHost.attachShadow({ mode }); ownShadow(artHost, artShadow);
      shadows.set(artHost, artShadow);
      artRoot = createRoot(artShadow);
      const place = deps.artPlace?.(card);
      if (place) place.parent.append(artHost); else card.art.append(artHost);
    }

    let narrow = false;
    try { narrow = deps.narrow?.(card) ?? false; } catch { /* wide */ }
    const entry: Entry = { card, extrasHost, extrasRoot, artHost, artRoot, revealed: false, unlisten: () => undefined, narrow };
    // 011: hover or focus within the card draws the art's play control; listened only where a card has one.
    if (deps.view(card).playLabel) {
      const reveal = (on: boolean) => () => { if (entry.revealed !== on) { entry.revealed = on; paintArt(entry); } };
      const enter = reveal(true); const leave = reveal(false);
      const blur = (e: FocusEvent) => { if (!card.li.contains(e.relatedTarget as Node | null)) leave(); };
      card.li.addEventListener("mouseenter", enter); card.li.addEventListener("mouseleave", leave);
      card.li.addEventListener("focusin", enter); card.li.addEventListener("focusout", blur);
      entry.unlisten = () => { card.li.removeEventListener("mouseenter", enter); card.li.removeEventListener("mouseleave", leave); card.li.removeEventListener("focusin", enter); card.li.removeEventListener("focusout", blur); };
    }
    roots.set(card.li, entry);
    paintExtras(entry);
    paintArt(entry);
  };

  const unmount = (li: HTMLElement) => {
    const entry = roots.get(li);
    if (!entry) return;
    try { entry.unlisten(); } catch { /* stale */ }
    try { entry.extrasRoot.unmount(); } catch { /* stale */ }
    try { entry.artRoot?.unmount(); } catch { /* stale */ }
    entry.extrasHost.remove();
    entry.artHost?.remove();
    roots.delete(li);
    (deps.treat ?? treatCard)(entry.card, false);
  };

  const scan = () => {
    if (stopped) return;
    try {
      const ownExtras = new Set(Array.from(roots.values(), (r) => r.extrasHost));
      const ownArt = new Set(Array.from(roots.values(), (r) => r.artHost).filter((h): h is HTMLElement => h !== null));
      for (const h of deps.container.querySelectorAll<HTMLElement>(EXTRAS_HOST_SELECTOR)) if (!ownExtras.has(h)) h.remove();
      for (const h of deps.container.querySelectorAll<HTMLElement>(ART_HOST_SELECTOR)) if (!ownArt.has(h)) h.remove();

      for (const li of Array.from(roots.keys())) if (!li.isConnected) unmount(li);

      const cards = deps.cards();
      const seen = new Set<HTMLElement>();
      for (const card of cards) {
        seen.add(card.li);
        const state = nearOf(card.li);
        const mounted = roots.has(card.li);
        if (state === "gone") { if (mounted) unmount(card.li); continue; }
        if (state === "near") { if (!mounted) mount(card); }
        else if (mounted) unmount(card.li);
      }
      for (const li of Array.from(roots.keys())) if (!seen.has(li)) unmount(li);
    } catch { /* never reaches the page */ }
  };

  const refresh = (card?: GridCard) => {
    if (card) {
      const entry = roots.get(card.li);
      if (!entry) return;
      entry.card = card;
      paintExtras(entry);
      paintArt(entry);
      return;
    }
    for (const entry of roots.values()) { paintExtras(entry); paintArt(entry); }
  };

  return {
    scan,
    refresh,
    mountedCount: () => roots.size,
    stop() {
      stopped = true;
      if (scanTimer) { clearTimeout(scanTimer); scanTimer = null; }
      for (const li of Array.from(roots.keys())) unmount(li);
      internal?.stop();
      for (const h of deps.container.querySelectorAll<HTMLElement>(`${EXTRAS_HOST_SELECTOR}, ${ART_HOST_SELECTOR}`)) h.remove();
    },
  };
}
