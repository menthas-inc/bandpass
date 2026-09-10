// The wishlist toggle through Bandcamp's own call, with the page's crumb protocol
// (see crumb.ts). The crumb never reaches storage, a message or a log (BP-3).
import { CrumbAnswer, crumbPost, validIds } from "./crumb";
import type { Result } from "./http";

export { readCrumb } from "./crumb";

export interface WishlistItem { fanId: number; itemId: number; itemType: "a" | "t"; bandId: number }

export async function setWishlisted(item: WishlistItem, on: boolean, doc: Document | null = typeof document !== "undefined" ? document : null): Promise<Result<true>> {
  if (!validIds(item.fanId, item.itemId, item.bandId)) return { ok: false, failure: { kind: "shape" } };
  const path = on ? "/collect_item_cb" : "/uncollect_item_cb";
  const base: Record<string, string> = { fan_id: String(item.fanId), item_id: String(item.itemId), item_type: item.itemType, band_id: String(item.bandId) };
  const r = await crumbPost(path, base, CrumbAnswer, doc);
  return r.ok ? { ok: true, value: true } : r;
}

/** Mirrors the new state on Bandcamp's own card control the way Bandcamp's stylesheet reads it: the one class `wishlisted`. */
export function reflectWishlisted(collect: HTMLElement | null, on: boolean): void {
  if (!collect) return;
  collect.classList.toggle("wishlisted", on);
}

/** True when the card says the person already owns the item; the wishlist is not for owned items. */
/** The state Bandcamp's own control shows: the one class `wishlisted` (fix 2026-09-10). */
export function isWishlisted(collect: HTMLElement | null): boolean {
  return Boolean(collect?.classList.contains("wishlisted"));
}

/** Reports the card's own control changing (the person pressed Bandcamp's wishlist link); scoped to that element, never the document. */
export function observeWishlisted(collect: HTMLElement, cb: (on: boolean) => void): () => void {
  if (typeof MutationObserver === "undefined") return () => undefined;
  let last = isWishlisted(collect);
  const observer = new MutationObserver(() => { const on = isWishlisted(collect); if (on !== last) { last = on; cb(on); } });
  observer.observe(collect, { attributes: true, attributeFilter: ["class"] });
  return () => observer.disconnect();
}

export function isPurchased(collect: HTMLElement | null): boolean {
  return Boolean(collect?.classList.contains("purchased"));
}
