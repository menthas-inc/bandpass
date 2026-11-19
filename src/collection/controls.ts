// The collection tab's row (013 AC-7 to AC-9, AC-13): its props as a pure function of the state,
// and its mount, one shadow root at the head of the collection tab's inner block.
import { createElement } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { CollectionControls } from "@kit/Collection/Collection";
import type { CollectionControlsProps, CollectionLine } from "@kit/Collection/Collection";
import { SCHEDULER } from "../scheduler/config";
import { COLL_FILTERS, COLL_ORDERS, type CollFilter, type CollOrder, type CollSelection } from "./rank";
import { ownShadow } from "../player/shortcuts";

export const ORDER_LABELS: Record<CollOrder, string> = { purchase: "Purchase order", supporters: "Supporters", following: "Bought by fans you follow", random: "Random", scenes: "Your scenes" };
export const ORDER_NAMES: Record<CollOrder, { forward: string; reversed: string }> = {
  purchase: { forward: "Purchase order, newest first", reversed: "Purchase order, oldest first" },
  supporters: { forward: "Supporters, most first", reversed: "Supporters, fewest first" },
  following: { forward: "Bought by fans you follow, most first", reversed: "Bought by fans you follow, fewest first" },
  random: { forward: "Random order", reversed: "Random order" },
  scenes: { forward: "Closest to your scenes first", reversed: "Furthest from your scenes first" },
};
// The followed-fans filter is named for what it keeps, apart from the order's words: one row, two controls, two names (UX review, live pass).
const FILTER_LABELS: Record<CollFilter, string> = { notOwned: "Not in my collection", purchasable: "Purchasable", albumsOnly: "Albums only", unheard: "Unheard only", following: "Has a buyer you follow" };

export type RowPhase = "idle" | "press" | "reading" | "partial" | "private" | "empty" | "error" | "off";
export interface RowState {
  selection: CollSelection;
  /** 016: offer Your scenes (development build, scores from the laptop). */
  scenes?: boolean;
  /** The page's own collection count. */
  count?: number;
  /** Items held (read now or kept). */
  read: number;
  complete: boolean;
  /** Items the order and filters show. */
  shown: number;
  counts: Record<CollFilter, number> | null;
  phase: RowPhase;
  buyers: { running: boolean; done: number; of: number } | null;
  knownLists: number;
  announce: string;
}
/** Every handler gets the press's event, so the caller acts only on the person's own (security review). */
export interface RowHandlers { onOrder(id: CollOrder, e: Event): void; onFilter(id: CollFilter, on: boolean, e: Event): void; onRead(e: Event): void; onStop(e: Event): void; onBuyers(e: Event): void; onStopBuyers(e: Event): void; onClear(e: Event): void }

const n = (x: number) => x.toLocaleString("en-US");
/** The phases in which nothing has been sorted. */
const UNSORTED: ReadonlySet<string> = new Set(["press", "private", "empty", "error", "off"]);

export function controlsProps(s: RowState, h: RowHandlers): CollectionControlsProps {
  const lines: CollectionLine[] = [];
  const of = s.count !== undefined ? n(s.count) : null;
  const filtered = COLL_FILTERS.some((f) => s.selection.filters[f]);
  switch (s.phase) {
    case "press":
      lines.push({ text: s.selection.order !== "purchase" ? `${ORDER_LABELS[s.selection.order]} needs the whole collection` : filtered ? "These filters need the whole collection" : "", action: { label: of ? `Read all ${of} to sort` : "Read the whole collection to sort", onPress: (e: Event) => h.onRead(e) } });
      break;
    case "reading": lines.push({ text: of ? `Reading ${n(s.read)} of ${of}` : `Reading ${n(s.read)}`, action: { label: "Stop", onPress: (e: Event) => h.onStop(e) } }); break;
    case "partial": lines.push({ text: `Sorted over the ${n(s.read)} read so far`, action: { label: "Read the rest", onPress: (e: Event) => h.onRead(e) } }); break;
    case "private": lines.push({ text: "This fan's collection is private" }); break;
    case "empty": lines.push({ text: "Nothing in this collection to sort" }); break;
    case "error": lines.push({ text: "Could not read this collection.", action: { label: "Try again", onPress: (e: Event) => h.onRead(e) } }); break;
    case "off": lines.push({ text: "Background fetching is off. Turn it on in the Bandpass popup to read this collection." }); break;
    default: break;
  }
  if (s.selection.order === "following" && s.read > 0 && s.phase !== "reading") {
    if (s.buyers?.running) lines.push({ text: `Asking for buyers · ${n(s.buyers.done)} of ${n(s.buyers.of)}`, action: { label: "Stop", onPress: (e: Event) => h.onStopBuyers(e) } });
    else if (s.knownLists < s.read) {
      const missing = s.read - s.knownLists;
      lines.push({ text: `Buyers known for ${n(s.knownLists)} of ${n(s.read)}`, action: { label: missing > SCHEDULER.fanCollBuyersPerPress ? `Ask for the next ${n(SCHEDULER.fanCollBuyersPerPress)}` : `Ask for the other ${n(missing)}`, onPress: (e: Event) => h.onBuyers(e) } });
    }
  }
  if (s.read > 0 && s.shown === 0 && filtered) lines.push({ text: "Nothing left under these filters", action: { label: "Clear filters", onPress: (e: Event) => h.onClear(e) } });
  const status = s.read === 0 ? "" : s.complete ? `${n(s.shown)} of ${n(s.read)} shown` : of ? `${n(s.shown)} shown · ${n(s.read)} read of ${of}` : `${n(s.shown)} shown · ${n(s.read)} read so far`;
  return {
    orders: [...COLL_ORDERS, ...(s.scenes ? ["scenes" as const] : [])].map((id) => ({ id, label: ORDER_LABELS[id], names: ORDER_NAMES[id], ...(id === "random" ? { shuffle: true } : {}) })),
    // The chip drawn as chosen is the order the grid is in. Until the collection is read (or when it cannot be) that is
    // Bandcamp's own purchase order, whatever was pressed: the line above offers the read, and the pressed order is drawn
    // once rows are being sorted by it (the live pass, 2026-11-19: a latched chip over an unsorted grid read as applied).
    ...(UNSORTED.has(s.phase) ? { order: "purchase" as const, reversed: false } : { order: s.selection.order, reversed: s.selection.reversed }),
    onOrder: (id, e) => h.onOrder(id as CollOrder, e),
    // No count before anything is read: a 0 there reads as a fact about the collection (live pass).
    filters: COLL_FILTERS.map((id) => ({ id, label: FILTER_LABELS[id], on: s.selection.filters[id], ...(s.counts && s.read > 0 ? { count: s.counts[id] } : {}) })),
    onFilter: (id, on, e) => h.onFilter(id as CollFilter, on, e),
    status, lines, announce: s.announce,
  };
}

export const ROW_SELECTOR = '[data-bandpass="fc-row"]';
const shadows = new WeakMap<HTMLElement, ShadowRoot>();
/** The row's closed root, for tests and for nothing on the page (011's rule for new hosts). */
export function rowShadow(host: HTMLElement): ShadowRoot | undefined { return shadows.get(host); }
export interface RowMount { render(p: CollectionControlsProps): void; unmount(): void; shadow(): ShadowRoot | null }
/** The row's one shadow root, before `before` inside `parent` (the collection tab's inner block, ahead of Bandpass's grid and Bandcamp's). */
export function mountRow(doc: Document, parent: HTMLElement, before: Element | null): RowMount {
  const host = doc.createElement("div");
  host.setAttribute("data-bandpass", "fc-row");
  host.style.marginBottom = "12px";
  const shadow = host.attachShadow({ mode: "closed" }); ownShadow(host, shadow);
  shadows.set(host, shadow);
  const root: Root = createRoot(shadow);
  parent.insertBefore(host, before);
  return {
    render(p) { try { flushSync(() => root.render(createElement(CollectionControls, p))); } catch { /* the page keeps working */ } },
    unmount() { try { root.unmount(); } catch { /* stale */ } host.remove(); },
    shadow: () => shadow,
  };
}
