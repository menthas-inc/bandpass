// What the person has heard, per fan: story key to the second it was marked. One
// record, capped, local only (003 AC-15). Written by the player observer and by
// Mark all as seen; read live by New only.
import * as z from "zod/mini";
import { browser } from "wxt/browser";
import { SCHEDULER } from "../scheduler/config";

const Schema = z.object({ writtenAt: z.number(), keys: z.record(z.string(), z.number()) });
export type Seen = Record<string, number>;
const key = (fanId: number) => `seen:${fanId}`;

export async function readSeen(fanId: number): Promise<Seen> {
  try {
    const raw = await browser.storage.local.get(key(fanId));
    const p = Schema.safeParse(raw[key(fanId)]);
    return p.success ? p.data.keys : {};
  } catch { return {}; }
}

function capped(seen: Seen): Seen {
  const entries = Object.entries(seen);
  if (entries.length <= SCHEDULER.seenCap) return seen;
  entries.sort((a, b) => b[1] - a[1]);
  return Object.fromEntries(entries.slice(0, SCHEDULER.seenCap));
}

export async function replaceSeen(fanId: number, seen: Seen, now = Date.now()): Promise<void> {
  await browser.storage.local.set({ [key(fanId)]: { writtenAt: now, keys: capped(seen) } });
}

export async function markSeen(fanId: number, storyKey: string, atSeconds: number): Promise<void> {
  const current = await readSeen(fanId);
  if (current[storyKey] !== undefined) return;
  await replaceSeen(fanId, { ...current, [storyKey]: atSeconds });
}

/** Marks every key; returns the previous record so the caller can offer undo. */
export async function markAllSeen(fanId: number, keys: string[], atSeconds: number): Promise<Seen> {
  const previous = await readSeen(fanId);
  const next = { ...previous };
  for (const k of keys) if (next[k] === undefined) next[k] = atSeconds;
  await replaceSeen(fanId, next);
  return previous;
}

export function onSeenChanged(fanId: number, cb: (s: Seen) => void): () => void {
  const listener = (changes: Record<string, { newValue?: unknown }>, area: string) => {
    if (area !== "local" || !(key(fanId) in changes)) return;
    const p = Schema.safeParse(changes[key(fanId)]?.newValue);
    cb(p.success ? p.data.keys : {});
  };
  browser.storage.onChanged.addListener(listener);
  return () => { try { browser.storage.onChanged.removeListener(listener); } catch { /* gone */ } };
}
