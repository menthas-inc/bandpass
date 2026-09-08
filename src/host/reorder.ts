// Reorder adapter: moves Bandcamp's own story elements and puts them back. Node
// moves only, never a clone, never markup from a string, so every jQuery handler,
// lazy image and play binding rides along (BP-1). Bandcamp's infinite scroll
// caches waypoint offsets and refreshes them on window resize, so every batch
// ends with one synthetic resize event.
import { withoutObservers } from "./feed";

const HIDDEN = "data-bandpass-hidden";
const STORY = ":scope > li.story:has(> .story-innards)";

/** Bandcamp's order, as live element references. */
export function snapshot(list: HTMLOListElement): HTMLElement[] {
  return Array.from(list.querySelectorAll<HTMLElement>(STORY));
}

function refresh(): void {
  try { window.dispatchEvent(new Event("resize")); } catch { /* no window */ }
}

function setHidden(el: HTMLElement, hidden: boolean): void {
  if (hidden) { el.setAttribute(HIDDEN, ""); el.style.display = "none"; }
  else if (el.hasAttribute(HIDDEN)) { el.removeAttribute(HIDDEN); el.style.display = ""; }
}

/**
 * Puts `ordered` in that order at the position of the first story, leaving any
 * child that is not one of them (another extension's rows) where it is, and hides
 * the ones in `hidden`. Elements no longer in the list are skipped.
 */
export function applyOrder(list: HTMLOListElement, ordered: HTMLElement[], hidden: Set<HTMLElement>): void {
  withoutObservers(() => {
    const present = ordered.filter((el) => el.parentElement === list);
    const anchor = present.length ? firstStory(list) : null;
    let cursor: ChildNode | null = anchor;
    for (const el of present) {
      if (cursor !== el) list.insertBefore(el, cursor);
      cursor = el.nextSibling;
      setHidden(el, hidden.has(el));
    }
  });
  refresh();
}

/** Restores the exact snapshot order and unhides everything. */
export function restore(list: HTMLOListElement, snap: HTMLElement[]): void {
  applyOrderWithoutRefresh(list, snap);
  for (const el of snap) setHidden(el, false);
  refresh();
}

function applyOrderWithoutRefresh(list: HTMLOListElement, ordered: HTMLElement[]): void {
  withoutObservers(() => {
    const present = ordered.filter((el) => el.parentElement === list);
    let cursor: ChildNode | null = present.length ? firstStory(list) : null;
    for (const el of present) {
      if (cursor !== el) list.insertBefore(el, cursor);
      cursor = el.nextSibling;
    }
  });
}

/** True while every snapshot story is still in the list (Bandcamp may have appended more). Bandcamp's refill breaks it. */
export function matches(list: HTMLOListElement, snap: HTMLElement[]): boolean {
  return snap.every((el) => el.parentElement === list);
}

/** Hides and shows without moving anything: the live filters' path. */
export function applyHidden(elements: HTMLElement[], hidden: Set<HTMLElement>): void {
  for (const el of elements) setHidden(el, hidden.has(el));
}

function firstStory(list: HTMLOListElement): HTMLElement | null {
  return list.querySelector<HTMLElement>(STORY);
}
