// What the person has heard, per fan: release and track key to the second it was first marked (011).
// Written only by plays: the Bandpass player, Bandcamp's own player on the feed and on a release's own
// page. Never by Mark all as seen, which writes the seen record the Unheard filter reads. One record,
// capped like the seen record, local only (never-sync, `heard:`). Read live by the heard chip.
import * as z from "zod/mini";
import { browser } from "wxt/browser";
import { SCHEDULER } from "../scheduler/config";

const KEY_SHAPE = /^[at]\d{1,16}$/;
const Schema = z.object({ writtenAt: z.number(), keys: z.record(z.string(), z.number()) });
export type Heard = Record<string, number>;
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

export function onHeardChanged(fanId: number, cb: (h: Heard) => void): () => void {
  const listener = (changes: Record<string, { newValue?: unknown }>, area: string) => {
    if (area !== "local" || !(key(fanId) in changes)) return;
    const p = Schema.safeParse(changes[key(fanId)]?.newValue);
    cb(p.success ? p.data.keys : {});
  };
  try { browser.storage.onChanged.addListener(listener); } catch { return () => undefined; }
  return () => { try { browser.storage.onChanged.removeListener(listener); } catch { /* gone */ } };
}

/** A surface's view of the record: one read, then the change event; `has` is false until the read lands and for an unknown fan. */
export function watchHeard(fanId: number, onChange: () => void): { has(key: string): boolean; stop(): void } {
  let heard: Heard = {};
  let stopped = false;
  if (!validFan(fanId)) return { has: () => false, stop: () => undefined };
  const off = onHeardChanged(fanId, (h) => { if (stopped) return; heard = h; onChange(); });
  void readHeard(fanId).then((h) => { if (stopped) return; heard = { ...h, ...heard }; onChange(); }).catch(() => undefined);
  return { has: (k) => heard[k] !== undefined, stop: () => { stopped = true; off(); } };
}
