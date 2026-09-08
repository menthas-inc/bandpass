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
  onFollow(): void;
  onOpen(kind: "track" | "release"): void;
  onQueueAll(): void;
  wishlisted(): boolean;
  /** Null when the artist is unknown: no follow control. */
  following(): boolean | null;
  hasLink(kind: "track" | "release"): boolean;
}
export interface BarHandle { render(view: PlayerView): void; setWishlistPending(on: boolean): void; setFollowPending(on: boolean): void; setDrawer(d: Drawer): void; unmount(): void; mounted(): boolean }

export function mountBar(doc: Document, deps: BarDeps): BarHandle {
  let host: HTMLElement | null = null;
  let spacer: HTMLElement | null = null;
  let root: Root | null = null;
  let removeFonts: () => void = () => undefined;
  let drawer: Drawer = "none";
  let wishlistPending = false;
  let followPending = false;
  let announce = "";
  let lastTrack = -1;
  let view: PlayerView | null = null;

  const paint = (sync = true) => {
    if (!root || !view) return;
    try {
      const run = () => root!.render(renderBar(view!, {
        drawer, wishlisted: deps.wishlisted(), wishlistPending, following: deps.following(), followPending, announce,
        hasTrackLink: deps.hasLink("track"), hasReleaseLink: deps.hasLink("release"),
        onCommand: deps.onCommand,
        onDrawer: (d) => { const opening = d !== "none"; const wasOpen = drawer !== "none"; if (opening) opener = d; drawer = d; paint(); if (opening) focusDrawer(); else if (wasOpen) focusPill(); },
        onWishlist: deps.onWishlist, onFollow: deps.onFollow, onOpen: deps.onOpen, onQueueAll: deps.onQueueAll,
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
      const want = opener === "album" ? pills.find((b) => /Album/.test(b.textContent ?? "")) : opener === "queue" ? pills.find((b) => /Queue/.test(b.textContent ?? "")) : undefined;
      (want ?? pills[0] ?? (host?.shadowRoot?.querySelector("[aria-label='Pause'],[aria-label='Play']") as HTMLElement | null))?.focus();
    } catch { /* fine */ }
  };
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
      const changed = v.current.trackId !== lastTrack;
      if (changed) { lastTrack = v.current.trackId; announce = `Now playing ${v.current.title} by ${v.current.artist}`; }
      const emptied = drawer === "queue" && v.queue.length === 0;
      if (emptied) drawer = "none";
      paint(changed || emptied);
      if (emptied) focusPill();
    },
    setWishlistPending(on) { wishlistPending = on; paint(); },
    setFollowPending(on) { followPending = on; paint(); },
    setDrawer(d) { if (!host) return; const opening = d !== "none"; if (opening) opener = d; drawer = d; paint(); if (opening) focusDrawer(); },
    unmount() {
      try { root?.unmount(); } catch { /* stale */ }
      root = null; host?.remove(); host = null; spacer?.remove(); spacer = null;
      removeFonts(); removeFonts = () => undefined; drawer = "none"; lastTrack = -1;
      try { window.dispatchEvent(new Event("resize")); } catch { /* fine */ }
    },
    mounted: () => host !== null,
  };
}
