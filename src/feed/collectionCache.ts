// The fan's collection summary, cached per fan id for six hours. Bandcamp's own page
// fetches this 1,600-item payload on every load; Bandpass must not double that.
import * as z from "zod/mini";
import { browser } from "wxt/browser";
import { fetchCollection, type Collection } from "../host/collection";
import { SCHEDULER } from "../scheduler/config";
import { noteAction, noteWishlist } from "../recommend/metrics";

const key = (fanId: number) => `collection:${fanId}`;
const Entry = z.object({ writtenAt: z.number(), owned: z.array(z.string()), wishlisted: z.array(z.string()), following: z.array(z.number()), /** 009: purchase times per owned key; absent on entries written before. */ purchasedAt: z.optional(z.record(z.string(), z.number())), bandIds: z.optional(z.record(z.string(), z.number())) });

const inflight = new Map<number, Promise<Collection | null>>();

export async function collection(fanId: number, now = Date.now()): Promise<Collection | null> {
  try {
    const raw = await browser.storage.local.get(key(fanId));
    const p = Entry.safeParse(raw[key(fanId)]);
    if (p.success && now - p.data.writtenAt <= SCHEDULER.collectionTtlMs) return { fanId, owned: p.data.owned, wishlisted: p.data.wishlisted, following: p.data.following, purchasedAt: p.data.purchasedAt ?? {}, bandIds: p.data.bandIds ?? {} };
  } catch { /* fall through to fetch */ }
  const pending = inflight.get(fanId);
  if (pending) return pending;
  const job = (async () => {
    const r = await fetchCollection();
    if (!r.ok || r.value.fanId !== fanId) return null;
    await browser.storage.local.set({ [key(fanId)]: { writtenAt: now, owned: r.value.owned, wishlisted: r.value.wishlisted, following: r.value.following, purchasedAt: r.value.purchasedAt, bandIds: r.value.bandIds } });
    // 012: the wishlist as fetched: what is new since the last sight is an add, for the per-algorithm metrics.
    await noteWishlist(fanId, r.value.wishlisted, now);
    return r.value;
  })().finally(() => inflight.delete(fanId));
  inflight.set(fanId, job);
  return job;
}

/** A wishlist press mirrored into the stored summary, in place: no refetch of the 1,600-item payload per heart (host-page review 2026-09-14 evening). A missing or stale entry is left alone. */
export async function patchCollection(fanId: number, itemKey: string, wishlisted: boolean): Promise<void> {
  try {
    const raw = await browser.storage.local.get(key(fanId));
    const p = Entry.safeParse(raw[key(fanId)]);
    if (!p.success) return;
    const list = p.data.wishlisted.filter((k) => k !== itemKey);
    if (wishlisted) list.push(itemKey);
    await browser.storage.local.set({ [key(fanId)]: { ...p.data, wishlisted: list } });
    if (wishlisted) await noteAction(fanId, itemKey, "wishlist", Date.now());
  } catch { /* the next fetch settles it */ }
}

export async function invalidateCollection(fanId: number): Promise<void> {
  await browser.storage.local.remove(key(fanId));
}

/** The stored summary without a fetch (009: the worker reads it for a snapshot and never calls Bandcamp). */
export async function readCollection(fanId: number, now = Date.now()): Promise<Collection | null> {
  try {
    const raw = await browser.storage.local.get(key(fanId));
    const p = Entry.safeParse(raw[key(fanId)]);
    if (p.success && now - p.data.writtenAt <= SCHEDULER.collectionTtlMs * 4) return { fanId, owned: p.data.owned, wishlisted: p.data.wishlisted, following: p.data.following, purchasedAt: p.data.purchasedAt ?? {}, bandIds: p.data.bandIds ?? {} };
  } catch { /* none */ }
  return null;
}
