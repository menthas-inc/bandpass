// Pure ranking: cards on the page plus what the walk and the stores know about
// them, in, an order and a hidden set out. No DOM writes, no storage; the caller
// applies it through the reorder adapter.
import { RELEASE_STORY_TYPES, type StoryCard } from "../host/feed";
import type { Selection } from "./selectionStore";
import type { Seen } from "./seenStore";
import type { WalkedStory } from "./walkStore";
import { playsCard, type PlayingCard } from "../player/run";
import { shuffleValue } from "../shuffle";
import { heardWithAlbum } from "./heardStore";
import { tasteKey } from "../taste/client";

export interface RankContext {
  nowSeconds: number;
  /** The range's start; cards known to be older are hidden. */
  untilSeconds: number;
  owned: Set<string>;
  followedFans: Set<number>;
  /** Buyer lists by item key; `known` is true once the item's own list is stored. */
  collectors: Map<string, { fanIds: number[]; known: boolean }>;
  seen: Seen;
  /** Release dates (unix seconds) by card key, from the release cache; absent when the caller has none (2026-09-08). */
  releaseDates?: Map<string, number>;
  /** What the Bandpass player plays: "unheard only" never hides its card, even once the ten-second rule has marked it seen (tweak 2026-09-09). */
  playing?: PlayingCard;
  /** 009 slice 0: the walk's rank per story key (0 first); a key it did not score sorts after, in Bandcamp's order. */
  similar?: Map<string, number>;
  /** 026: the fan's score by `tasteKey` (a track by its album's when `albumOf` knows it); a card with none sorts after, in Bandcamp's order. */
  taste?: ReadonlyMap<string, number>;
  /** 2026-11-20: a track card's album, when known: a card is unheard only while neither it nor its album is heard. */
  albumOf?: (key: string) => number | undefined;
  /** 033: the scene filter's verdict on a card's key (false hides it); absent, it keeps every card. */
  scene?: (key: string) => boolean;
}
export interface RankOptions { fanCut?: number; /** The order's other direction (2026-10-07): fewest first, oldest first, last first; unknown values stay last, ties stay by position. */ reversed?: boolean; /** Which shuffle Random shows. */ seed?: number }
export interface FanRow { id: number; name: string; count: number; on: boolean; avatarUrl?: string }
export interface Ranked {
  ordered: HTMLElement[];
  hidden: Set<HTMLElement>;
  shown: number;
  total: number;
  /** Cards whose item list is stored, and not. */
  knownLists: number;
  unknownLists: number;
  /** Cards whose release date is cached, and not (the release-date order). */
  knownDates: number;
  unknownDates: number;
  /** Followed-fan counts by item key, for the badges. */
  following: Map<string, number>;
  /** Loaded cards hidden only for being older than the range. */
  olderHidden: number;
  /** Release stories (nr, np) among the cards, hidden or not. */
  releases: number;
  /** 026 AC-3: the shown cards that have a taste score. */
  scored: number;
  /** Cards hidden as a second story of an item already shown (the person, 2026-09-14): the latest story stands. */
  duplicates: number;
  /** How many cards each of the three filters would keep on its own: the count on its rail row. */
  counts: { notOwned: number; purchasable: number; albumsOnly: number };
  fans: FanRow[];
  otherFans: number;
  otherCount: number;
}

interface Row { card: StoryCard; index: number; data: WalkedStory | null; following: number | null; released: number | null }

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
  return cards.map((card, index) => ({ card, index, data: pool.get(`${card.fanId}:${card.key}`)?.shift() ?? null, following: null, released: null }));
}

export function rank(cards: StoryCard[], walked: WalkedStory[], selection: Selection, ctx: RankContext, opts: RankOptions = {}): Ranked {
  const fanCut = opts.fanCut ?? 20;
  const rows = pair(cards, walked);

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
  const desc = (f: (r: Row) => number, d = 1) => (a: Row, b: Row) => d * (f(b) - f(a)) || byIndex(a, b);
  let knownDates = 0, unknownDates = 0;
  for (const r of rows) {
    const d = ctx.releaseDates?.get(r.card.key);
    if (d !== undefined) { r.released = d; knownDates++; } else unknownDates++;
  }
  const tasteOf = (r: Row) => ctx.taste?.get(tasteKey({ key: r.card.key, albumId: ctx.albumOf?.(r.card.key) }));
  // `dir` is the order's direction (2026-10-07): -1 reverses the term alone; what is unknown stays last and ties stay by position.
  const dir = opts.reversed ? -1 : 1;
  // One draw per item and buyer: two stories of one release are two cards.
  const shuffle = selection.order === "random" ? new Map(rows.map((r) => [r, shuffleValue(`${r.card.key}:${r.card.fanId}`, opts.seed ?? 0)])) : null;
  const sorters: Record<Selection["order"], (a: Row, b: Row) => number> = {
    random: (a, b) => shuffle!.get(a)! - shuffle!.get(b)! || byIndex(a, b),
    newest: (a, b) => dir * (date(b) - date(a)) || byIndex(a, b),
    released: (a, b) => {
      const ka = a.released !== null, kb = b.released !== null;
      if (ka !== kb) return ka ? -1 : 1;
      return dir * ((b.released ?? 0) - (a.released ?? 0)) || byIndex(a, b);
    },
    supporters: desc((r) => r.data?.supporters ?? 0, dir),
    following: (a, b) => {
      const ka = a.following !== null, kb = b.following !== null;
      if (ka !== kb) return ka ? -1 : 1;
      return dir * ((b.following ?? 0) - (a.following ?? 0)) || byIndex(a, b);
    },
    similar: (a, b) => {
      const ra = ctx.similar?.get(a.card.key), rb = ctx.similar?.get(b.card.key);
      const ka = ra !== undefined, kb = rb !== undefined;
      if (ka !== kb) return ka ? -1 : 1;
      return dir * ((ra ?? 0) - (rb ?? 0)) || byIndex(a, b);
    },
    taste: (a, b) => {
      const ta = tasteOf(a), tb = tasteOf(b);
      const ka = ta !== undefined, kb = tb !== undefined;
      if (ka !== kb) return ka ? -1 : 1;
      return dir * ((tb ?? 0) - (ta ?? 0)) || byIndex(a, b);
    },
  };
  const ordered = rows.slice().sort(sorters[selection.order]);

  // Fans behind the loaded cards, ranked by count; names from the cards themselves.
  const counts = new Map<number, { name: string; count: number; avatarUrl?: string }>();
  for (const r of rows) {
    if (!r.card.fanId) continue;
    const e = counts.get(r.card.fanId) ?? { name: r.card.fanName, count: 0 };
    e.count++;
    if (!e.name) e.name = r.card.fanName;
    if (!e.avatarUrl && r.card.fanImage) e.avatarUrl = r.card.fanImage;
    counts.set(r.card.fanId, e);
  }
  const rankedFans = Array.from(counts, ([id, e]) => ({ id, name: e.name, count: e.count, ...(e.avatarUrl ? { avatarUrl: e.avatarUrl } : {}) })).sort((a, b) => b.count - a.count || a.id - b.id);
  const top = rankedFans.slice(0, fanCut);
  const tail = rankedFans.slice(fanCut);
  const topIds = new Set(top.map((f) => f.id));
  const fansOff = new Set(selection.fansOff);
  const fans: FanRow[] = top.map((f) => ({ ...f, on: !fansOff.has(f.id) }));

  const hidden = new Set<HTMLElement>();
  const older = new Set<HTMLElement>();
  const { filters } = selection;
  const keep = { notOwned: 0, purchasable: 0, albumsOnly: 0 };
  for (const r of rows) {
    const el = r.card.li;
    const d = r.data;
    if (!ctx.owned.has(r.card.key)) keep.notOwned++;
    if (!(d && !d.purchasable)) keep.purchasable++;
    if (r.card.type === "a") keep.albumsOnly++;
    if (d && d.storyDate < ctx.untilSeconds) { hidden.add(el); older.add(el); }
    if (filters.albumsOnly && r.card.type !== "a") hidden.add(el);
    if (filters.purchasable && d && !d.purchasable) hidden.add(el);
    if (filters.notOwned && ctx.owned.has(r.card.key)) hidden.add(el);
    if (fansOff.has(r.card.fanId)) hidden.add(el);
    if (selection.otherOff && r.card.fanId && !topIds.has(r.card.fanId)) hidden.add(el);
    if (selection.newOnly && heardWithAlbum((k) => ctx.seen[k] !== undefined, r.card.key, ctx.albumOf?.(r.card.key)) && !playsCard(ctx.playing, r.card.key)) hidden.add(el);
    if (selection.releasesOnly && !RELEASE_STORY_TYPES.has(r.card.storyType)) hidden.add(el);
    if (ctx.scene && !ctx.scene(r.card.key)) hidden.add(el);
  }

  // One card per item (the person, 2026-09-14): a release announced and then bought, or bought by two fans, is one story. The
  // latest stands: by story date when the walk knows it, else by Bandcamp's own order (newest first). Only cards the filters
  // kept compete: a card the filters hid is neither a duplicate nor the one that stands.
  const later = (a: Row, b: Row): boolean => {
    if (a.data && b.data) return a.data.storyDate !== b.data.storyDate ? a.data.storyDate > b.data.storyDate : a.index < b.index;
    if (a.data !== null || b.data !== null) return a.data !== null; // a dated story over an undated one
    return a.index < b.index;
  };
  const standing = new Map<string, Row>();
  const wasHidden = new Set(hidden);
  for (const r of rows) {
    if (wasHidden.has(r.card.li)) continue;
    const s = standing.get(r.card.key);
    if (!s) { standing.set(r.card.key, r); continue; }
    if (later(r, s)) standing.set(r.card.key, r);
  }
  let duplicates = 0;
  for (const r of rows) {
    if (wasHidden.has(r.card.li) || standing.get(r.card.key) === r) continue;
    duplicates++;
    hidden.add(r.card.li);
  }
  return {
    ordered: ordered.map((r) => r.card.li),
    hidden,
    shown: rows.length - hidden.size,
    total: rows.length,
    knownLists, unknownLists, knownDates, unknownDates, following, fans,
    olderHidden: older.size,
    releases: rows.filter((r) => RELEASE_STORY_TYPES.has(r.card.storyType)).length,
    duplicates,
    scored: ctx.taste ? rows.filter((r) => !hidden.has(r.card.li) && tasteOf(r) !== undefined).length : 0,
    counts: keep,
    otherFans: tail.length,
    otherCount: tail.reduce((n, f) => n + f.count, 0),
  };
}
