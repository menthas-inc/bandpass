// The person's own tracks marked on an album page's track list (2026-11-17, the person's ask): Bandcamp says "You own
// this" on a track's own page only, so an album with one bought track looks unbought. The kit's owned glyph, in ink,
// after the track's title, in a closed shadow root per row; named "You own this" on its host.
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { IconOwned } from "@kit/Glyphs/Glyphs";
import { BP } from "@kit/theme";
import { trackTitleCells, type TralbumPage } from "../host/bandpage";

export const OWNED_HOST_SELECTOR = '[data-bandpass="owned-mark"]';

/** Marks the rows of the tracks `owned` answers for; idempotent. Returns the cleanup that takes every mark away. */
export function markOwnedRows(doc: Document, page: TralbumPage, owned: (key: string) => boolean): () => void {
  const roots: Array<{ unmount(): void }> = [];
  for (const { trackId, title } of trackTitleCells(doc, page)) {
    if (!owned(`t${trackId}`) || title.querySelector(OWNED_HOST_SELECTOR)) continue;
    try {
      const host = doc.createElement("span");
      host.setAttribute("data-bandpass", "owned-mark");
      host.setAttribute("role", "img"); host.setAttribute("aria-label", "You own this"); host.setAttribute("title", "You own this");
      host.style.cssText = `display:inline-flex;align-items:center;vertical-align:middle;margin:0 6px;color:${BP.ink}`;
      const link = title.querySelector(":scope > a");
      if (link) link.after(host); else title.prepend(host);
      const root = createRoot(host.attachShadow({ mode: "closed" }));
      flushSync(() => root.render(createElement(IconOwned, { size: 12 }))); roots.push(root);
    } catch { /* never the page's problem */ }
  }
  return () => { for (const r of roots.splice(0)) { try { r.unmount(); } catch { /* gone */ } } for (const h of doc.querySelectorAll(OWNED_HOST_SELECTOR)) h.remove(); };
}
