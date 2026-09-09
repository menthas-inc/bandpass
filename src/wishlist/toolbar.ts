// The wishlist/collection toolbar (005 D1, AC-12): one shadow host inserted before
// Bandcamp's owner row (search included) or, absent that, before the first grid, the
// active grid's width, centred. Renders WishlistToolbar plus the grid's one polite
// live region. Mounting pattern copied from src/player/bar.ts (a fixed shadow host,
// fonts registered while mounted) and src/marks/artMarks.ts (stale-host cleanup).
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { WishlistToolbar } from "@kit/WishlistToolbar/WishlistToolbar";
import { registerFonts } from "../fonts";

export const TOOLBAR_HOST_SELECTOR = '[data-bandpass="wl-toolbar"]';
/** The design's own fallback when the grid cannot be measured (005 impl-spec). */
const FALLBACK_WIDTH = 1256;
/** How long an announcement stays before it clears, so the same text can be announced again (AC-12). */
const ANNOUNCE_CLEAR_MS = 5_000;

export interface ToolbarProps {
  items: number;
  trackCount: number;
  playing: boolean;
  playingIndex?: number;
  playingOf?: number;
  loadedFor?: number;
  /** A paused run from this grid: the button reads "Resume". */
  resumable?: boolean;
  onPlayAll(): void;
}
export interface ToolbarHandle { refresh(): void; announce(text: string): void; unmount(): void; mounted(): boolean }

function measureWidth(container: HTMLElement): number {
  const list = container.querySelector<HTMLElement>("div.grid.active ol.collection-grid") ?? container.querySelector<HTMLElement>("ol.collection-grid");
  const w = list?.getBoundingClientRect().width ?? 0;
  return w > 0 ? Math.round(w) : FALLBACK_WIDTH;
}

export function mountToolbar(doc: Document, container: HTMLElement, props: () => ToolbarProps, getURL?: (p: string) => string): ToolbarHandle {
  for (const stale of container.querySelectorAll(TOOLBAR_HOST_SELECTOR)) stale.remove();

  const host = doc.createElement("div");
  host.setAttribute("data-bandpass", "wl-toolbar");
  const owner = container.querySelector<HTMLElement>("#owner-controls");
  const grid = container.querySelector<HTMLElement>("div.grid");
  const anchor = owner ?? grid;
  if (anchor) anchor.before(host); else container.prepend(host);

  const shadow = host.attachShadow({ mode: "open" });
  const root: Root = createRoot(shadow);
  const removeFonts = registerFonts(doc, getURL ?? ((p) => p));

  let stopped = false;
  let liveRegion = "";
  let clearTimer: ReturnType<typeof setTimeout> | null = null;

  const place = () => {
    host.style.width = `${measureWidth(container)}px`;
    host.style.margin = "0 auto";
  };
  const paint = () => {
    if (stopped) return;
    try { flushSync(() => root.render(createElement(WishlistToolbar, { ...props(), liveRegion }))); } catch { /* the page keeps working */ }
  };
  const onResize = () => place();

  place();
  paint();
  window.addEventListener("resize", onResize);

  return {
    refresh() { place(); paint(); },
    announce(text) {
      liveRegion = text;
      paint();
      if (clearTimer) clearTimeout(clearTimer);
      clearTimer = setTimeout(() => { clearTimer = null; liveRegion = ""; if (!stopped) paint(); }, ANNOUNCE_CLEAR_MS);
    },
    unmount() {
      stopped = true;
      try { root.unmount(); } catch { /* stale */ }
      host.remove();
      removeFonts();
      window.removeEventListener("resize", onResize);
      if (clearTimer) { clearTimeout(clearTimer); clearTimer = null; }
    },
    mounted: () => host.isConnected,
  };
}
