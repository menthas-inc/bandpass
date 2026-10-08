// Add to Bandcamp's cart the way its own buy dialog does: `POST /cart/cb` with
// `req=add`. Read from Bandcamp's tralbum bundle and observed live 2026-09-08 from the
// wishlist page (research/wishlist/WISHLIST_REFERENCE.md): no client id is needed there,
// no recaptcha, no crumb; the answer carries the cart line's id. Fixture: cart-add.json.
// The person's rule: always the minimum amount, which is the release call's `price`.
import * as z from "zod/mini";
import { bandcampFetch, type Result } from "./http";
import { validIds } from "./crumb";

const Answer = z.object({ req: z.optional(z.nullable(z.string())), id: z.optional(z.nullable(z.number())), sync_num: z.optional(z.nullable(z.number())), error: z.optional(z.nullable(z.string().check(z.maxLength(200)))) });

export interface CartItem { itemType: "a" | "t"; itemId: number; bandId: number; unitPrice: number; /** ISO code, to post the amount with the currency's own number of decimals (none for yen). */ currency?: string }

/** How many decimals a currency carries, from the platform's own tables; two when it does not know. */
export function minorDigits(currency: string | undefined): number {
  if (!currency) return 2;
  try { return new Intl.NumberFormat("en-US", { style: "currency", currency }).resolvedOptions().maximumFractionDigits ?? 2; } catch { return 2; }
}

export interface CartSync { syncNum?: number; cartLength?: number }

/** Adds one line. `sync` carries the session's last answer forward (the client resyncs when they disagree); the answer's `syncNum` comes back for the next call. */
export async function addToCart(item: CartItem, sync: CartSync = {}): Promise<Result<{ id: number; syncNum?: number }>> {
  // A zero line is never posted (2026-10-08): Bandcamp hands a zero-minimum item out as a download and its checkout refused a $0 line as a changed price.
  if (!validIds(item.itemId, item.bandId) || !Number.isFinite(item.unitPrice) || item.unitPrice <= 0 || item.unitPrice > 1e6) return { ok: false, failure: { kind: "shape" } };
  const form: Record<string, string> = {
    req: "add", local_id: String(Math.random()), item_type: item.itemType, item_id: String(item.itemId), unit_price: item.unitPrice.toFixed(minorDigits(item.currency)), quantity: "1",
    band_id: String(item.bandId), cart_length: String(Math.max(0, Math.trunc(sync.cartLength ?? 0))), is_cardable: "false", sync_num: String(Math.max(1, Math.trunc(sync.syncNum ?? 1))), req_id: String(Math.random()),
  };
  // The header Bandcamp's own dialog sends with this post (its $.ajax); same-origin, no preflight.
  const r = await bandcampFetch("/cart/cb", { form, headers: { "x-requested-with": "XMLHttpRequest" } });
  if (!r.ok) return r;
  const a = Answer.safeParse(r.value);
  if (!a.success || typeof a.data.id !== "number" || a.data.req !== "add") return { ok: false, failure: { kind: "shape" } };
  return { ok: true, value: { id: a.data.id, ...(typeof a.data.sync_num === "number" ? { syncNum: a.data.sync_num } : {}) } };
}

/** The price as the design system prints it: whole amounts without decimals, "free" at 0, the code after the number when the symbol is not one of the known six. Mirrors `kit/theme.js` `fmtPrice`. */
const SYMBOLS: Record<string, string> = { USD: "$", GBP: "\u00a3", EUR: "\u20ac", JPY: "\u00a5", AUD: "$", CAD: "$" };
export function formatMoney(amount: number, currency: string): string {
  if (!Number.isFinite(amount)) return "";
  if (amount === 0) return "free";
  const sym = SYMBOLS[currency] ?? "";
  const body = Number.isInteger(amount) ? String(amount) : amount.toFixed(2);
  return sym ? `${sym}${body}` : `${body}\u2009${currency}`;
}
