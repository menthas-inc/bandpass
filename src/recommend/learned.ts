// The graph of who bought what, as entities, and the walk over it (012, 014). 023: the learning that ranked
// Albums and Labels at every Build is gone with those lists; what stays is what Like this walks (019): tracks
// folded into albums, the bipartite graph, three steps from a history. Pure, deterministic, no I/O.
import type { Snapshot } from "./model";

export type EntityKind = "albums" | "labels";
/** 014, from the research's final report: the walk at alpha 0.5 (each step divided by the degree to it). */
export const RP3_ALPHA = 0.5;

export interface Graph {
  kind: EntityKind;
  ents: string[]; entIndex: Map<string, number>;
  /** Per entity, 0 when unknown: the band, the label, the genre. */
  band: number[]; label: number[]; genre: number[];
  /** Per entity: Bandcamp's supporter counts summed over every known key folding to it, at least 1. */
  pop: Float64Array;
  /** Per entity: a key to draw it by (the album itself, else one of its tracks). */
  member: string[];
  /** Per entity: the newest release date known, ms. */
  released: Array<number | null>;
  fanIds: number[]; fanIndex: Map<number, number>; self: number;
  /** Per fan: their entities, the page's first in page order (newest first), then buyer-list memberships. */
  fanEnts: number[][]; pageLen: number[]; pageMonth: Array<Array<number | null>>;
  entFans: number[][];
  /** The person's entities: first purchase time (owned) or null (wished only). */
  selfTime: Map<number, number | null>;
  /** Albums by band (albums) or albums by label (for the labels list); built once. */
  byBand: Map<number, number[]>;
}

/** The entity of an item key: an album (a track joins its album by id, else by band and art) or a label. */
export function entityOf(s: Snapshot, kind: EntityKind): (key: string) => string | null {
  const artAlbum = new Map<string, string>();
  for (const it of Object.values(s.items)) if (it.type === "a" && it.artId) artAlbum.set(`${it.bandId}:${it.artId}`, it.key);
  const album = (k: string): string => {
    if (k[0] === "a") return k;
    const it = s.items[k];
    if (it?.albumId) return `a${it.albumId}`;
    if (it?.artId) { const a = artAlbum.get(`${it.bandId}:${it.artId}`); if (a) return a; }
    return k;
  };
  if (kind === "albums") return album;
  const fromBands = new Map<string, number>();
  for (const b of Object.values(s.bands ?? {})) if (b.kind === "label") for (const r of b.releases) if (!fromBands.has(r.key)) fromBands.set(r.key, b.id);
  const labelOf = (k: string): number => s.items[k]?.labelId || s.labels?.[k] || fromBands.get(k) || 0;
  return (k) => { const l = labelOf(k) || labelOf(album(k)); return l ? `l${l}` : null; };
}

export function buildGraph(s: Snapshot, kind: EntityKind): Graph {
  const ent = entityOf(s, kind);
  const ents: string[] = []; const entIndex = new Map<string, number>();
  const band: number[] = [], label: number[] = [], genre: number[] = [], member: string[] = [], released: Array<number | null> = [];
  const genreVotes: Array<Map<number, number>> = [];
  const pop: number[] = [];
  const seenKey = new Set<string>();
  const labelOfKey = entityOf(s, "labels");
  const at = (key: string): number | null => {
    const e = ent(key); if (e === null) return null;
    let i = entIndex.get(e);
    if (i === undefined) { i = ents.length; entIndex.set(e, i); ents.push(e); band.push(0); label.push(0); genre.push(0); member.push(key); released.push(null); genreVotes.push(new Map()); pop.push(0); }
    if (!seenKey.has(key)) {
      seenKey.add(key);
      const it = s.items[key];
      if (it) {
        if (!band[i]) band[i] = it.bandId;
        if (it.genreId) genreVotes[i]!.set(it.genreId, (genreVotes[i]!.get(it.genreId) ?? 0) + 1);
        if (it.releasedAt !== undefined && (released[i] === null || it.releasedAt > released[i]!)) released[i] = it.releasedAt;
        if (it.type === "a" && ents[i] === key) member[i] = key;
      }
      const l = labelOfKey(key); if (l && !label[i]) label[i] = Number(l.slice(1));
      pop[i]! += Math.max(it?.supporters ?? 0, s.buyerCounts?.[key] ?? s.buyers[key]?.length ?? 0);
    }
    return i;
  };
  // Every key the snapshot knows becomes an entity: items, buyer lists, pages, the person's, the cached discographies.
  for (const k of Object.keys(s.items)) at(k);
  for (const b of Object.values(s.bands ?? {})) for (const r of b.releases) { const i = at(r.key); if (i !== null && !band[i] && b.kind !== "label") band[i] = b.id; if (i !== null && r.releasedAt !== null && (released[i] === null || r.releasedAt > released[i]!)) released[i] = r.releasedAt; }

  const fanIds: number[] = []; const fanIndex = new Map<number, number>();
  const fanEnts: number[][] = []; const pageLen: number[] = []; const pageMonth: Array<Array<number | null>> = [];
  const addFan = (id: number): number => { let f = fanIndex.get(id); if (f === undefined) { f = fanIds.length; fanIndex.set(id, f); fanIds.push(id); fanEnts.push([]); pageLen.push(0); pageMonth.push([]); } return f; };
  const self = addFan(s.fanId);
  const selfTime = new Map<number, number | null>();
  for (const k of s.owned) { const i = at(k); if (i === null) continue; const t = s.purchasedAt[k] ?? 0; const was = selfTime.get(i); selfTime.set(i, was === undefined || was === null ? t : Math.min(was, t)); }
  for (const k of s.wished) { const i = at(k); if (i !== null && !selfTime.has(i)) selfTime.set(i, null); }
  fanEnts[self] = [...selfTime.keys()];
  for (const f of s.fans) {
    if (f.fanId === s.fanId) continue;
    const x = addFan(f.fanId); const seen = new Set(fanEnts[x]);
    for (const it of f.items) { const i = at(it.key); if (i === null || seen.has(i)) continue; seen.add(i); fanEnts[x]!.push(i); pageMonth[x]!.push(it.month); }
    pageLen[x] = fanEnts[x]!.length;
  }
  // Buyer-list memberships: undated, never a page; a fan known from lists alone joins when in two or more (009's rule).
  const listed = new Map<number, number>();
  for (const ids of Object.values(s.buyers)) for (const id of ids) listed.set(id, (listed.get(id) ?? 0) + 1);
  const sets = new Map<number, Set<number>>();
  for (const [key, ids] of Object.entries(s.buyers)) {
    const i = at(key); if (i === null) continue;
    for (const id of ids) {
      if (id === s.fanId) continue;
      if (!fanIndex.has(id) && (listed.get(id) ?? 0) < 2) continue;
      const x = addFan(id);
      let set = sets.get(x); if (!set) { set = new Set(fanEnts[x]); sets.set(x, set); }
      if (!set.has(i)) { set.add(i); fanEnts[x]!.push(i); }
    }
  }
  for (const k of Object.keys(s.buyers)) at(k);
  for (let i = 0; i < ents.length; i++) { let best = 0, n = 0; for (const [gid, c] of genreVotes[i]!) if (c > n || (c === n && gid < best)) { best = gid; n = c; } genre[i] = best; }
  const entFans: number[][] = ents.map(() => []);
  for (let f = 0; f < fanEnts.length; f++) for (const e of fanEnts[f]!) entFans[e]!.push(f);
  // The candidates offered by the band term (albums), or a label's albums (labels, through the album fold).
  const byBand = new Map<number, number[]>();
  if (kind === "albums") for (let e = 0; e < ents.length; e++) { const b = band[e]!; if (!b) continue; const list = byBand.get(b) ?? []; list.push(e); byBand.set(b, list); }
  return { kind, ents, entIndex, band, label, genre, pop: Float64Array.from(pop, (p) => Math.max(1, p)), member, released, fanIds, fanIndex, self, fanEnts, pageLen, pageMonth, entFans, selfTime, byBand };
}

export interface Walk { p3: Float64Array; /** Mass on each fan after two steps; `fans` lists those above zero. */ acc: Float64Array; fans: number[]; touched: number[] }
/** Scratch arrays reused across cases: a walk resets only what it touched. */
export interface Scratch { p3: Float64Array; acc: Float64Array; last: Walk | null }
export const scratchFor = (g: Graph): Scratch => ({ p3: new Float64Array(g.ents.length), acc: new Float64Array(g.fanIds.length), last: null });
/** Three steps from a history: to the fans who bought it (never `self`), to everything they bought, each step divided by the degree to `alpha`. History entities are zeroed when `exclude`. */
export function walkFrom(g: Graph, hist: number[], weights: number[] | null, self: number, exclude: boolean, scratch: Scratch = scratchFor(g), alpha = 1): Walk {
  const { p3, acc } = scratch;
  if (scratch.last) { for (const e of scratch.last.touched) p3[e] = 0; for (const f of scratch.last.fans) acc[f] = 0; }
  const fans: number[] = [], touched: number[] = [];
  const walk: Walk = { p3, acc, fans, touched }; scratch.last = walk;
  let total = 0; for (let i = 0; i < hist.length; i++) total += weights?.[i] ?? 1;
  if (total <= 0) return walk;
  for (let i = 0; i < hist.length; i++) {
    const fs = g.entFans[hist[i]!]!; let others = 0; for (const f of fs) if (f !== self) others++;
    if (!others) continue;
    const m = (weights?.[i] ?? 1) / (total * others ** alpha);
    for (const f of fs) { if (f === self) continue; if (acc[f] === 0) fans.push(f); acc[f]! += m; }
  }
  for (const f of fans) { const es = g.fanEnts[f]!; const step = acc[f]! / es.length ** alpha; for (const e of es) { if (p3[e] === 0) touched.push(e); p3[e]! += step; } }
  if (exclude) for (const e of hist) p3[e] = 0;
  return walk;
}
