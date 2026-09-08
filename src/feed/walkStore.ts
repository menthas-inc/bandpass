// Walked stories per fan, in a reduced shape: ids, dates, prices, flags. No names,
// titles or urls (003 AC-6, AC-18). Local only, never synced: this is a copy of a
// feed, which BP-3 keeps on the device. Thirty-day window by story date, capped.
import * as z from "zod/mini";
import { browser } from "wxt/browser";
import type { Story } from "../host/stories";
import { SCHEDULER } from "../scheduler/config";

const Id = z.number().check(z.int(), z.minimum(0));
const Short = z.string().check(z.maxLength(8));
const Walked = z.object({
  key: z.string().check(z.regex(/^[at]\d{1,16}$/)), storyType: Short, storyDate: Id, fanId: Id,
  itemType: z.union([z.literal("a"), z.literal("t")]), itemId: Id, albumId: Id, bandId: Id, artId: Id, featuredTrackId: Id,
  price: z.number(), currency: Short, purchasable: z.boolean(), preorder: z.boolean(), supporters: Id,
});
export type WalkedStory = z.infer<typeof Walked>;
const Record_ = z.object({ writtenAt: z.number(), oldest: z.nullable(Id), newest: z.nullable(Id), end: z.boolean(), stories: z.array(Walked) });

export interface Walk { oldest: number | null; newest: number | null; end: boolean; stories: WalkedStory[] }

const key = (fanId: number) => `walk:${fanId}`;
/** One buyer, one item, one moment: the story's identity. */
export const storyId = (s: Pick<WalkedStory, "fanId" | "key" | "storyDate">): string => `${s.fanId}:${s.key}:${s.storyDate}`;

export function toWalked(s: Story): WalkedStory {
  return {
    key: s.key, storyType: s.type.slice(0, 8), storyDate: s.storyDate, fanId: s.fan.id,
    itemType: s.item.type, itemId: s.item.id, albumId: s.albumId, bandId: s.band.id, artId: s.artId, featuredTrackId: s.featuredTrack?.id ?? 0,
    price: s.price, currency: s.currency.slice(0, 8), purchasable: s.purchasable, preorder: s.preorder, supporters: s.supporters,
  };
}

export async function readWalk(fanId: number): Promise<Walk> {
  try {
    const raw = await browser.storage.local.get(key(fanId));
    const p = Record_.safeParse(raw[key(fanId)]);
    return p.success ? { oldest: p.data.oldest, newest: p.data.newest, end: p.data.end, stories: p.data.stories } : { oldest: null, newest: null, end: false, stories: [] };
  } catch { return { oldest: null, newest: null, end: false, stories: [] }; }
}

/** Merges a page into the record: dedupe by identity, newest first, window and cap applied. */
export async function appendWalk(fanId: number, stories: WalkedStory[], cursor: { oldest: number; end: boolean }, nowSeconds = Math.floor(Date.now() / 1000)): Promise<Walk> {
  const current = await readWalk(fanId);
  const byId = new Map<string, WalkedStory>();
  for (const s of [...current.stories, ...stories]) byId.set(storyId(s), s);
  const floor = nowSeconds - SCHEDULER.walkWindowMs / 1000;
  const merged = Array.from(byId.values()).filter((s) => s.storyDate >= floor).sort((a, b) => b.storyDate - a.storyDate).slice(0, SCHEDULER.walkCap);
  const oldest = current.oldest === null ? cursor.oldest : Math.min(current.oldest, cursor.oldest);
  const newestSeen = merged.length ? merged[0]!.storyDate : null;
  const newest = current.newest === null ? newestSeen : Math.max(current.newest, newestSeen ?? 0);
  const next: Walk = { oldest, newest, end: cursor.end || current.end, stories: merged };
  await browser.storage.local.set({ [key(fanId)]: { writtenAt: nowSeconds * 1000, ...next } });
  return next;
}
