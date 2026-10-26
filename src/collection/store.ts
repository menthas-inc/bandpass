// The sorting store (013 AC-15): one fan's collection as read for sorting, per page fan, in
// purchase order, for thirty days. Public catalogue fields only: never a purchase date, a
// cursor, a private item, the fan's name or slug, or the viewer's own ownership. Never synced
// (`fancoll:` in the registry), cleared by Forget, swept at thirty days, and bounded by a byte
// budget that evicts the least recently opened fan first.
import * as z from "zod/mini";
import { browser } from "wxt/browser";
import { SCHEDULER } from "../scheduler/config";

const PREFIX = "fancoll:";
const COPY_KEY = /^fancoll:\d{1,16}$/;
const Id = z.number().check(z.int(), z.minimum(0), z.maximum(2 ** 53));
const Short = z.string().check(z.maxLength(400));
/** The release's own page on its Bandcamp subdomain; the adapter validated it, the store checks again. */
const RELEASE_URL = /^https:\/\/[a-z0-9-]{1,63}\.bandcamp\.com\/(album|track)\/[A-Za-z0-9._~%-]{1,200}$/;

const Item = z.object({
  key: z.string().check(z.regex(/^[at]\d{1,16}$/)), type: z.union([z.literal("a"), z.literal("t")]), id: Id, bandId: Id, albumId: Id, artId: Id, featuredTrackId: Id,
  title: Short, artist: Short, url: z.optional(z.string()), supporters: z.number().check(z.int(), z.minimum(-1)),
  purchasable: z.boolean(), preorder: z.boolean(), trackCount: z.optional(Id), labelId: Id, genreId: Id,
});
export type CollectionItem = z.infer<typeof Item>;
const Copy = z.object({ v: z.literal(1), readAt: z.number(), openedAt: z.number(), complete: z.boolean(), count: Id, items: z.array(z.unknown()) });
export interface CollectionCopy { v: 1; readAt: number; openedAt: number; complete: boolean; /** The page's collection count when read. */ count: number; items: CollectionItem[] }

const key = (pageFanId: number) => `${PREFIX}${pageFanId}`;

/** Names every field it keeps (008's rule): whatever else a caller hands in is dropped here. */
function clean(raw: unknown): CollectionItem | null {
  const p = Item.safeParse(raw);
  if (!p.success || p.data.key !== `${p.data.type}${p.data.id}`) return null;
  const d = p.data;
  return {
    key: d.key, type: d.type, id: d.id, bandId: d.bandId, albumId: d.albumId, artId: d.artId, featuredTrackId: d.featuredTrackId,
    title: d.title, artist: d.artist, ...(d.url && RELEASE_URL.test(d.url) ? { url: d.url } : {}), supporters: d.supporters,
    purchasable: d.purchasable, preorder: d.preorder, ...(d.trackCount !== undefined ? { trackCount: d.trackCount } : {}), labelId: d.labelId, genreId: d.genreId,
  };
}
const items = (raw: unknown[]): CollectionItem[] => raw.map(clean).filter((i): i is CollectionItem => i !== null);
const fresh = (c: { readAt: number }, now: number) => now - c.readAt <= SCHEDULER.fanCollTtlMs;

export async function readCopy(pageFanId: number, now = Date.now()): Promise<CollectionCopy | null> {
  try {
    const raw = (await browser.storage.local.get(key(pageFanId)))[key(pageFanId)];
    const p = Copy.safeParse(raw);
    if (!p.success || !fresh(p.data, now)) return null;
    return { ...p.data, items: items(p.data.items) };
  } catch { return null; }
}

/** The copies only: Chrome 130+ lists keys without their values, so the profile's other stores are never read whole (host-page and security reviews); older Chrome reads everything once. */
async function copyEntries(): Promise<Array<[string, unknown]>> {
  const local = browser.storage.local as { getKeys?: () => Promise<string[]> };
  let keys: string[] | null = null;
  try { if (typeof local.getKeys === "function") keys = (await local.getKeys()).filter((k) => COPY_KEY.test(k)); } catch { keys = null; }
  const got = keys ? (keys.length ? await browser.storage.local.get(keys) : {}) : await browser.storage.local.get(null);
  return Object.entries(got).filter(([k]) => COPY_KEY.test(k));
}
/** Every stored copy's key with its size and last opening, for the budget. */
async function copies(): Promise<Array<{ k: string; bytes: number; openedAt: number }>> {
  return (await copyEntries()).map(([k, v]) => ({ k, bytes: k.length + JSON.stringify(v ?? null).length, openedAt: (v as { openedAt?: number } | null)?.openedAt ?? 0 }));
}

export async function writeCopy(pageFanId: number, copy: CollectionCopy, now = Date.now(), budget = SCHEDULER.fanCollStoreBytes): Promise<void> {
  try {
    const value: CollectionCopy = { v: 1, readAt: copy.readAt, openedAt: copy.openedAt || now, complete: copy.complete, count: copy.count, items: items(copy.items) };
    const k = key(pageFanId);
    const size = k.length + JSON.stringify(value).length;
    const others = (await copies()).filter((c) => c.k !== k).sort((a, b) => a.openedAt - b.openedAt);
    let total = others.reduce((n, c) => n + c.bytes, 0) + size;
    const evict: string[] = [];
    for (const c of others) { if (total <= budget) break; evict.push(c.k); total -= c.bytes; }
    if (evict.length) await browser.storage.local.remove(evict);
    await browser.storage.local.set({ [k]: value });
  } catch { /* storage refused: the sort still runs from what this page holds */ }
}

/** A collection that turned private, or a copy that must not stand: gone at once (013 AC-6). */
export async function dropCopy(pageFanId: number): Promise<void> {
  try { await browser.storage.local.remove(key(pageFanId)); } catch { /* the sweep takes it */ }
}

/** The fan was opened: their copy is the last to go under the budget. */
export async function touchCopy(pageFanId: number, now = Date.now()): Promise<void> {
  try {
    const k = key(pageFanId);
    const raw = (await browser.storage.local.get(k))[k];
    // Rebuilt from the named fields, never spread: nothing a past or future version left rides along (security review).
    const c = Copy.safeParse(raw);
    if (c.success) await browser.storage.local.set({ [k]: { v: 1, readAt: c.data.readAt, openedAt: now, complete: c.data.complete, count: c.data.count, items: items(c.data.items) } });
  } catch { /* nothing to touch */ }
}

const SWEPT = `${PREFIX}swept`;
const SWEEP_EVERY_MS = 24 * 3_600_000;
/** Drops every copy older than thirty days, whether or not the fan is opened again (AC-15). At most once a day: it reads
 *  every copy (up to the 20 MB budget), and the worker starts on every wake; that read held it for seconds (2026-10-20). */
export async function sweepCopies(now = Date.now()): Promise<number> {
  try {
    const at = (await browser.storage.local.get(SWEPT))[SWEPT];
    if (typeof at === "number" && now - at >= 0 && now - at < SWEEP_EVERY_MS) return 0;
    await browser.storage.local.set({ [SWEPT]: now });
    const gone = (await copyEntries()).filter(([, v]) => !(Copy.safeParse(v).success && fresh(v as { readAt: number }, now))).map(([k]) => k);
    if (gone.length) await browser.storage.local.remove(gone);
    return gone.length;
  } catch { return 0; }
}

/** `newer` is newest first, as read since the copy; it goes ahead of the copy, deduped by key. `reachedKnown` once it holds an item the copy has: purchase order means everything past it is known too. */
export function mergeNewer(copy: CollectionItem[], newer: CollectionItem[]): { items: CollectionItem[]; reachedKnown: boolean } {
  const known = new Set(copy.map((i) => i.key));
  const seen = new Set<string>();
  const head: CollectionItem[] = [];
  let reachedKnown = false;
  for (const i of newer) {
    if (known.has(i.key)) { reachedKnown = true; continue; }
    if (seen.has(i.key)) continue;
    seen.add(i.key); head.push(i);
  }
  return { items: [...head, ...copy], reachedKnown };
}

const AUTO = "fancoll:auto";
const HOUR = 3_600_000;
/** How many fans were read on their own in the last hour (013 AC-4): call-start times only, no fan ids. */
export async function autoFansInHour(now = Date.now()): Promise<number> {
  try {
    const raw = (await browser.storage.local.get(AUTO))[AUTO];
    return Array.isArray(raw) ? raw.filter((t) => typeof t === "number" && now - t < HOUR).length : 0;
  } catch { return 0; }
}
export async function noteAutoRead(now = Date.now()): Promise<void> {
  try {
    const raw = (await browser.storage.local.get(AUTO))[AUTO];
    const kept = (Array.isArray(raw) ? raw : []).filter((t): t is number => typeof t === "number" && now - t < HOUR);
    await browser.storage.local.set({ [AUTO]: [...kept, now] });
  } catch { /* the cap is a courtesy; a lost write reads one more fan */ }
}
