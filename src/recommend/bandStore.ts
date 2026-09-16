// The band store (010 AC-5, AC-10): `band:<bandId>` in chrome.storage.local, 008's prefix (in the never-sync
// registry) with the record widened to v2. Two freshness windows (a day while the band released inside 90 days,
// seven days otherwise), a tombstone for a band that answers 404, and eviction past the cap or the byte budget
// to a check record that keeps the freshness rule, so an evicted band is not re-asked every pass.
import * as z from "zod/mini";
import { browser } from "wxt/browser";
import { SCHEDULER } from "../scheduler/config";
import type { BandDetails } from "../host/band";

const PREFIX = "band:";
const key = (id: number) => `${PREFIX}${id}`;
const Id = z.number().check(z.int(), z.minimum(0));
const Short = z.string().check(z.maxLength(400));
const Release = z.object({ itemId: Id, type: z.enum(["a", "t"]), title: Short, artist: Short, artId: Id, releasedAt: z.nullable(z.number()), bandId: Id });
const Entry = z.object({ v: z.literal(2), checkedAt: z.number(), newestAt: z.nullable(z.number()), name: z.optional(Short), kind: z.optional(z.enum(["artist", "label", "unknown"])), gone: z.optional(z.literal(true)), evicted: z.optional(z.literal(true)), count: z.optional(Id), releases: z.optional(z.array(Release).check(z.maxLength(20))) });
export interface BandRecord { id: number; checkedAt: number; newestAt: number | null; name: string; kind: "artist" | "label" | "unknown"; gone?: true; evicted?: true; releases: z.infer<typeof Release>[] }

const fromEntry = (id: number, e: z.infer<typeof Entry>): BandRecord => ({ id, checkedAt: e.checkedAt, newestAt: e.newestAt, name: e.name ?? "", kind: e.kind ?? "unknown", ...(e.gone ? { gone: true as const } : {}), ...(e.evicted ? { evicted: true as const } : {}), releases: e.releases ?? [] });

export async function getBand(id: number, _now = Date.now()): Promise<BandRecord | null> {
  void _now;
  try {
    const raw = await browser.storage.local.get(key(id));
    const p = Entry.safeParse(raw[key(id)]);
    return p.success ? fromEntry(id, p.data) : null;
  } catch { return null; }
}

/** Fresh: asked within the active window when the band released inside the last 90 days, the quiet window otherwise; a tombstone or a check record follows the quiet window. */
export function bandFresh(r: BandRecord, now: number): boolean {
  const active = !r.gone && !r.evicted && r.newestAt !== null && now - r.newestAt <= SCHEDULER.bandActiveWindowMs;
  return now - r.checkedAt < (active ? SCHEDULER.bandFreshActiveMs : SCHEDULER.bandFreshQuietMs);
}

export async function putBand(b: BandDetails, now = Date.now()): Promise<void> {
  const releases = b.releases.map((r) => ({ itemId: Number(r.key.slice(1)), type: r.type, title: r.title, artist: r.artist, artId: r.artId, releasedAt: r.releasedAt, bandId: r.bandId }));
  const newestAt = releases.reduce<number | null>((m, r) => (r.releasedAt !== null && (m === null || r.releasedAt > m) ? r.releasedAt : m), null);
  const entry: z.infer<typeof Entry> = { v: 2, checkedAt: now, newestAt, name: b.name, kind: b.kind, count: releases.length, releases };
  try { await browser.storage.local.set({ [key(b.id)]: entry }); } catch { /* the next pass asks again */ }
}

/** A write followed by the sweep, the pass's way in: the store stays under its cap and budget (security review 2026-09-14).
    `sweep: false` skips the sweep (a full read of the store): the caller sweeps every so many puts (host-page review 2026-09-15). */
export async function storeBand(b: BandDetails, now = Date.now(), o: { cap?: number; budgetBytes?: number; sweep?: boolean } = {}): Promise<void> {
  await putBand(b, now);
  if (o.sweep !== false) await evictBands(now, o);
}

export async function tombstoneBand(id: number, now = Date.now()): Promise<void> {
  try { await browser.storage.local.set({ [key(id)]: { v: 2, checkedAt: now, newestAt: null, gone: true } satisfies z.infer<typeof Entry> }); } catch { /* fine */ }
}

async function readAll(): Promise<Array<[number, z.infer<typeof Entry>]>> {
  const local = browser.storage.local as { getKeys?: () => Promise<string[]> };
  let keys: string[] | null = null;
  try { if (typeof local.getKeys === "function") keys = (await local.getKeys()).filter((k) => k.startsWith(PREFIX)); } catch { keys = null; }
  const raw = keys ? (keys.length ? await browser.storage.local.get(keys) : {}) : await browser.storage.local.get(null);
  const out: Array<[number, z.infer<typeof Entry>]> = [];
  for (const [k, v] of Object.entries(raw)) {
    if (!k.startsWith(PREFIX)) continue;
    const id = Number(k.slice(PREFIX.length)); const p = Entry.safeParse(v);
    if (Number.isInteger(id) && p.success) out.push([id, p.data]);
  }
  return out;
}

/** Every record, tombstones and check records included: the pass's freshness map, one read per run. */
export async function allBandRecords(_now = Date.now()): Promise<Map<number, BandRecord>> {
  void _now;
  const out = new Map<number, BandRecord>();
  try { for (const [id, e] of await readAll()) out.set(id, fromEntry(id, e)); } catch { /* empty */ }
  return out;
}

/** Every full record (not a tombstone, not a check record), by id. */
export async function allBands(_now = Date.now()): Promise<Map<number, BandRecord>> {
  void _now;
  const out = new Map<number, BandRecord>();
  try { for (const [id, e] of await readAll()) if (!e.gone && !e.evicted) out.set(id, fromEntry(id, e)); } catch { /* empty */ }
  return out;
}

/** Past the cap or the byte budget, the least recently checked full records collapse to `{ v, checkedAt, evicted }`. */
export async function evictBands(_now = Date.now(), o: { cap?: number; budgetBytes?: number } = {}): Promise<number> {
  void _now;
  const cap = o.cap ?? SCHEDULER.bandCap, budget = o.budgetBytes ?? SCHEDULER.bandBudgetBytes;
  try {
    const all = (await readAll()).filter(([, e]) => !e.gone && !e.evicted).sort((a, b) => a[1].checkedAt - b[1].checkedAt);
    let bytes = all.reduce((n, [, e]) => n + JSON.stringify(e).length, 0);
    const collapse: Record<string, z.infer<typeof Entry>> = {};
    let n = 0;
    for (const [id, e] of all) {
      if (all.length - n <= cap && bytes <= budget) break;
      collapse[key(id)] = { v: 2, checkedAt: e.checkedAt, newestAt: null, evicted: true };
      bytes -= JSON.stringify(e).length; n++;
    }
    if (n) await browser.storage.local.set(collapse);
    return n;
  } catch { return 0; }
}
