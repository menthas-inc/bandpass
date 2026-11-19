// Buyer lists per item: fan ids, a total, a completeness flag, two timestamps, and
// nothing else (003 AC-12). Local only, never synced (other people's purchases stay
// on the device, BP-3). Thirty-day window; a byte budget with least-recently-used
// eviction keeps the store bounded even with unlimitedStorage.
import * as z from "zod/mini";
import { browser } from "wxt/browser";
import type { Collectors } from "../host/supporters";
import { SCHEDULER } from "../scheduler/config";
import { isNew } from "./releaseCache";

const PREFIX = "collectors:";
const Id = z.number().check(z.int(), z.minimum(0));
const Entry = z.object({ fanIds: z.array(Id), total: Id, complete: z.boolean(), writtenAt: z.number(), lastUsedAt: z.number(), /** The item's band (009): an item attribute, so a recommendation can be asked for by release. */ bandId: z.optional(Id), /** The item's release date in ms when the release cache knew it at write time: a list of a release in its first fourteen days expires after seven days, not thirty (tweak 2026-09-14). */ releasedAt: z.optional(z.number()) });
export type CollectorsEntry = z.infer<typeof Entry>;
const live = (e: CollectorsEntry, now: number): boolean => now - e.writtenAt <= (e.releasedAt !== undefined && isNew(e.releasedAt, now) ? SCHEDULER.collectorsNewTtlMs : SCHEDULER.collectorsTtlMs);

export async function getCollectors(key: string, now = Date.now()): Promise<CollectorsEntry | null> {
  try {
    const raw = await browser.storage.local.get(PREFIX + key);
    const p = Entry.safeParse(raw[PREFIX + key]);
    if (!p.success || !live(p.data, now)) return null;
    if (now - p.data.lastUsedAt > 60_000) void browser.storage.local.set({ [PREFIX + key]: { ...p.data, lastUsedAt: now } }).catch(() => undefined);
    return p.data;
  } catch { return null; }
}

/** Bytes held by the buyer lists alone: the API where it exists, a JSON estimate where it does not. */
async function bytesInUse(keys: string[]): Promise<number> {
  if (!keys.length) return 0;
  try {
    const fn = (browser.storage.local as { getBytesInUse?: (k: string[]) => Promise<number> }).getBytesInUse;
    if (typeof fn === "function") return await fn.call(browser.storage.local, keys);
  } catch { /* estimate below */ }
  const raw = await browser.storage.local.get(keys);
  return keys.reduce((n, k) => n + k.length + JSON.stringify(raw[k] ?? null).length, 0);
}

async function evictUntilUnderBudget(): Promise<void> {
  const all = await browser.storage.local.get(null);
  const entries = Object.entries(all)
    .filter(([k]) => k.startsWith(PREFIX))
    .map(([k, v]) => ({ k, used: Entry.safeParse(v).success ? (v as CollectorsEntry).lastUsedAt : 0 }))
    .sort((a, b) => a.used - b.used);
  // Drop the least recently used tenth at a time until under budget or empty.
  while (entries.length && (await bytesInUse(entries.map((e) => e.k))) > SCHEDULER.collectorsBudgetBytes) {
    const drop = entries.splice(0, Math.max(1, Math.floor(entries.length / 10))).map((e) => e.k);
    await browser.storage.local.remove(drop);
  }
}

export async function putCollectors(key: string, value: Collectors, now = Date.now(), bandId?: number, releasedAt?: number): Promise<void> {
  const entry: CollectorsEntry = { fanIds: value.fanIds.slice(0, SCHEDULER.collectorsIdsCap), total: value.total, complete: value.complete, writtenAt: now, lastUsedAt: now, ...(bandId !== undefined && Number.isInteger(bandId) && bandId >= 0 ? { bandId } : {}), ...(releasedAt !== undefined && Number.isFinite(releasedAt) ? { releasedAt } : {}) };
  await evictUntilUnderBudget();
  try {
    await browser.storage.local.set({ [PREFIX + key]: entry });
  } catch {
    const all = await browser.storage.local.get(null);
    const keys = Object.keys(all).filter((k) => k.startsWith(PREFIX) && k !== PREFIX + key);
    await browser.storage.local.remove(keys.slice(0, Math.max(1, Math.floor(keys.length / 10))));
    try { await browser.storage.local.set({ [PREFIX + key]: entry }); } catch { if (import.meta.env.DEV) console.debug("[bandpass] collectors: write dropped"); }
  }
}

/** 020: a first-page read (the pass, Like this) never replaces a longer list already kept; the longer one stays as it is. */
export async function putCollectorsPage(key: string, value: Collectors, now = Date.now(), bandId?: number): Promise<void> {
  const kept = await getCollectors(key, now);
  // What the kept entry knew of the item (its band, a new release's shorter life) stays with the list that replaces it.
  if (!kept || kept.fanIds.length <= value.fanIds.length) await putCollectors(key, value, now, bandId ?? kept?.bandId, kept?.releasedAt);
}

/** A track's buyers are its own list plus its album's, since Bandcamp keeps them apart. `known` is true once the item's own list is stored. */
export async function unionCollectors(key: string, albumKey: string | null, now = Date.now()): Promise<{ fanIds: number[]; complete: boolean; known: boolean }> {
  const own = await getCollectors(key, now);
  const album = albumKey && albumKey !== key ? await getCollectors(albumKey, now) : null;
  const ids = new Set<number>(own?.fanIds ?? []);
  for (const id of album?.fanIds ?? []) ids.add(id);
  const complete = Boolean(own?.complete) && (albumKey === null || albumKey === key || Boolean(album?.complete));
  return { fanIds: Array.from(ids), complete, known: own !== null };
}

/** One storage read for many keys; touches nothing (the ranking reads often). */
export async function getCollectorsMany(keys: string[], now = Date.now()): Promise<Map<string, CollectorsEntry>> {
  const out = new Map<string, CollectorsEntry>();
  if (!keys.length) return out;
  try {
    const raw = await browser.storage.local.get(keys.map((k) => PREFIX + k));
    for (const k of keys) {
      const p = Entry.safeParse(raw[PREFIX + k]);
      if (p.success && live(p.data, now)) out.set(k, p.data);
    }
  } catch { /* empty */ }
  return out;
}

/** Every stored list, expired ones skipped: the graph's buyer side for slice 0 and the pass (009). */
export async function allCollectors(now = Date.now()): Promise<Map<string, CollectorsEntry>> {
  const out = new Map<string, CollectorsEntry>();
  try {
    // Chrome 130+ lists keys without their values; older Chrome reads everything once (host-page review 2026-09-10).
    const local = browser.storage.local as { getKeys?: () => Promise<string[]> };
    let keys: string[] | null = null;
    try { if (typeof local.getKeys === "function") keys = (await local.getKeys()).filter((k) => k.startsWith(PREFIX)); } catch { keys = null; }
    const raw = keys ? (keys.length ? await browser.storage.local.get(keys) : {}) : await browser.storage.local.get(null);
    for (const [k, v] of Object.entries(raw)) {
      if (!k.startsWith(PREFIX)) continue;
      const p = Entry.safeParse(v);
      if (p.success && live(p.data, now)) out.set(k.slice(PREFIX.length), p.data);
    }
  } catch { /* empty */ }
  return out;
}

export function onCollectorsChanged(cb: () => void): () => void {
  type Listener = Parameters<typeof browser.storage.onChanged.addListener>[0];
  const writtenAt = (v: unknown) => (v && typeof v === "object" ? (v as { writtenAt?: number }).writtenAt : undefined);
  const listener: Listener = (changes, area) => {
    if (area !== "local") return;
    if (Object.entries(changes).some(([k, c]) => k.startsWith(PREFIX) && writtenAt(c.newValue) !== writtenAt(c.oldValue))) cb();
  };
  browser.storage.onChanged.addListener(listener);
  return () => { try { browser.storage.onChanged.removeListener(listener); } catch { /* gone */ } };
}
