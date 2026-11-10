// The rail's fixed host in the left gutter, at the geometry the presence badge
// had: one shadow root on body, first in tab order, bounded to the viewport, and
// not mounted at all under the breakpoint (003 AC-1). Nothing here throws to the page.
import { createElement, type ComponentType } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { registerFonts } from "../fonts";
import { HOST_CONTAINER_TOP_FALLBACK, HOST_CONTAINER_WIDTH, hostContainerTop } from "../host/feed";
import { ownShadow } from "../player/shortcuts";

const shadows = new WeakMap<HTMLElement, ShadowRoot>();
/** The rail's closed root, for tests and for nothing on the page (module scope is ours alone). */
export function railShadow(host: HTMLElement): ShadowRoot | undefined { return shadows.get(host); }

export const RAIL_HOST_SELECTOR = '[data-bandpass="rail"]';
/** The rail's width, `--rail-w` in the design system's styles.css (274 since 2026-09-08; was 216, then 238). */
export const RAIL_WIDTH = 274;
/** The narrower floor (2026-09-08): the kit's original 216 px rail where the gutter cannot hold 274. */
export const RAIL_WIDTH_NARROW = 216;
/** `--rail-pad` in the design system: the rail's distance from the viewport edge. */
const RAIL_LEFT = 8;
/** The gutter must hold the rail plus its inset on each side of the centered host block. */
export const MIN_VIEWPORT = HOST_CONTAINER_WIDTH + 2 * (RAIL_LEFT + RAIL_WIDTH);
export const MIN_VIEWPORT_NARROW = HOST_CONTAINER_WIDTH + 2 * (RAIL_LEFT + RAIL_WIDTH_NARROW);
const GUTTER_QUERY = `(min-width: ${MIN_VIEWPORT}px)`;
const NARROW_QUERY = `(min-width: ${MIN_VIEWPORT_NARROW}px)`;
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

/** Mounts `Component` with `props(width)` in the gutter; `props` is read on every refresh, with the width the gutter allows. */
export function mountRail<P extends object>(doc: Document, Component: ComponentType<P>, props: (width: number) => P, getURL: (p: string) => string = (p) => p): RailHandle {
  let host: HTMLElement | null = null;
  let removeFonts: () => void = () => undefined;
  let wide: MediaQueryList | null = null;
  let narrow: MediaQueryList | null = null;
  let width = RAIL_WIDTH;
  /** 274 when the gutter holds it, 216 when it holds only that, 0 when neither. */
  const allowed = () => (!wide || wide.matches ? RAIL_WIDTH : narrow?.matches ? RAIL_WIDTH_NARROW : 0);
  const onChange = () => {
    const w = allowed();
    if (!w) { detach(); return; }
    width = w;
    if (!host) attach();
    else { host.style.width = `${w}px`; render(); }
  };

  const render = () => {
    const root = host && roots.get(host);
    if (root) flushSync(() => root.render(createElement(Component, props(width))));
  };

  const attach = () => {
    if (host) return;
    removeExisting(doc);
    const el = doc.createElement("div");
    el.setAttribute("data-bandpass", "rail");
    Object.assign(el.style, { position: "fixed", left: `${RAIL_LEFT}px`, width: `${width}px`, display: "flex", zIndex: Z_INDEX });
    place(el);
    // Closed: a page script cannot read the graph's counts or the score off the rail (security review 2026-09-10); the tests read it through `railShadow`.
    const shadow = el.attachShadow({ mode: "closed" }); ownShadow(el, shadow);
    shadows.set(el, shadow);
    const root = createRoot(shadow);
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

  const unlisten = () => { wide?.removeEventListener("change", onChange); narrow?.removeEventListener("change", onChange); };
  try {
    removeExisting(doc);
    if (typeof globalThis.matchMedia === "function") { wide = globalThis.matchMedia(GUTTER_QUERY); narrow = globalThis.matchMedia(NARROW_QUERY); }
    wide?.addEventListener("change", onChange);
    narrow?.addEventListener("change", onChange);
    window.addEventListener("resize", replace);
    const w = allowed();
    if (w) { width = w; attach(); }
  } catch (e) {
    debug(`rail not mounted: ${(e as Error).name}`);
    try { unlisten(); detach(); removeExisting(doc); } catch { /* nothing left */ }
    return noop;
  }

  return {
    refresh: () => { try { render(); } catch (e) { debug(`rail render failed: ${(e as Error).name}`); } },
    unmount: () => { try { unlisten(); window.removeEventListener("resize", replace); detach(); } catch (e) { debug(`rail unmount failed: ${(e as Error).name}`); } },
    mounted: () => host !== null,
  };
}
