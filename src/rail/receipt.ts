// The receipt above the story list: one host, one node, inserted before the list
// and aligned with the story innards (the sidebar is 50 px). Progress, receipt and
// notes all render here so nothing swaps in the slot (003 AC-11).
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { FeedReceipt, type FeedReceiptProps } from "@kit/FeedMarks/FeedMarks";

export const RECEIPT_HOST_SELECTOR = '[data-bandpass="receipt"]';
const SIDEBAR_WIDTH = 50;
const WIDTH = 595;

export interface ReceiptHandle {
  /** Renders the receipt, or hides the host when null. */
  render(props: FeedReceiptProps | null): void;
  scrollIntoView(): void;
  unmount(): void;
}

export function mountReceipt(doc: Document, list: HTMLOListElement): ReceiptHandle {
  for (const stale of doc.querySelectorAll(RECEIPT_HOST_SELECTOR)) stale.remove();
  const host = doc.createElement("div");
  host.setAttribute("data-bandpass", "receipt");
  Object.assign(host.style, { display: "none", boxSizing: "border-box", width: `${WIDTH}px`, margin: `0 0 12px ${SIDEBAR_WIDTH}px` });
  let root: Root | null = null;
  try {
    root = createRoot(host.attachShadow({ mode: "open" }));
    list.parentElement?.insertBefore(host, list);
  } catch { /* no receipt; the rail still works */ }
  return {
    render(props) {
      if (!root) return;
      if (!props) { host.style.display = "none"; return; }
      host.style.display = "block";
      try { flushSync(() => root!.render(createElement(FeedReceipt, props))); } catch { /* keep the page */ }
    },
    scrollIntoView() {
      try { if (host.style.display !== "none") host.scrollIntoView({ block: "start", behavior: "auto" }); } catch { /* fine */ }
    },
    unmount() {
      try { root?.unmount(); } catch { /* stale */ }
      host.remove();
    },
  };
}
