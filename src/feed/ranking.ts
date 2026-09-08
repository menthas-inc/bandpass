// Pure ranking: cards on the page plus what the walk and the stores know about
// them, in, an order and a hidden set out. No DOM writes, no storage; the caller
// applies it through the reorder adapter.
import type { StoryCard } from "../host/feed";
import type { Selection } from "./selectionStore";
import type { Seen } from "./seenStore";
import type { WalkedStory } from "./walkStore";

export interface RankContext {
  nowSeconds: number;
  /** The range's start; cards known to be older are hidden. */
  untilSeconds: number;
  owned: Set<string>;
  followedFans: Set<number>;
  /** Buyer lists by item key; `known` is true once the item's own list is stored. */
  collectors: Map<string, { fanIds: number[]; known: boolean }>;
  seen: Seen;
}
export interface RankOptions { fanCut?: number }
export interface FanRow { id: number; name: string; count: number; on: boolean }
export interface Ranked {
  ordered: HTMLElement[];
  hidden: Set<HTMLElement>;
  shown: number;
  total: number;
  /** Cards whose item list is stored, and not. */
  knownLists: number;
  unknownLists: number;
  /** Followed-fan counts by item key, for the badges. */
  following: Map<string, number>;
  /** Loaded cards hidden only for being older than the range. */
  olderHidden: number;
  fans: FanRow[];
  otherFans: number;
  otherCount: number;
}

interface Row { card: StoryCard; index: number; data: WalkedStory | null; following: number | null }

/** Pairs each card with the walked story of the same buyer and item, closest in feed order. */
function pair(cards: StoryCard[], walked: WalkedStory[]): Row[] {
  const pool = new Map<string, WalkedStory[]>();
  for (const w of walked) {
    const k = `${w.fanId}:${w.key}`;
    const list = pool.get(k) ?? [];
    list.push(w);
    pool.set(k, list);
  }
  for (const list of pool.values()) list.sort((a, b) => b.storyDate - a.storyDate);
  return cards.map((card, index) => ({ card, index, data: pool.get(`${card.fanId}:${card.key}`)?.shift() ?? null, following: null }));
}

export function rank(cards: StoryCard[], walked: WalkedStory[], selection: Selection, ctx: RankContext, opts: RankOptions = {}): Ranked {
  const fanCut = opts.fanCut ?? 20;
  const rows = pair(cards, walked);
  const bought = new Map<string, number>();
  for (const r of rows) bought.set(r.card.key, (bought.get(r.card.key) ?? 0) + 1);

  const following = new Map<string, number>();
  let knownLists = 0, unknownLists = 0;
  for (const r of rows) {
    const own = ctx.collectors.get(r.card.key);
    const albumKey = r.data && r.data.albumId && r.card.type === "t" ? `a${r.data.albumId}` : null;
    const album = albumKey ? ctx.collectors.get(albumKey) : undefined;
    if (own?.known) {
      const ids = new Set(own.fanIds);
      for (const id of album?.fanIds ?? []) ids.add(id);
      let n = 0;
      for (const id of ids) if (ctx.followedFans.has(id)) n++;
      r.following = n;
      following.set(r.card.key, n);
      knownLists++;
    } else unknownLists++;
  }

  const date = (r: Row) => r.data?.storyDate ?? Number.MAX_SAFE_INTEGER;
  const byIndex = (a: Row, b: Row) => a.index - b.index;
  const desc = (f: (r: Row) => number) => (a: Row, b: Row) => f(b) - f(a) || byIndex(a, b);
  const sorters: Record<Selection["order"], (a: Row, b: Row) => number> = {
    newest: (a, b) => date(b) - date(a) || byIndex(a, b),
    // Times bought ties on almost every item in a short range; supporters break the tie.
    bought: (a, b) => (bought.get(b.card.key) ?? 0) - (bought.get(a.card.key) ?? 0) || (b.data?.supporters ?? 0) - (a.data?.supporters ?? 0) || byIndex(a, b),
    supporters: desc((r) => r.data?.supporters ?? 0),
    price: desc((r) => r.data?.price ?? 0),
    following: (a, b) => {
      const ka = a.following !== null, kb = b.following !== null;
      if (ka !== kb) return ka ? -1 : 1;
      return (b.following ?? 0) - (a.following ?? 0) || byIndex(a, b);
    },
  };
  const ordered = rows.slice().sort(sorters[selection.order]);

  // Fans behind the loaded cards, ranked by count; names from the cards themselves.
  const counts = new Map<number, { name: string; count: number }>();
  for (const r of rows) {
    if (!r.card.fanId) continue;
    const e = counts.get(r.card.fanId) ?? { name: r.card.fanName, count: 0 };
    e.count++;
    if (!e.name) e.name = r.card.fanName;
    counts.set(r.card.fanId, e);
  }
  const rankedFans = Array.from(counts, ([id, e]) => ({ id, name: e.name, count: e.count })).sort((a, b) => b.count - a.count || a.id - b.id);
  const top = rankedFans.slice(0, fanCut);
  const tail = rankedFans.slice(fanCut);
  const topIds = new Set(top.map((f) => f.id));
  const fansOff = new Set(selection.fansOff);
  const fans: FanRow[] = top.map((f) => ({ ...f, on: !fansOff.has(f.id) }));

  const hidden = new Set<HTMLElement>();
  const older = new Set<HTMLElement>();
  const { filters } = selection;
  for (const r of rows) {
    const el = r.card.li;
    const d = r.data;
    if (d && d.storyDate < ctx.untilSeconds) { hidden.add(el); older.add(el); }
    if (filters.albumsOnly && r.card.type !== "a") hidden.add(el);
    if (filters.purchasable && d && !d.purchasable) hidden.add(el);
    if (filters.notOwned && ctx.owned.has(r.card.key)) hidden.add(el);
    if (fansOff.has(r.card.fanId)) hidden.add(el);
    if (selection.otherOff && r.card.fanId && !topIds.has(r.card.fanId)) hidden.add(el);
    if (selection.newOnly && ctx.seen[r.card.key] !== undefined) hidden.add(el);
  }

  return {
    ordered: ordered.map((r) => r.card.li),
    hidden,
    shown: rows.length - hidden.size,
    total: rows.length,
    knownLists, unknownLists, following, fans,
    olderHidden: older.size,
    otherFans: tail.length,
    otherCount: tail.reduce((n, f) => n + f.count, 0),
  };
}
