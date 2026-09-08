// The rail's fixed host in the left gutter, at the geometry the presence badge
// had: one shadow root on body, first in tab order, bounded to the viewport, and
// not mounted at all under the breakpoint (003 AC-1). Nothing here throws to the page.
import { createElement, type ComponentType } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { registerFonts } from "../fonts";
import { HOST_CONTAINER_TOP_FALLBACK, HOST_CONTAINER_WIDTH, hostContainerTop } from "../host/feed";

export const RAIL_HOST_SELECTOR = '[data-bandpass="rail"]';
/** The rail's width, `--rail-w` in the design system's styles.css (274 since 2026-09-08; was 216, then 238). */
export const RAIL_WIDTH = 274;
/** `--rail-pad` in the design system: the rail's distance from the viewport edge. */
const RAIL_LEFT = 8;
/** The gutter must hold the rail plus its inset on each side of the centered host block. */
export const MIN_VIEWPORT = HOST_CONTAINER_WIDTH + 2 * (RAIL_LEFT + RAIL_WIDTH);
const GUTTER_QUERY = `(min-width: ${MIN_VIEWPORT}px)`;
const Z_INDEX = "2147482000"; // below the player bar's reserved 2147483000
const BOTTOM_GAP = 16;
/** The player bar's height while it is mounted (004); the rail's bottom keeps clear of it. */
const BAR_SELECTOR = '[data-bandpass="player"]';
const BAR_HEIGHT = 104;

const roots = new WeakMap<Element, Root>();

export interface RailHandle {
  /** Re-render from the current props. */
  refresh(): void;
  unmount(): void;
  /** True while the host is in the page (viewport wide enough). */
  mounted(): boolean;
}

function debug(message: string): void {
  if (import.meta.env.DEV) console.debug(`[bandpass] ${message}`);
}

function removeExisting(doc: Document): void {
  for (const host of doc.querySelectorAll(RAIL_HOST_SELECTOR)) {
    try { roots.get(host)?.unmount(); } catch { /* stale root */ }
    roots.delete(host);
    host.remove();
  }
}

const noop: RailHandle = { refresh: () => undefined, unmount: () => undefined, mounted: () => false };

/** Mounts `Component` with `props()` in the gutter; `props` is read on every refresh. */
export function mountRail<P extends object>(doc: Document, Component: ComponentType<P>, props: () => P, getURL: (p: string) => string = (p) => p): RailHandle {
  let host: HTMLElement | null = null;
  let removeFonts: () => void = () => undefined;
  let mql: MediaQueryList | null = null;
  const onChange = (e: { matches: boolean }) => { if (e.matches) attach(); else detach(); };

  const render = () => {
    const root = host && roots.get(host);
    if (root) flushSync(() => root.render(createElement(Component, props())));
  };

  const attach = () => {
    if (host) return;
    removeExisting(doc);
    const el = doc.createElement("div");
    el.setAttribute("data-bandpass", "rail");
    Object.assign(el.style, { position: "fixed", left: `${RAIL_LEFT}px`, width: `${RAIL_WIDTH}px`, display: "flex", zIndex: Z_INDEX });
    place(el);
    const root = createRoot(el.attachShadow({ mode: "open" }));
    roots.set(el, root);
    host = el;
    removeFonts = registerFonts(doc, getURL);
    render();
    // First in tab order: the rail sits visually first, so it comes first in the document too.
    doc.body.prepend(el);
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(replace);
  };

  // The anchor moves after document_idle (the menubar settles) and with the window; measure again.
  const place = (el: HTMLElement) => {
    const measured = hostContainerTop(doc);
    const top = measured !== null && measured > 0 ? measured : HOST_CONTAINER_TOP_FALLBACK;
    el.style.top = `${top}px`;
    const bar = doc.querySelector(BAR_SELECTOR) ? BAR_HEIGHT : 0;
    el.style.maxHeight = `calc(100vh - ${top + BOTTOM_GAP + bar}px)`;
  };
  const replace = () => { if (host) place(host); };

  const detach = () => {
    if (!host) return;
    try { roots.get(host)?.unmount(); } catch { /* stale root */ }
    roots.delete(host);
    host.remove();
    host = null;
    removeFonts();
    removeFonts = () => undefined;
  };

  try {
    removeExisting(doc);
    mql = typeof globalThis.matchMedia === "function" ? globalThis.matchMedia(GUTTER_QUERY) : null;
    if (mql) mql.addEventListener("change", onChange);
    window.addEventListener("resize", replace);
    if (!mql || mql.matches) attach();
  } catch (e) {
    debug(`rail not mounted: ${(e as Error).name}`);
    try { mql?.removeEventListener("change", onChange); detach(); removeExisting(doc); } catch { /* nothing left */ }
    return noop;
  }

  return {
    refresh: () => { try { render(); } catch (e) { debug(`rail render failed: ${(e as Error).name}`); } },
    unmount: () => { try { mql?.removeEventListener("change", onChange); window.removeEventListener("resize", replace); detach(); } catch (e) { debug(`rail unmount failed: ${(e as Error).name}`); } },
    mounted: () => host !== null,
  };
}
