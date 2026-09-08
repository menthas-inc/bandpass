// Mounts the badge in its own shadow root on body, at the rail's geometry, and
// never lets an exception reach the page (BP-1). Idempotent: one host per document.
// Below the breakpoint the badge is not mounted at all (AC-1).
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { registerFonts } from "../fonts";
import { HOST_CONTAINER_TOP_FALLBACK, HOST_CONTAINER_WIDTH, hostContainerTop } from "../host/feed";
import { Badge, RAIL_WIDTH } from "./Badge";

export const BADGE_HOST_SELECTOR = '[data-bandpass="badge"]';
/** `--rail-pad` in the design system: the rail's distance from the viewport edge. */
const RAIL_LEFT = 8;
/** The gutter must hold the rail plus its inset on each side of the centered host block. */
export const MIN_VIEWPORT = HOST_CONTAINER_WIDTH + 2 * (RAIL_LEFT + RAIL_WIDTH);
const GUTTER_QUERY = `(min-width: ${MIN_VIEWPORT}px)`;
const Z_INDEX = "2147482000"; // below the player bar's reserved 2147483000

const roots = new WeakMap<Element, Root>();

export interface BadgeHandle {
  (): void;
  refresh(): void;
  unmount(): void;
}

function debug(message: string): void {
  if (import.meta.env.DEV) console.debug(`[bandpass] ${message}`);
}

function removeExisting(doc: Document): void {
  for (const host of doc.querySelectorAll(BADGE_HOST_SELECTOR)) {
    try { roots.get(host)?.unmount(); } catch { /* stale root */ }
    roots.delete(host);
    host.remove();
  }
}

const noop = Object.assign(() => undefined, { refresh: () => undefined, unmount: () => undefined }) as BadgeHandle;

export function mountBadge(doc: Document, getCount: () => number, getURL: (p: string) => string = (p) => p): BadgeHandle {
  let host: HTMLElement | null = null;
  let removeFonts: () => void = () => undefined;
  let mql: MediaQueryList | null = null;
  const onChange = (e: { matches: boolean }) => { if (e.matches) attach(); else detach(); };

  let count = 0;
  const render = () => {
    const root = host && roots.get(host);
    if (root) flushSync(() => root.render(createElement(Badge, { stories: count })));
  };

  const attach = () => {
    if (host) return;
    removeExisting(doc);
    count = getCount();
    const el = doc.createElement("div");
    el.setAttribute("data-bandpass", "badge");
    const top = hostContainerTop(doc);
    Object.assign(el.style, {
      position: "fixed",
      left: `${RAIL_LEFT}px`,
      top: `${top !== null && top > 0 ? top : HOST_CONTAINER_TOP_FALLBACK}px`,
      width: `${RAIL_WIDTH}px`,
      zIndex: Z_INDEX,
    });
    const root = createRoot(el.attachShadow({ mode: "open" }));
    roots.set(el, root);
    host = el;
    removeFonts = registerFonts(doc, getURL);
    render();
    doc.body.append(el);
  };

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
    count = getCount();
    mql = typeof globalThis.matchMedia === "function" ? globalThis.matchMedia(GUTTER_QUERY) : null;
    if (mql) mql.addEventListener("change", onChange);
    if (!mql || mql.matches) attach();
  } catch (e) {
    debug(`badge not mounted: ${(e as Error).message}`);
    try { mql?.removeEventListener("change", onChange); detach(); removeExisting(doc); } catch { /* nothing left to clean */ }
    return noop;
  }

  const unmount = () => {
    try { mql?.removeEventListener("change", onChange); detach(); } catch (e) { debug(`unmount failed: ${(e as Error).message}`); }
  };
  return Object.assign(unmount, {
    unmount,
    refresh: () => {
      try { count = getCount(); render(); } catch (e) { debug(`refresh failed: ${(e as Error).message}`); }
    },
  }) as BadgeHandle;
}
