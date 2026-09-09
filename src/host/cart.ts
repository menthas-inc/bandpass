// Add to Bandcamp's cart the way its own buy dialog does: `POST /cart/cb` with
// `req=add`. Read from Bandcamp's tralbum bundle and observed live 2026-09-08 from the
// wishlist page (research/wishlist/WISHLIST_REFERENCE.md): no client id is needed there,
// no recaptcha, no crumb; the answer carries the cart line's id. Fixture: cart-add.json.
// The person's rule: always the minimum amount, which is the release call's `price`.
import * as z from "zod/mini";
import { bandcampFetch, type Result } from "./http";
import { validIds } from "./crumb";

const Answer = z.object({ req: z.optional(z.nullable(z.string())), id: z.optional(z.nullable(z.number())), error: z.optional(z.nullable(z.string().check(z.maxLength(200)))) });

export interface CartItem { itemType: "a" | "t"; itemId: number; bandId: number; unitPrice: number }

export async function addToCart(item: CartItem): Promise<Result<{ id: number }>> {
  if (!validIds(item.itemId, item.bandId) || !Number.isFinite(item.unitPrice) || item.unitPrice < 0 || item.unitPrice > 1e6) return { ok: false, failure: { kind: "shape" } };
  const form: Record<string, string> = {
    req: "add", local_id: String(Math.random()), item_type: item.itemType, item_id: String(item.itemId), unit_price: item.unitPrice.toFixed(2), quantity: "1",
    band_id: String(item.bandId), cart_length: "0", is_cardable: "false", sync_num: "1", req_id: String(Math.random()),
  };
  const r = await bandcampFetch("/cart/cb", { form });
  if (!r.ok) return r;
  const a = Answer.safeParse(r.value);
  if (!a.success || typeof a.data.id !== "number" || a.data.req !== "add") return { ok: false, failure: { kind: "shape" } };
  return { ok: true, value: { id: a.data.id } };
}

/** The price as a person reads it: symbol first for the three symbols everyone knows, the code after otherwise. */
export function formatMoney(amount: number, currency: string): string {
  const n = amount.toFixed(2);
  const sym: Record<string, string> = { USD: "$", EUR: "€", GBP: "£" };
  return sym[currency] ? `${sym[currency]}${n}` : `${n} ${currency}`;
}
