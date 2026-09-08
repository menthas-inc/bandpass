// The wishlist toggle through Bandcamp's own call. The page publishes its CSRF
// crumbs in `meta#js-crumbs-data[data-crumbs]` (keyed by path, observed 2026-09-08);
// the first post carries that crumb, and a crumb challenge in the answer is
// replayed once with the fresh crumb it hands back. The crumb is a local for that
// call and never reaches storage, a message or a log (BP-3).
import * as z from "zod/mini";
import { bandcampFetch, type Failure, type Result } from "./http";

const Answer = z.object({ ok: z.optional(z.nullable(z.boolean())), error: z.optional(z.nullable(z.string().check(z.maxLength(400)))), crumb: z.optional(z.nullable(z.string().check(z.maxLength(400)))) });
const CRUMBS = "meta#js-crumbs-data";

export interface WishlistItem { fanId: number; itemId: number; itemType: "a" | "t"; bandId: number }

/** The page's crumb for a path such as `collect_item_cb`, or null. Read at call time, never kept. */
export function readCrumb(doc: Document | null, path: string): string | null {
  try {
    const raw = doc?.querySelector<HTMLElement>(CRUMBS)?.getAttribute("data-crumbs");
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    const value = parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>)[path.replace(/^\//, "")] : undefined;
    return typeof value === "string" && value.length > 0 && value.length < 400 ? value : null;
  } catch { return null; }
}

export async function setWishlisted(item: WishlistItem, on: boolean, doc: Document | null = typeof document !== "undefined" ? document : null): Promise<Result<true>> {
  for (const n of [item.fanId, item.itemId, item.bandId]) if (!Number.isInteger(n) || n < 0) return { ok: false, failure: { kind: "shape" } };
  const path = on ? "/collect_item_cb" : "/uncollect_item_cb";
  const base: Record<string, string> = { fan_id: String(item.fanId), item_id: String(item.itemId), item_type: item.itemType, band_id: String(item.bandId) };
  let crumb: string | null = readCrumb(doc, path);
  for (let attempt = 0; attempt < 2; attempt++) {
    const form = crumb ? { ...base, crumb } : base;
    const r = await bandcampFetch(path, { form, allow: [400, 403] });
    if (!r.ok) return r;
    const a = Answer.safeParse(r.value);
    if (!a.success) return { ok: false, failure: { kind: "shape" } };
    if (import.meta.env.DEV) console.debug(`[bandpass] wishlist answer: ok=${String(a.data.ok)} error=${a.data.error ?? "-"} crumb=${a.data.crumb ? "yes" : "no"}`);
    if (a.data.ok) return { ok: true, value: true };
    if (a.data.error === "invalid_crumb" && typeof a.data.crumb === "string" && a.data.crumb && a.data.crumb !== crumb) { crumb = a.data.crumb; continue; }
    return { ok: false, failure: { kind: "http", status: 403 } as Failure };
  }
  return { ok: false, failure: { kind: "http", status: 403 } };
}

/** Mirrors the new state on Bandcamp's own card control the way Bandcamp's stylesheet reads it: the one class `wishlisted`. */
export function reflectWishlisted(collect: HTMLElement | null, on: boolean): void {
  if (!collect) return;
  collect.classList.toggle("wishlisted", on);
}

/** True when the card says the person already owns the item; the wishlist is not for owned items. */
export function isPurchased(collect: HTMLElement | null): boolean {
  return Boolean(collect?.classList.contains("purchased"));
}
