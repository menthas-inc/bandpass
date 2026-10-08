import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const fx = JSON.parse(readFileSync(path.resolve(process.cwd(), "src/host/__fixtures__/cart-add.json"), "utf8"));
const calls: Array<{ path: string; form: Record<string, string> | undefined; headers?: Record<string, string> }> = [];
let answers: unknown[] = [];
vi.mock("./http", () => ({
  bandcampFetch: vi.fn(async (p: string, init?: { form?: Record<string, string>; headers?: Record<string, string> }) => {
    calls.push({ path: p, form: init?.form, headers: init?.headers });
    return answers.shift() ?? { ok: false, failure: { kind: "network" } };
  }),
}));

describe("addToCart (004 AC-21, tweak 2026-09-08)", () => {
  beforeEach(() => { calls.length = 0; answers = []; });
  it("posts req=add with the item, the unit price to two decimals and quantity one, no client id, and answers with the cart line's id", async () => {
    const { addToCart } = await import("./cart");
    answers = [{ ok: true, value: fx.added }];
    const r = await addToCart({ itemType: "a", itemId: 42, bandId: 7, unitPrice: 0.5 });
    expect(r).toEqual({ ok: true, value: { id: 401000000, syncNum: 2 } });
    expect(calls[0]!.path).toBe("/cart/cb");
    const f = calls[0]!.form!;
    expect(f).toMatchObject({ req: "add", item_type: "a", item_id: "42", band_id: "7", unit_price: "0.50", quantity: "1", cart_length: "0", is_cardable: "false", sync_num: "1" });
    expect(f.local_id).toMatch(/^0\.\d+$/); expect(f.req_id).toMatch(/^0\.\d+$/);
    expect("client_id" in f).toBe(false);
  });
  it("a refusal, an answer without an id, or bad ids and prices never become a cart line", async () => {
    const { addToCart } = await import("./cart");
    answers = [{ ok: true, value: fx.refused }];
    const r = await addToCart({ itemType: "t", itemId: 1, bandId: 2, unitPrice: 2 });
    expect(r.ok).toBe(false);
    expect(JSON.stringify(r)).not.toContain("invalid_item");
    answers = [{ ok: true, value: { req: "add" } }];
    expect((await addToCart({ itemType: "t", itemId: 1, bandId: 2, unitPrice: 2 })).ok).toBe(false);
    expect((await addToCart({ itemType: "t", itemId: -1, bandId: 2, unitPrice: 2 })).ok).toBe(false);
    expect((await addToCart({ itemType: "t", itemId: 1, bandId: 2, unitPrice: -0.01 })).ok).toBe(false);
    expect((await addToCart({ itemType: "t", itemId: 1, bandId: 2, unitPrice: Number.NaN })).ok).toBe(false);
    expect(calls.length).toBe(2);
  });
  it("sends the header Bandcamp's own dialog sends, carries the session's sync number and cart length when given, and hands the answer's sync number back (005 AC-10)", async () => {
    const { addToCart } = await import("./cart");
    answers = [{ ok: true, value: fx.added }];
    const r = await addToCart({ itemType: "a", itemId: 42, bandId: 7, unitPrice: 0.5, currency: "GBP" }, { syncNum: 4, cartLength: 2 });
    expect(r).toEqual({ ok: true, value: { id: 401000000, syncNum: 2 } });
    expect(calls[0]!.form).toMatchObject({ sync_num: "4", cart_length: "2" });
    expect(calls[0]!.headers).toMatchObject({ "x-requested-with": "XMLHttpRequest" });
  });
  it("a zero line is never posted (2026-10-08: Bandcamp's checkout refused a $0 line as a changed price); a currency without minor units posts a whole number; prices read in the currency's own shape", async () => {
    const { addToCart, formatMoney } = await import("./cart");
    answers = [{ ok: true, value: fx.added }, { ok: true, value: fx.added }];
    const zero = await addToCart({ itemType: "a", itemId: 42, bandId: 7, unitPrice: 0 });
    expect(zero.ok).toBe(false); expect(calls.length).toBe(0);
    await addToCart({ itemType: "t", itemId: 42, bandId: 7, unitPrice: 300, currency: "JPY" });
    expect(calls[0]!.form!.unit_price).toBe("300");
    expect(formatMoney(9, "EUR")).toBe("€9");
    expect(formatMoney(1.5, "USD")).toBe("$1.50");
    expect(formatMoney(300, "JPY")).toBe("¥300");
    expect(formatMoney(0, "USD")).toBe("free");
    expect(formatMoney(12, "SEK")).toMatch(/^12\u2009SEK$/);
  });
});
