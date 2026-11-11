import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeBrowser } from "wxt/testing/fake-browser";
import { CartFlow, CART_KEY } from "./cartFlow";

const adds: Array<Record<string, unknown>> = [];
let answer: () => Promise<
  | { ok: true; value: { id: number; syncNum?: number } }
  | { ok: false; failure: { kind: "network" } }
  | { ok: false; failure: { kind: "rate-limited"; status: 429; retryAfterMs?: number } }
> = async () => ({ ok: true, value: { id: 1, syncNum: 2 } });
vi.mock("../host/cart", async (orig) => ({ ...(await orig<typeof import("../host/cart")>()), addToCart: vi.fn(async (item: Record<string, unknown>, opts: Record<string, unknown>) => { adds.push({ ...item, ...opts }); return answer(); }) }));

const item = (key: string) => ({ key, itemType: key[0] as "a" | "t", itemId: Number(key.slice(1)), bandId: 5, unitPrice: 7, currency: "USD" });
// A no-op sleep so tests that post twice on one instance don't wait out the real throttle;
// the throttle's own timing is tested separately, with fake timers and the real sleep.
const noSleep = async () => undefined;

describe("CartFlow (005 AC-10, AC-11, AC-14)", () => {
  beforeEach(async () => { fakeBrowser.reset(); adds.length = 0; answer = async () => ({ ok: true, value: { id: 1, syncNum: 2 } }); await fakeBrowser.storage.local.set({ session: { id: "s1", startedAt: 1 } }); });

  it("adds once, remembers the key for the session, refuses a second add of the same key, and carries the sync number forward", async () => {
    const flow = new CartFlow({ fanId: 1, now: () => 1_000, sleep: noSleep });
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
  it("2026-11-11: a successful add moves the count on Bandcamp's menubar; a failed one does not", async () => {
    document.body.innerHTML = '<menu-bar page-context="{&quot;cart&quot;:{&quot;cartItemCount&quot;:3}}"></menu-bar>';
    const counts: unknown[] = [];
    const on = (e: Event) => counts.push((e as CustomEvent).detail?.count);
    document.addEventListener("menubarEvents.onCartQuantityChanged", on);
    const flow = new CartFlow({ fanId: 1, now: () => 1_000, sleep: noSleep, doc: document });
    await flow.load();
    await flow.add(item("a42"));
    answer = async () => ({ ok: false, failure: { kind: "network" } });
    await flow.add(item("t7"));
    expect(counts).toEqual([4]);
    document.removeEventListener("menubarEvents.onCartQuantityChanged", on); document.body.innerHTML = "";
  });
  it("012: a successful add is noted in the action log for the per-algorithm metrics; a failed one is not", async () => {
    const { readMetrics } = await import("../recommend/metrics");
    const flow = new CartFlow({ fanId: 1, now: () => 1_000, sleep: noSleep });
    await flow.load();
    await flow.add(item("a42"));
    answer = async () => ({ ok: false, failure: { kind: "network" } });
    await flow.add(item("t7"));
    expect((await readMetrics(1)).actions).toEqual([["a42", "cart", 1_000]]);
  });
  it("two tabs: the second sees the first's pending marker and does not post; a failure clears the marker and reports it", async () => {
    let release!: () => void;
    answer = () => new Promise((resolve) => { release = () => resolve({ ok: true, value: { id: 1, syncNum: 2 } }); });
    const a = new CartFlow({ fanId: 1, now: () => 1_000, sleep: noSleep }); const b = new CartFlow({ fanId: 1, now: () => 1_000, sleep: noSleep });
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
    const flow = new CartFlow({ fanId: 1, now: () => 1_000, sleep: noSleep });
    await flow.load();
    const cb = vi.fn(); flow.onChange(cb);
    await flow.add(item("a5"));
    expect(cb.mock.calls.length).toBeGreaterThanOrEqual(2); // pending, then in cart
  });
  it("throttles: spaces posts at least 2 000ms apart across the instance, the second add waits rather than being refused (review MEDIUM 1)", async () => {
    vi.useFakeTimers();
    try {
      const times: number[] = [];
      answer = async () => { times.push(Date.now()); return { ok: true, value: { id: 1, syncNum: 2 } }; };
      const flow = new CartFlow({ fanId: 1 });
      await flow.load();
      const p1 = flow.add(item("a1"));
      const p2 = flow.add(item("a2"));
      await vi.advanceTimersByTimeAsync(2_500);
      const [r1, r2] = await Promise.all([p1, p2]);
      expect(r1).toEqual({ ok: true });
      expect(r2).toEqual({ ok: true });
      expect(times.length).toBe(2);
      expect(times[1]! - times[0]!).toBeGreaterThanOrEqual(2_000);
    } finally {
      vi.useRealTimers();
    }
  });
  it("a rate-limited failure keeps the pending marker until now + retryAfterMs, capped at five minutes, and reports it; other failures still clear the marker as before (review MEDIUM 2)", async () => {
    let now = 1_000;
    answer = async () => ({ ok: false, failure: { kind: "rate-limited", status: 429, retryAfterMs: 10_000 } });
    const flow = new CartFlow({ fanId: 1, now: () => now, sleep: noSleep });
    await flow.load();
    const r = await flow.add(item("a1"));
    expect(r).toEqual({ ok: false, reason: "rate-limited", retryAfterMs: 10_000 });
    expect(flow.pending("a1")).toBe(true);
    expect(flow.inCart("a1")).toBe(false);
    const saved = (await fakeBrowser.storage.local.get(CART_KEY(1)))[CART_KEY(1)] as { pending: Record<string, number> };
    expect(saved.pending.a1).toBe(1_000 + 10_000);
    // Bandcamp asking for longer than five minutes is capped.
    answer = async () => ({ ok: false, failure: { kind: "rate-limited", status: 429, retryAfterMs: 999_000 } });
    const r2 = await flow.add(item("a2"));
    expect(r2).toEqual({ ok: false, reason: "rate-limited", retryAfterMs: 5 * 60_000 });
    // Once the wait has passed the marker is stale and a retry is allowed again.
    now += 10_000;
    answer = async () => ({ ok: true, value: { id: 1, syncNum: 2 } });
    expect(await flow.add(item("a1"))).toEqual({ ok: true });
    // A non-rate-limit failure still clears the marker outright (existing behaviour).
    answer = async () => ({ ok: false, failure: { kind: "network" } });
    expect(await flow.add(item("a3"))).toEqual({ ok: false, reason: "failed" });
    expect(flow.pending("a3")).toBe(false);
  });
});
