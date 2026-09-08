// A paper curtain over the page while Rebuild drives Bandcamp's loader: the page
// scrolls itself to load cards, and the jitter is not something to watch. Fixed,
// below the rail, above everything of Bandcamp's; removed the moment the list is
// back in place. Tokens only; no stylesheet in the light DOM.
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { BP } from "@kit/theme";
import { IconMark } from "@kit/Glyphs/Glyphs";

export const CURTAIN_HOST_SELECTOR = '[data-bandpass="curtain"]';
const Z_INDEX = "2147481000"; // under the rail's 2147482000

export interface CurtainHandle { update(text: string): void; hide(): void }

function view(text: string, onCancel: () => void) {
  return createElement(
    "div",
    { role: "status", "aria-live": "polite", style: { position: "fixed", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", background: BP.paper, opacity: 0.96, fontFamily: BP.ui, color: BP.ink } },
    createElement(
      "div",
      { style: { display: "flex", flexDirection: "column", alignItems: "center", gap: 14, padding: "28px 32px", background: BP.ground, borderTop: `3px solid ${BP.ochre}`, border: `1px solid ${BP.hairline}`, borderTopWidth: 3, borderTopColor: BP.ochre } },
      createElement(IconMark, { size: 22 }),
      createElement("span", { style: { font: `400 15px/1.4 ${BP.ui}` } }, text),
      createElement("span", { style: { font: `400 12px/1.4 ${BP.ui}`, color: BP.muted } }, "Bandcamp is loading the cards; the page scrolls on its own."),
      createElement("button", { type: "button", onClick: onCancel, style: { font: `500 12px/1 ${BP.ui}`, color: BP.ink, background: "transparent", border: `1px solid ${BP.hairline}`, padding: "8px 12px", minHeight: 36, cursor: "pointer" } }, "Cancel"),
    ),
  );
}

export function showCurtain(doc: Document, text: string, onCancel: () => void): CurtainHandle {
  for (const stale of doc.querySelectorAll(CURTAIN_HOST_SELECTOR)) stale.remove();
  const host = doc.createElement("div");
  host.setAttribute("data-bandpass", "curtain");
  Object.assign(host.style, { position: "fixed", inset: "0px", zIndex: Z_INDEX });
  let root: Root | null = null;
  try {
    root = createRoot(host.attachShadow({ mode: "open" }));
    flushSync(() => root!.render(view(text, onCancel)));
    doc.body.append(host);
  } catch { /* no curtain; the rebuild still runs */ }
  return {
    update(t) { try { if (root) flushSync(() => root!.render(view(t, onCancel))); } catch { /* keep going */ } },
    hide() { try { root?.unmount(); } catch { /* stale */ } host.remove(); },
  };
}
