// The cart flow shared by the feed's bar and the grids (005): one add per item per
// browser session, guarded in this tab and across tabs, with Bandcamp's sync number
// carried forward. The memory is keys and times only, per logged-in fan, valid for
// the session id the worker writes at browser start; never synced (BP-6).
import { noteAction } from "../recommend/metrics";
import * as z from "zod/mini";
import { browser } from "wxt/browser";
import { addToCart, type CartItem } from "../host/cart";
import { cartCount } from "../host/menubar";

export const CART_KEY = (fanId: number) => `cart:${fanId}`;
const SESSION_KEY = "session";
const PENDING_TTL_MS = 30_000;
const MAX_ITEMS = 500;
/** Spacing between posts, shared across every key this instance handles (review MEDIUM 1). */
const THROTTLE_MS = 2_000;
/** The longest a rate-limited key is kept pending, whatever Bandcamp's `retry-after` asked for (review MEDIUM 2). */
const RATE_LIMIT_CAP_MS = 5 * 60_000;

const Record_ = z.object({
  version: z.literal(1), session: z.string().check(z.maxLength(80)),
  items: z.record(z.string(), z.number()), pending: z.record(z.string(), z.number()),
  syncNum: z.optional(z.number()), cartLength: z.optional(z.number()),
});
type CartRecord = z.infer<typeof Record_>;

export interface CartFlowDeps { fanId: number; now?: () => number; sleep?: (ms: number) => Promise<void>; doc?: Document | null }
export type AddResult =
  | { ok: true }
  | { ok: false; reason: "pending" | "inCart" | "failed" }
  | { ok: false; reason: "rate-limited"; retryAfterMs: number };

function debug(message: string): void {
  if (import.meta.env.DEV) console.debug(`[bandpass] cart: ${message}`);
}

export class CartFlow {
  private record: CartRecord;
  private session = "";
  private inFlight = new Set<string>();
  private listeners = new Set<() => void>();
  private now: () => number;
  private sleep: (ms: number) => Promise<void>;
  /** The next time this instance may post; shared across every key (review MEDIUM 1). */
  private nextPostAt = 0;
  /** Bandcamp's menubar count, moved on each add of ours (2026-11-11). */
  private menubar: ReturnType<typeof cartCount> | null;
  constructor(private d: CartFlowDeps) {
    this.menubar = d.doc ? cartCount(d.doc) : null;
    this.now = d.now ?? Date.now;
    this.sleep = d.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    this.record = this.empty("");
  }
  private empty(session: string): CartRecord { return { version: 1, session, items: {}, pending: {} }; }

  /** Reads the session id and the fan's memory; memory from another session is dropped. */
  async load(): Promise<void> {
    try {
      const got = await browser.storage.local.get([SESSION_KEY, CART_KEY(this.d.fanId)]);
      const s = got[SESSION_KEY] as { id?: unknown } | undefined;
      this.session = typeof s?.id === "string" ? s.id : "";
      const p = Record_.safeParse(got[CART_KEY(this.d.fanId)]);
      this.record = p.success && p.data.session === this.session && this.session ? p.data : this.empty(this.session);
    } catch (e) { debug(`load failed: ${(e as Error).name}`); this.record = this.empty(this.session); }
    this.notify();
  }
  private async save(): Promise<void> {
    if (!this.session) return; // no session id: the memory is this tab's only
    try { await browser.storage.local.set({ [CART_KEY(this.d.fanId)]: this.record }); } catch (e) { debug(`save failed: ${(e as Error).name}`); }
  }
  private async reread(): Promise<void> {
    try {
      const got = await browser.storage.local.get(CART_KEY(this.d.fanId));
      const p = Record_.safeParse(got[CART_KEY(this.d.fanId)]);
      if (p.success && p.data.session === this.session && this.session) this.record = p.data;
    } catch { /* keep what we have */ }
  }

  inCart(key: string): boolean { return key in this.record.items; }
  /** The stored value is the time the marker expires (a plain in-flight add, or a rate limit's `retryAfterMs`), not when it started. */
  pending(key: string): boolean { const until = this.record.pending[key]; return (until !== undefined && this.now() < until) || this.inFlight.has(key); }
  onChange(cb: () => void): () => void { this.listeners.add(cb); return () => this.listeners.delete(cb); }
  private notify(): void { for (const cb of this.listeners) { try { cb(); } catch { /* theirs */ } } }

  /** Reserves this instance's next post slot at least `THROTTLE_MS` after the last one; waits rather than refusing. */
  private async throttle(): Promise<void> {
    const wait = Math.max(0, this.nextPostAt - this.now());
    this.nextPostAt = Math.max(this.nextPostAt, this.now()) + THROTTLE_MS;
    if (wait > 0) await this.sleep(wait);
  }

  /** One add at the item's minimum; refuses while another tab's marker is fresh or the key is already in the cart. */
  async add(item: CartItem & { key: string }): Promise<AddResult> {
    const key = item.key;
    if (this.inFlight.has(key)) return { ok: false, reason: "pending" };
    await this.reread();
    if (this.inCart(key)) return { ok: false, reason: "inCart" };
    if (this.pending(key)) return { ok: false, reason: "pending" };
    this.inFlight.add(key);
    this.record.pending[key] = this.now() + PENDING_TTL_MS;
    await this.save(); this.notify();
    let result: AddResult = { ok: false, reason: "failed" };
    let keepPendingUntil: number | null = null;
    try {
      await this.throttle();
      const r = await addToCart({ itemType: item.itemType, itemId: item.itemId, bandId: item.bandId, unitPrice: item.unitPrice, ...(item.currency ? { currency: item.currency } : {}) }, { syncNum: this.record.syncNum ?? 1, cartLength: Object.keys(this.record.items).length });
      debug(`add ${item.itemType}: ${r.ok ? "ok" : `failed (${r.failure.kind})`}`);
      if (r.ok) {
        result = { ok: true };
        this.menubar?.added();
        // 012: a cart add, for the per-algorithm metrics.
        await noteAction(this.d.fanId, key, "cart", this.now());
        await this.reread();
        this.record.items[key] = this.now();
        if (typeof r.value.syncNum === "number") this.record.syncNum = r.value.syncNum;
        const keys = Object.keys(this.record.items);
        if (keys.length > MAX_ITEMS) for (const k of keys.sort((a, b) => this.record.items[a]! - this.record.items[b]!).slice(0, keys.length - MAX_ITEMS)) delete this.record.items[k];
      } else if (r.failure.kind === "rate-limited") {
        const retryAfterMs = Math.min(r.failure.retryAfterMs ?? RATE_LIMIT_CAP_MS, RATE_LIMIT_CAP_MS);
        keepPendingUntil = this.now() + retryAfterMs;
        result = { ok: false, reason: "rate-limited", retryAfterMs };
      }
    } catch (e) { debug(`add threw: ${(e as Error).name}`); }
    finally {
      if (keepPendingUntil !== null) this.record.pending[key] = keepPendingUntil; else delete this.record.pending[key];
      this.inFlight.delete(key);
      await this.save(); this.notify();
    }
    return result;
  }
}
