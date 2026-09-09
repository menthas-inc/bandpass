import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { CartFlow, CART_KEY } from "./cartFlow";

const adds: Array<Record<string, unknown>> = [];
let answer: () => Promise<{ ok: true; value: { id: number; syncNum?: number } } | { ok: false; failure: { kind: "network" } }> = async () => ({ ok: true, value: { id: 1, syncNum: 2 } });
vi.mock("../host/cart", async (orig) => ({ ...(await orig<typeof import("../host/cart")>()), addToCart: vi.fn(async (item: Record<string, unknown>, opts: Record<string, unknown>) => { adds.push({ ...item, ...opts }); return answer(); }) }));

const item = (key: string) => ({ key, itemType: key[0] as "a" | "t", itemId: Number(key.slice(1)), bandId: 5, unitPrice: 7, currency: "USD" });

describe("CartFlow (005 AC-10, AC-11, AC-14)", () => {
  beforeEach(async () => { fakeBrowser.reset(); adds.length = 0; answer = async () => ({ ok: true, value: { id: 1, syncNum: 2 } }); await fakeBrowser.storage.local.set({ session: { id: "s1", startedAt: 1 } }); });

  it("adds once, remembers the key for the session, refuses a second add of the same key, and carries the sync number forward", async () => {
    const flow = new CartFlow({ fanId: 1, now: () => 1_000 });
    await flow.load();
    expect(flow.inCart("a42")).toBe(false);
    const r = await flow.add(item("a42"));
    expect(r).toEqual({ ok: true });
    expect(flow.inCart("a42")).toBe(true);
    expect(adds.length).toBe(1);
    expect(adds[0]).toMatchObject({ syncNum: 1, cartLength: 0 });
    const again = await flow.add(item("a42"));
    expect(again).toEqual({ ok: false, reason: "inCart" });
    await flow.add(item("t7"));
    expect(adds[1]).toMatchObject({ syncNum: 2, cartLength: 1 });
    const saved = (await fakeBrowser.storage.local.get(CART_KEY(1)))[CART_KEY(1)] as Record<string, unknown>;
    expect(saved).toMatchObject({ version: 1, session: "s1", syncNum: 2 });
    const text = JSON.stringify(saved);
    for (const banned of ["7", "USD", "title", "http", "\"id\""]) expect(text.includes(`"unitPrice"`) || text.includes(banned) && banned !== "7").toBe(false);
    expect(Object.keys((saved as { items: Record<string, number> }).items)).toEqual(["a42", "t7"]);
  });
  it("two tabs: the second sees the first's pending marker and does not post; a failure clears the marker and reports it", async () => {
    let release!: () => void;
    answer = () => new Promise((resolve) => { release = () => resolve({ ok: true, value: { id: 1, syncNum: 2 } }); });
    const a = new CartFlow({ fanId: 1, now: () => 1_000 }); const b = new CartFlow({ fanId: 1, now: () => 1_000 });
    await a.load(); await b.load();
    const first = a.add(item("a1"));
    await new Promise((r) => setTimeout(r, 0));
    expect(await b.add(item("a1"))).toEqual({ ok: false, reason: "pending" });
    expect(adds.length).toBe(1);
    release(); await first;
    await b.load();
    expect(b.inCart("a1")).toBe(true);
    answer = async () => ({ ok: false, failure: { kind: "network" } });
    expect(await a.add(item("a2"))).toEqual({ ok: false, reason: "failed" });
    expect(a.pending("a2")).toBe(false);
    expect(a.inCart("a2")).toBe(false);
    const saved = (await fakeBrowser.storage.local.get(CART_KEY(1)))[CART_KEY(1)] as { pending: Record<string, number> };
    expect(saved.pending).toEqual({});
  });
  it("another browser session's memory is dropped on load; a stale pending marker is ignored", async () => {
    await fakeBrowser.storage.local.set({ [CART_KEY(1)]: { version: 1, session: "old", items: { a9: 1 }, pending: {}, syncNum: 9 } });
    const flow = new CartFlow({ fanId: 1, now: () => 100_000 });
    await flow.load();
    expect(flow.inCart("a9")).toBe(false);
    await fakeBrowser.storage.local.set({ [CART_KEY(1)]: { version: 1, session: "s1", items: {}, pending: { a3: 1_000 }, syncNum: 1 } });
    await flow.load();
    expect(flow.pending("a3")).toBe(false); // older than thirty seconds
    expect(await flow.add(item("a3"))).toEqual({ ok: true });
  });
  it("tells listeners when its state changes", async () => {
    const flow = new CartFlow({ fanId: 1, now: () => 1_000 });
    await flow.load();
    const cb = vi.fn(); flow.onChange(cb);
    await flow.add(item("a5"));
    expect(cb.mock.calls.length).toBeGreaterThanOrEqual(2); // pending, then in cart
  });
});
