// The rail's persisted selection, per fan. Local only (BP-7); a reload always shows
// Bandcamp's order and the rail offers Rebuild for anything beyond live filters.
import * as z from "zod/mini";
import { browser } from "wxt/browser";

/** 2026-09-08: "Times bought" and "Price" removed at the person's request; stored values outside this list read as the default. */
/** 009: "similar" is Fans like you, the walk over 003's buyer lists (slice 0). */
/** 2026-11-10: "random", a shuffle drawn per page load and again on a second press; the seed is never stored. */
/** 026: `taste` sits beside Fans like you; the rail offers it only where the build has a server and Recommendations is on. */
export const ORDERS = ["newest", "following", "supporters", "released", "similar", "taste", "random"] as const;
export const RANGES = ["24h", "3d", "7d", "14d", "30d"] as const;
export type Order = (typeof ORDERS)[number];
export type Range = (typeof RANGES)[number];

const Schema = z.object({
  order: z.enum(ORDERS),
  range: z.enum(RANGES),
  filters: z.object({ notOwned: z.boolean(), purchasable: z.boolean(), albumsOnly: z.boolean() }),
  fansOff: z.array(z.number().check(z.int(), z.minimum(0))),
  otherOff: z.boolean(),
  newOnly: z.boolean(),
  /** Only release stories (nr, np); optional so selections stored before 2026-09-08 still read. */
  releasesOnly: z.optional(z.boolean()),
});
export type Selection = z.infer<typeof Schema>;

export const DEFAULT_SELECTION: Selection = Object.freeze({
  order: "newest", range: "24h", filters: { notOwned: false, purchasable: false, albumsOnly: false }, fansOff: [], otherOff: false, newOnly: false, releasesOnly: false,
}) as Selection;

/** Seconds each range reaches back. */
export const RANGE_SECONDS: Record<Range, number> = { "24h": 86_400, "3d": 3 * 86_400, "7d": 7 * 86_400, "14d": 14 * 86_400, "30d": 30 * 86_400 };
export const RANGE_DAYS: Record<Range, number> = { "24h": 1, "3d": 3, "7d": 7, "14d": 14, "30d": 30 };

const key = (fanId: number) => `selection:${fanId}`;

export function isDefaultSelection(s: Selection): boolean {
  return JSON.stringify(s) === JSON.stringify(DEFAULT_SELECTION);
}

export async function getSelection(fanId: number): Promise<Selection> {
  try {
    const raw = await browser.storage.local.get(key(fanId));
    const p = Schema.safeParse(raw[key(fanId)]);
    return p.success ? { ...DEFAULT_SELECTION, ...p.data } : DEFAULT_SELECTION;
  } catch { return DEFAULT_SELECTION; }
}

export async function setSelection(fanId: number, selection: Selection): Promise<void> {
  await browser.storage.local.set({ [key(fanId)]: selection });
}

export function onSelectionChanged(fanId: number, cb: (s: Selection) => void): () => void {
  const listener = (changes: Record<string, { newValue?: unknown }>, area: string) => {
    if (area !== "local" || !(key(fanId) in changes)) return;
    const p = Schema.safeParse(changes[key(fanId)]?.newValue);
    cb(p.success ? { ...DEFAULT_SELECTION, ...p.data } : DEFAULT_SELECTION);
  };
  browser.storage.onChanged.addListener(listener);
  return () => { try { browser.storage.onChanged.removeListener(listener); } catch { /* gone */ } };
}
