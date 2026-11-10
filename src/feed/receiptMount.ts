// The receipt as a row above the story list, before Bandcamp's "Fan Activity" heading
// (the kit's original placement, restored 2026-09-09 at the person's request): one
// shadow host at the story column's width, present only while there is something to
// say, so with nothing reordered or filtered the page is Bandcamp's. Nothing here throws.
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { FeedReceipt, type FeedReceiptProps } from "@kit/FeedMarks/FeedMarks";
import { registerFonts } from "../fonts";
import { findStoriesHeader, HOST_STORY_COLUMN_WIDTH } from "../host/feed";
import { ownShadow } from "../player/shortcuts";

export const RECEIPT_HOST_SELECTOR = '[data-bandpass="receipt"]';

/** Closed (019 security review): the tests read the root through here, as the rail's `railShadow`. */
const shadows = new WeakMap<Element, ShadowRoot>();
export const receiptShadow = (host: Element): ShadowRoot | undefined => shadows.get(host);

export interface ReceiptHandle { refresh(): void; unmount(): void; mounted(): boolean }

function debug(message: string): void {
  if (import.meta.env.DEV) console.debug(`[bandpass] ${message}`);
}

export function mountReceipt(doc: Document, props: () => FeedReceiptProps | null, getURL: (p: string) => string = (p) => p): ReceiptHandle {
  let host: HTMLElement | null = null;
  let root: Root | null = null;
  let removeFonts: () => void = () => undefined;

  const detach = () => {
    try { root?.unmount(); } catch { /* stale root */ }
    root = null;
    host?.remove();
    host = null;
    removeFonts();
    removeFonts = () => undefined;
  };
  const attach = (): boolean => {
    const h2 = findStoriesHeader(doc);
    if (!h2 || !h2.parentElement) return false;
    for (const stale of doc.querySelectorAll(RECEIPT_HOST_SELECTOR)) stale.remove();
    const el = doc.createElement("div");
    el.setAttribute("data-bandpass", "receipt");
    Object.assign(el.style, { display: "block", width: `${HOST_STORY_COLUMN_WIDTH}px`, maxWidth: "100%" });
    const shadow = el.attachShadow({ mode: "closed" }); shadows.set(el, shadow); ownShadow(el, shadow);
    root = createRoot(shadow);
    host = el;
    removeFonts = registerFonts(doc, getURL);
    h2.parentElement.insertBefore(el, h2);
    return true;
  };
  const render = () => {
    const p = props();
    if (!p) { if (host) detach(); return; }
    if (!host && !attach()) return;
    flushSync(() => root!.render(createElement(FeedReceipt, { ...p, toast: true, width: "100%" })));
  };

  const safely = (what: string, fn: () => void) => { try { fn(); } catch (e) { debug(`receipt ${what} failed: ${(e as Error).name}`); try { detach(); } catch { /* nothing left */ } } };
  safely("mount", render);
  return {
    refresh: () => safely("render", render),
    unmount: () => safely("unmount", detach),
    mounted: () => host !== null,
  };
}
