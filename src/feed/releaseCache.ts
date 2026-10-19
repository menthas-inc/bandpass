// Release projections in extension storage: thirty days, five hundred entries,
// least recently used out first. One url, the item's own page (2026-09-10 night); never a stream's.
import * as z from "zod/mini";
import { browser } from "wxt/browser";
import type { Release } from "../host/release";
import { SCHEDULER } from "../scheduler/config";

const PREFIX = "release:";
const Id = z.number().check(z.int(), z.minimum(0));
const Short = z.string().check(z.maxLength(400));
const ReleaseSchema = z.object({
  key: z.string().check(z.maxLength(40)), type: z.union([z.literal("a"), z.literal("t")]), id: Id, albumId: Id, bandId: Id,
  title: Short, artist: Short, trackCount: Id,
  tracks: z.array(z.object({ id: Id, title: Short, duration: Id, num: Id, price: z.optional(z.number()), streamable: z.optional(z.literal(false)) })).check(z.maxLength(1_000)),
  artId: Id, label: Short, releaseDate: Id,
  // The minimums and the currency (005); absent on entries written before them.
  price: z.optional(z.number()), currency: z.optional(z.string().check(z.regex(/^[A-Z]{3}$/))), purchasable: z.optional(z.boolean()), setPrice: z.optional(z.boolean()), preorder: z.optional(z.literal(true)), labelId: z.optional(Id),
  // The tags (009: the recommendation card's footer); absent on entries written before them.
  tags: z.optional(z.array(z.object({ name: Short, slug: z.string().check(z.maxLength(64)) })).check(z.maxLength(20))),
  bandImageId: z.optional(Id),
  // 014: no projection bump: an entry without it leads with track 1 until its next refresh, rather than every entry refetched at once.
  featuredTrackId: z.optional(Id),
  pageUrl: z.optional(z.string().check(z.maxLength(400), z.regex(/^https:\/\//))),
});
/**
 * Bumped when the projection's meaning changes (2: buyability from has_digital_download, 2026-09-09; 3: a track's streamable flag and the preorder flag, 011). An older
 * entry still reads, marked `stale`, so a card shows its tracks while the enrichment asks for one refresh; reading it
 * as a miss made a card wait forever when another tab on an older bundle kept answering in the old shape.
 */
const PROJECTION = 3;
/** A release date (ms) inside the last `releaseNewMs`, or ahead of now. */
export const isNew = (releasedAt: number, now: number): boolean => releasedAt > now - SCHEDULER.releaseNewMs;
const Entry = z.object({ v: z.optional(z.number()), writtenAt: z.number(), lastUsedAt: z.number(), release: ReleaseSchema });

export async function getRelease(key: string, now = Date.now()): Promise<(Release & { stale?: boolean }) | null> {
  try {
    const raw = await browser.storage.local.get(PREFIX + key);
    const p = Entry.safeParse(raw[PREFIX + key]);
    if (!p.success || now - p.data.writtenAt > SCHEDULER.releaseTtlMs) return null;
    if (now - p.data.lastUsedAt > 60_000) void browser.storage.local.set({ [PREFIX + key]: { ...p.data, lastUsedAt: now } }).catch(() => undefined);
    // A release in its first fourteen days, or dated ahead (a preorder), changes: its entry reads stale after a day (tweak 2026-09-14).
    const young = isNew(p.data.release.releaseDate * 1000, now) && now - p.data.writtenAt > SCHEDULER.releaseNewTtlMs;
    return p.data.v === PROJECTION && !young ? p.data.release : { ...p.data.release, stale: true };
  } catch {
    return null;
  }
}

/** 010: the label id and the tags the cache holds for these keys, in one read, touching nothing. */
export async function releaseFacets(keys: string[]): Promise<Map<string, { labelId?: number; tags?: string[] }>> {
  const out = new Map<string, { labelId?: number; tags?: string[] }>();
  if (!keys.length) return out;
  try {
    const raw = await browser.storage.local.get(keys.map((k) => PREFIX + k));
    for (const k of keys) {
      const p = Entry.safeParse(raw[PREFIX + k]); if (!p.success) continue;
      const r = p.data.release; const f: { labelId?: number; tags?: string[] } = {};
      if (r.labelId) f.labelId = r.labelId;
      if (r.tags?.length) f.tags = r.tags.map((t) => t.slug);
      if (f.labelId || f.tags) out.set(k, f);
    }
  } catch { /* empty */ }
  return out;
}

export async function releaseKeys(): Promise<string[]> {
  const all = await browser.storage.local.get(null);
  return Object.keys(all).filter((k) => k.startsWith(PREFIX)).map((k) => k.slice(PREFIX.length));
}

export async function putRelease(release: Release, now = Date.now()): Promise<void> {
  const all = await browser.storage.local.get(null);
  const entries = Object.entries(all).filter(([k]) => k.startsWith(PREFIX) && k !== PREFIX + release.key);
  if (entries.length >= SCHEDULER.releaseCap) {
    const sorted = entries
      .map(([k, v]) => ({ k, used: Entry.safeParse(v).success ? (v as { lastUsedAt: number }).lastUsedAt : 0 }))
      .sort((a, b) => a.used - b.used);
    const drop = sorted.slice(0, entries.length - SCHEDULER.releaseCap + 1).map((e) => e.k);
    await browser.storage.local.remove(drop);
  }
  const entry = { [PREFIX + release.key]: { v: PROJECTION, writtenAt: now, lastUsedAt: now, release } };
  try {
    await browser.storage.local.set(entry);
  } catch {
    // Quota: evict the oldest tenth and try once more; a second failure drops the value.
    const keys = await releaseKeys();
    await browser.storage.local.remove(keys.slice(0, Math.max(1, Math.floor(keys.length / 10))).map((k) => PREFIX + k));
    try { await browser.storage.local.set(entry); } catch { if (import.meta.env.DEV) console.debug("[bandpass] release cache: write dropped"); }
  }
}

/** Fires when a release lands in the cache (a new `writtenAt`), never on a least-recently-used touch. */
export function onReleasesChanged(cb: () => void): () => void {
  const writtenAt = (v: unknown) => (v && typeof v === "object" ? (v as { writtenAt?: number }).writtenAt : undefined);
  const listener = (changes: Record<string, { newValue?: unknown; oldValue?: unknown }>, area: string) => {
    if (area !== "local") return;
    if (Object.entries(changes).some(([k, c]) => k.startsWith("release:") && writtenAt(c.newValue) !== writtenAt(c.oldValue))) cb();
  };
  browser.storage.onChanged.addListener(listener);
  return () => { try { browser.storage.onChanged.removeListener(listener); } catch { /* context gone */ } };
}
