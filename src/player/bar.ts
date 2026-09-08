// The bar's host: fixed at the bottom, its own shadow root, a Bandpass spacer at the
// end of the page body so the last story stays reachable (never a change to
// Bandcamp's own layout), the rail told to keep clear, and the drawers' focus
// handled here because the kit only draws them.
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { pageBody } from "../host/feed";
import { registerFonts } from "../fonts";
import type { PlayerCommand, PlayerView } from "../messages";
import { renderBar, type Drawer } from "./PlayerView";

export const BAR_HOST_SELECTOR = '[data-bandpass="player"]';
export const SPACER_SELECTOR = '[data-bandpass="bar-spacer"]';
export const BAR_HEIGHT = 104;
const Z_INDEX = "2147483000";

export interface BarDeps {
  getURL?: (p: string) => string;
  onCommand(c: PlayerCommand): void;
  onWishlist(kind: "track" | "release"): void;
  onOpen(kind: "track" | "release"): void;
  onQueueAll(): void;
  wishlisted(): boolean;
  hasLink(kind: "track" | "release"): boolean;
}
export interface BarHandle { render(view: PlayerView): void; setWishlistPending(on: boolean): void; unmount(): void; mounted(): boolean }

export function mountBar(doc: Document, deps: BarDeps): BarHandle {
  let host: HTMLElement | null = null;
  let spacer: HTMLElement | null = null;
  let root: Root | null = null;
  let removeFonts: () => void = () => undefined;
  let drawer: Drawer = "none";
  let wishlistPending = false;
  let announce = "";
  let lastTrack = -1;
  let view: PlayerView | null = null;

  const paint = () => {
    if (!root || !view) return;
    try {
      flushSync(() => root!.render(renderBar(view!, {
        drawer, wishlisted: deps.wishlisted(), wishlistPending, announce,
        hasTrackLink: deps.hasLink("track"), hasReleaseLink: deps.hasLink("release"),
        onCommand: deps.onCommand,
        onDrawer: (d) => { const opening = d !== "none"; const wasOpen = drawer !== "none"; drawer = d; paint(); if (opening) focusDrawer(); else if (wasOpen) focusPill(); },
        onWishlist: deps.onWishlist, onOpen: deps.onOpen, onQueueAll: deps.onQueueAll,
      })));
    } catch { /* the page keeps working */ }
  };
  const focusDrawer = () => { try { (host?.shadowRoot?.querySelector("#bp-drawer button") as HTMLElement | null)?.focus(); } catch { /* fine */ } };
  const focusPill = () => { try { (host?.shadowRoot?.querySelector("button[aria-controls='bp-drawer']") as HTMLElement | null)?.focus(); } catch { /* fine */ } };
  const onKey = (e: Event) => {
    if ((e as KeyboardEvent).key === "Escape" && drawer !== "none") { e.stopPropagation(); drawer = "none"; paint(); focusPill(); }
  };

  const attach = () => {
    if (host) return;
    for (const stale of doc.querySelectorAll(`${BAR_HOST_SELECTOR}, ${SPACER_SELECTOR}`)) stale.remove();
    const el = doc.createElement("div");
    el.setAttribute("data-bandpass", "player");
    Object.assign(el.style, { position: "fixed", left: "0px", right: "0px", bottom: "0px", zIndex: Z_INDEX });
    const shadow = el.attachShadow({ mode: "open" });
    shadow.addEventListener("keydown", onKey);
    root = createRoot(shadow);
    host = el;
    removeFonts = registerFonts(doc, deps.getURL ?? ((p) => p));
    doc.body.append(el);
    const sp = doc.createElement("div");
    sp.setAttribute("data-bandpass", "bar-spacer");
    sp.setAttribute("aria-hidden", "true");
    Object.assign(sp.style, { height: `${BAR_HEIGHT}px`, width: "100%", pointerEvents: "none" });
    (pageBody(doc) ?? doc.body).append(sp);
    spacer = sp;
    try { window.dispatchEvent(new Event("resize")); } catch { /* rail re-places on resize */ }
  };

  return {
    render(v) {
      view = v;
      if (!v.current) { this.unmount(); return; }
      attach();
      if (v.current.trackId !== lastTrack) { lastTrack = v.current.trackId; announce = `Now playing ${v.current.title} by ${v.current.artist}`; }
      if (drawer === "queue" && v.queue.length === 0) drawer = "none";
      paint();
    },
    setWishlistPending(on) { wishlistPending = on; paint(); },
    unmount() {
      try { root?.unmount(); } catch { /* stale */ }
      root = null; host?.remove(); host = null; spacer?.remove(); spacer = null;
      removeFonts(); removeFonts = () => undefined; drawer = "none"; lastTrack = -1;
      try { window.dispatchEvent(new Event("resize")); } catch { /* fine */ }
    },
    mounted: () => host !== null,
  };
}
