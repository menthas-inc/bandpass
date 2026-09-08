// The wishlist toggle through Bandcamp's own call, with its crumb protocol replayed
// from the isolated world: post, and when the answer is a crumb challenge, post once
// more with the crumb it handed back. The crumb is a local for that call and never
// reaches storage, a message or a log (BP-3). Observed in Bandcamp's `Crumb.ajax`.
import * as z from "zod/mini";
import { bandcampFetch, type Failure, type Result } from "./http";

const Answer = z.object({ ok: z.optional(z.nullable(z.boolean())), error: z.optional(z.nullable(z.string())), crumb: z.optional(z.nullable(z.string())) });

export interface WishlistItem { fanId: number; itemId: number; itemType: "a" | "t"; bandId: number }

export async function setWishlisted(item: WishlistItem, on: boolean): Promise<Result<true>> {
  for (const n of [item.fanId, item.itemId, item.bandId]) if (!Number.isInteger(n) || n < 0) return { ok: false, failure: { kind: "shape" } };
  const path = on ? "/collect_item_cb" : "/uncollect_item_cb";
  const base: Record<string, string> = { fan_id: String(item.fanId), item_id: String(item.itemId), item_type: item.itemType, band_id: String(item.bandId) };
  let crumb: string | null = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    const form = crumb ? { ...base, crumb } : base;
    const r = await bandcampFetch(path, { form, allow: [403] });
    if (!r.ok) return r;
    const a = Answer.safeParse(r.value);
    if (!a.success) return { ok: false, failure: { kind: "shape" } };
    if (import.meta.env.DEV) console.debug(`[bandpass] wishlist answer: ok=${String(a.data.ok)} error=${a.data.error ?? "-"} crumb=${a.data.crumb ? "yes" : "no"}`);
    if (a.data.ok) return { ok: true, value: true };
    if (a.data.error === "invalid_crumb" && typeof a.data.crumb === "string" && a.data.crumb) { crumb = a.data.crumb; continue; }
    return { ok: false, failure: { kind: "http", status: 403 } as Failure };
  }
  return { ok: false, failure: { kind: "http", status: 403 } };
}

/** Mirrors the new state on Bandcamp's own card control the way Bandcamp's code does: one class. */
export function reflectWishlisted(collect: HTMLElement | null, on: boolean): void {
  if (!collect) return;
  collect.classList.toggle("wishlisted", on);
  collect.classList.toggle("wishlist", !on);
}
