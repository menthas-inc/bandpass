// Mounts the badge in its own shadow root on body, at the rail's geometry, and
// never lets an exception reach the page (BP-1). Idempotent: one host per document.
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { Badge } from "./Badge";

export const BADGE_HOST_SELECTOR = '[data-bandpass="badge"]';
const GUTTER_QUERY = "(min-width: 1250px)";
const RAIL_LEFT = 8;
const RAIL_TOP_FALLBACK = 166;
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
    roots.get(host)?.unmount();
    roots.delete(host);
    host.remove();
  }
}

function railTop(doc: Document): number {
  const rect = doc.querySelector("#dash-container")?.getBoundingClientRect();
  return rect && rect.top > 0 ? Math.round(rect.top) : RAIL_TOP_FALLBACK;
}

const noop = Object.assign(() => undefined, { refresh: () => undefined, unmount: () => undefined }) as BadgeHandle;

export function mountBadge(doc: Document, getCount: () => number): BadgeHandle {
  try {
    removeExisting(doc);
    let count = getCount();

    const host = doc.createElement("div");
    host.setAttribute("data-bandpass", "badge");
    Object.assign(host.style, {
      position: "fixed",
      left: `${RAIL_LEFT}px`,
      top: `${railTop(doc)}px`,
      width: "216px",
      zIndex: Z_INDEX,
    });
    const shadow = host.attachShadow({ mode: "open" });
    const root = createRoot(shadow);
    roots.set(host, root);
    const render = () => flushSync(() => root.render(createElement(Badge, { stories: count })));
    render();
    doc.body.append(host);

    const mql = typeof globalThis.matchMedia === "function" ? globalThis.matchMedia(GUTTER_QUERY) : null;
    const applyWidth = (matches: boolean) => { host.hidden = !matches; };
    const onChange = (e: { matches: boolean }) => applyWidth(e.matches);
    if (mql) { applyWidth(mql.matches); mql.addEventListener("change", onChange); }

    const unmount = () => {
      try {
        mql?.removeEventListener("change", onChange);
        roots.get(host)?.unmount();
        roots.delete(host);
        host.remove();
      } catch (e) { debug(`unmount failed: ${(e as Error).message}`); }
    };
    const handle = Object.assign(unmount, {
      unmount,
      refresh: () => {
        try { count = getCount(); render(); } catch (e) { debug(`refresh failed: ${(e as Error).message}`); }
      },
    }) as BadgeHandle;
    return handle;
  } catch (e) {
    debug(`badge not mounted: ${(e as Error).message}`);
    removeExisting(doc);
    return noop;
  }
}
