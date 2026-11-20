// What the person has heard, per fan: release and track key to the second it was first marked (011).
// Written by plays (the Bandpass player, Bandcamp's own player on the feed and on a release's own page) and, since
// 2026-11-20, by Mark all as seen once its Undo has passed: the person's rule, seen and heard are one mark. One record,
// capped like the seen record. Read live by the heard chip. Since 006 it syncs with the Bandpass server (src/sync/):
// a write that brought marks from another device says `from: "sync"`, so a page can light chips and move nothing.
import * as z from "zod/mini";
import { browser } from "wxt/browser";
import { SCHEDULER } from "../scheduler/config";

const KEY_SHAPE = /^[at]\d{1,16}$/;
const Schema = z.object({ writtenAt: z.number(), keys: z.record(z.string(), z.number()), from: z.optional(z.literal("sync")) });
export type Heard = Record<string, number>;
/** 2026-11-20: one track heard marks its album (011 AC-8), so a track card reads heard by its album's key too, wherever the album is known. */
export const heardWithAlbum = (has: (key: string) => boolean, key: string, albumId?: number): boolean =>
  has(key) || (key.startsWith("t") && albumId !== undefined && albumId > 0 && has(`a${albumId}`));
const key = (fanId: number) => `heard:${fanId}`;
const seededKey = (fanId: number) => `heard:seeded:${fanId}`;
const validFan = (fanId: number) => Number.isInteger(fanId) && fanId > 0;

export async function readHeard(fanId: number): Promise<Heard> {
  if (!validFan(fanId)) return {};
  try {
    const raw = await browser.storage.local.get(key(fanId));
    const p = Schema.safeParse(raw[key(fanId)]);
    return p.success ? p.data.keys : {};
  } catch { return {}; }
}

function capped(heard: Heard): Heard {
  const entries = Object.entries(heard);
  if (entries.length <= SCHEDULER.seenCap) return heard;
  entries.sort((a, b) => b[1] - a[1]);
  return Object.fromEntries(entries.slice(0, SCHEDULER.seenCap));
}

/**
 * Writes in this process run one after another, so a burst of marks never reads the same record and loses one
 * (the scheduler store's lesson). Across processes (the worker and a page's watcher) a lost write is still possible;
 * the next play of that release marks it again.
 */
let chain: Promise<unknown> = Promise.resolve();
function add(fanId: number, keys: string[], atSeconds: number): Promise<boolean> {
  const run = chain.then(() => addNow(fanId, keys, atSeconds), () => addNow(fanId, keys, atSeconds));
  chain = run.catch(() => undefined);
  return run;
}
/** Adds the keys not yet in the record; returns whether anything was written. */
async function addNow(fanId: number, keys: string[], atSeconds: number): Promise<boolean> {
  if (!validFan(fanId) || !Number.isFinite(atSeconds)) return false;
  const fresh = keys.filter((k) => typeof k === "string" && KEY_SHAPE.test(k));
  if (!fresh.length) return false;
  const current = await readHeard(fanId);
  const next = { ...current };
  let changed = false;
  for (const k of fresh) if (next[k] === undefined) { next[k] = atSeconds; changed = true; }
  if (!changed) return false;
  await browser.storage.local.set({ [key(fanId)]: { writtenAt: Date.now(), keys: capped(next) } });
  return true;
}

/**
 * 006: marks that arrived from another device, each with its own first-heard second. A key already here keeps its time.
 * Returns how many were new; nothing is written when none is.
 */
export function addSynced(fanId: number, marks: Array<[string, number]>): Promise<number> {
  const go = async (): Promise<number> => {
    if (!validFan(fanId)) return 0;
    const next = { ...(await readHeard(fanId)) };
    let added = 0;
    for (const [k, at] of marks) if (typeof k === "string" && KEY_SHAPE.test(k) && Number.isFinite(at) && at > 0 && next[k] === undefined) { next[k] = at; added++; }
    if (added) await browser.storage.local.set({ [key(fanId)]: { writtenAt: Date.now(), keys: capped(next), from: "sync" } });
    return added;
  };
  const run = chain.then(go, go);
  chain = run.catch(() => undefined);
  return run;
}

/** A play passed the threshold: the track's key, its release's and the card's, whichever are known. */
export async function markHeard(fanId: number, keys: string[], atSeconds: number): Promise<void> {
  await add(fanId, keys, atSeconds);
}

/** The one-time seed from plays remembered elsewhere (the listen log); false when this fan was already seeded. */
export async function seedHeard(fanId: number, keys: string[], atSeconds: number): Promise<boolean> {
  if (!validFan(fanId)) return false;
  try {
    const flag = await browser.storage.local.get(seededKey(fanId));
    if (flag[seededKey(fanId)]) return false;
    await add(fanId, keys, atSeconds);
    await browser.storage.local.set({ [seededKey(fanId)]: atSeconds });
    return true;
  } catch { return false; }
}

/** `fromSync`: the write brought marks from another device (006), so nothing on screen may move for it (BP-1). */
export function onHeardChanged(fanId: number, cb: (h: Heard, fromSync: boolean) => void): () => void {
  const listener = (changes: Record<string, { newValue?: unknown }>, area: string) => {
    if (area !== "local" || !(key(fanId) in changes)) return;
    const p = Schema.safeParse(changes[key(fanId)]?.newValue);
    cb(p.success ? p.data.keys : {}, p.success && p.data.from === "sync");
  };
  try { browser.storage.onChanged.addListener(listener); } catch { return () => undefined; }
  return () => { try { browser.storage.onChanged.removeListener(listener); } catch { /* gone */ } };
}

/** A surface's view of the record: one read, then the change event; `has` is false until the read lands and for an unknown fan. */
export function watchHeard(fanId: number, onChange: (fromSync: boolean) => void): { has(key: string): boolean; stop(): void } {
  let heard: Heard = {};
  let stopped = false;
  if (!validFan(fanId)) return { has: () => false, stop: () => undefined };
  const off = onHeardChanged(fanId, (h, fromSync) => { if (stopped) return; heard = h; onChange(fromSync); });
  void readHeard(fanId).then((h) => { if (stopped) return; heard = { ...h, ...heard }; onChange(false); }).catch(() => undefined);
  return { has: (k) => heard[k] !== undefined, stop: () => { stopped = true; off(); } };
}
