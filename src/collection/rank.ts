// A fan's collection in the person's order (013 AC-7, AC-9). Pure: items in purchase order and
// what the stores know about them in; an order, the filters' solo counts and the followed-buyer
// counts out. A value Bandpass does not know sorts after the known ones in either direction;
// ties keep purchase order.

import { shuffleValue } from "../shuffle";
import { heardWithAlbum } from "../feed/heardStore";

/** 016: "scenes" is the development build's, from the laptop's scene scores; the row offers it only there. */
export type CollOrder = "purchase" | "supporters" | "following" | "random" | "scenes";
export const COLL_ORDERS: readonly CollOrder[] = ["purchase", "supporters", "following", "random"];
export type CollFilter = "notOwned" | "purchasable" | "albumsOnly" | "unheard" | "following";
export const COLL_FILTERS: readonly CollFilter[] = ["notOwned", "purchasable", "albumsOnly", "unheard", "following"];
export interface CollSelection { order: CollOrder; reversed: boolean; filters: Record<CollFilter, boolean>; /** Which shuffle Random shows (2026-11-10). */ seed?: number }
export const DEFAULT_COLL_SELECTION: CollSelection = Object.freeze({ order: "purchase", reversed: false, filters: Object.freeze({ notOwned: false, purchasable: false, albumsOnly: false, unheard: false, following: false }) }) as CollSelection;

export function isDefaultCollSelection(s: CollSelection): boolean {
  return s.order === "purchase" && !s.reversed && COLL_FILTERS.every((f) => !s.filters[f]);
}

/** What the ranker reads of an item; the sorting store's items carry it. */
export interface RankItem { key: string; type: "a" | "t"; albumId: number; supporters: number; purchasable: boolean }
export interface RankContext {
  owned: { has(key: string): boolean };
  heard: { has(key: string): boolean };
  followedFans: Set<number>;
  /** Buyer lists known by item key (003's store, fresh ones only). */
  lists: Map<string, number[]>;
  /** 016: the person's percentile per album id in their scene tree (development build). */
  scenes?: Map<number, number>;
}
export interface CollRanked<T extends RankItem> {
  ordered: T[];
  /** Followed buyers per item whose own list is known (a track's album's buyers counted in). */
  following: Map<string, number>;
  counts: Record<CollFilter, number>;
  shown: number;
  total: number;
  knownLists: number;
}

export function rankCollection<T extends RankItem>(items: readonly T[], ctx: RankContext, sel: CollSelection): CollRanked<T> {
  const following = new Map<string, number>();
  let knownLists = 0;
  for (const i of items) {
    const own = ctx.lists.get(i.key);
    if (!own) continue;
    // 003's rule: a track's buyers are its own and its album's.
    const album = i.type === "t" && i.albumId > 0 ? ctx.lists.get(`a${i.albumId}`) : undefined;
    const ids = new Set(own);
    for (const id of album ?? []) ids.add(id);
    let n = 0;
    for (const id of ids) if (ctx.followedFans.has(id)) n++;
    following.set(i.key, n);
    knownLists++;
  }

  const keeps: Record<CollFilter, (i: T) => boolean> = {
    notOwned: (i) => !ctx.owned.has(i.key),
    purchasable: (i) => i.purchasable,
    albumsOnly: (i) => i.type === "a",
    unheard: (i) => !heardWithAlbum((k) => ctx.heard.has(k), i.key, i.albumId),
    // Kept while not known: the filter cannot say no about an item it has no list for.
    following: (i) => (following.get(i.key) ?? 1) > 0,
  };
  const counts = Object.fromEntries(Object.entries(keeps).map(([f, keep]) => [f, items.filter(keep).length])) as Record<CollFilter, number>;
  const on = Object.entries(keeps).filter(([f]) => sel.filters[f as CollFilter]).map(([, keep]) => keep);
  const kept = items.map((item, index) => ({ item, index })).filter(({ item }) => on.every((keep) => keep(item)));

  const dir = sel.reversed ? -1 : 1;
  // 016: a track sorts by its album's scene score.
  const sceneOf = (i: T): number | null => ctx.scenes?.get(i.type === "a" ? Number(i.key.slice(1)) : i.albumId) ?? null;
  const value = (i: T): number | null => (sel.order === "random" ? shuffleValue(i.key, sel.seed ?? 0) : sel.order === "supporters" ? (i.supporters >= 0 ? i.supporters : null) : sel.order === "following" ? following.get(i.key) ?? null : sel.order === "scenes" ? sceneOf(i) : null);
  kept.sort((a, b) => {
    if (sel.order === "purchase") return dir * (a.index - b.index);
    const va = value(a.item), vb = value(b.item);
    if (va === null || vb === null) return (va === null ? 1 : 0) - (vb === null ? 1 : 0) || a.index - b.index;
    return dir * (vb - va) || a.index - b.index;
  });
  return { ordered: kept.map((k) => k.item), following, counts, shown: kept.length, total: items.length, knownLists };
}
