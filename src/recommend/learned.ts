// The learned models (012): albums and labels ranked by weights learned at every Build on the graph itself.
// Tracks fold into albums; each fan's newest purchases are predicted from their older ones; fans split by a
// fixed hash into train and test; the person always trains. Pure, deterministic, no I/O: runs in the model
// worker. The maths is in docs/specs/012-learned-recommendations/impl-spec.md.
import type { Snapshot } from "./model";
import type { ModelScore } from "../messages";

export type EntityKind = "albums" | "labels";
const DAY = 86_400_000;
/** The split: a fifth of the eligible fans in test, by a fixed hash so the test fans stay put between builds. */
const TEST_PER_MILLE = 200;
const MAX_TRAIN = 1_500;
const MAX_TEST = 600;
const MIN_PAGE: Record<EntityKind, number> = { albums: 8, labels: 4 };
const TARGET_SHARE = 0.2;
const MAX_TARGETS = 10;
/** Candidates per case: training, scoring the test fans, serving the person. */
const TRAIN_CANDIDATES = 400;
const SCORE_CANDIDATES = 1_000;
const SERVE_CANDIDATES = 3_000;
/** Albums of one band offered as candidates from the band term, at most. */
const PER_BAND = 30;
const NEIGHBOUR_BANDS = 100;
const PERSON_SHARE = 0.2;
const PERSON_WINDOW = 90 * DAY;
const WISH = 0.5;
const STEPS = 120;
const RATE = 0.05;
const L2 = 0.01;
/** A test fan sharing this many entities with the person is close. */
const CLOSE = 3;
/** Taste at serving: added to the score per unit of ln popularity (Familiar, Balanced, Adventurous). */
const TASTE_SHIFT = [0.5, 0, -0.5] as const;
const SALT = 0x9e3779b9;
/** 014, from the research's final report: the walk at alpha 0.5 divided by the graph degree to beta; fused with 012 at k 10, the walk at half weight. */
export const RP3_ALPHA = 0.5;
const FUSE_BETA = 0.25;
const NEW_BETA = 0.2;
const RRF_K = 10;
const RRF_WALK = 0.5;

export const FEATURES: Record<EntityKind, readonly string[]> = {
  albums: ["walk", "pop", "social", "ownBand", "nbBand", "ownLabel", "nbLabel", "ownGenre", "nbGenre"],
  labels: ["walk", "pop", "social", "own", "ownGenre", "nbGenre"],
};
/** The prior the training starts from and shrinks toward, in standardised units. */
const PRIOR: Record<string, number> = { walk: 1, pop: -0.2, social: 0.3, own: 0.5, ownBand: 0.5, nbBand: 0.5, ownLabel: 0.3, nbLabel: 0.3, ownGenre: 0.2, nbGenre: 0.2 };

const scatter = (n: number): number => Math.imul((n ^ SALT) >>> 0, 2654435761) >>> 0;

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

export interface Case { fan: number; history: number[]; weights: number[] | null; targets: number[]; weight: number }
/** Train and test cases: eligible fans split by a fixed hash; the person always trains. */
export function splitCases(g: Graph, kind: EntityKind, now: number): { train: Case[]; test: Case[] } {
  const train: Array<Case & { h: number }> = [], test: Array<Case & { h: number }> = [];
  for (let f = 0; f < g.fanIds.length; f++) {
    if (f === g.self || g.pageLen[f]! < MIN_PAGE[kind]) continue;
    const page = g.fanEnts[f]!.slice(0, g.pageLen[f]);
    const k = Math.min(MAX_TARGETS, Math.ceil(TARGET_SHARE * page.length));
    const h = scatter(g.fanIds[f]!);
    const c = { fan: f, history: page.slice(k), weights: null, targets: page.slice(0, k), weight: 1, h };
    (h % 1000 < TEST_PER_MILLE ? test : train).push(c);
  }
  const byHash = (a: { h: number; fan: number }, b: { h: number; fan: number }) => a.h - b.h || a.fan - b.fan;
  const strip = (c: Case & { h: number }): Case => ({ fan: c.fan, history: c.history, weights: c.weights, targets: c.targets, weight: c.weight });
  const tr: Case[] = train.sort(byHash).slice(0, MAX_TRAIN).map(strip);
  const te: Case[] = test.sort(byHash).slice(0, MAX_TEST).map(strip);
  // The person: what they first bought in the last ninety days, predicted from everything before and the wishlist.
  const targets: number[] = [], history: number[] = [], weights: number[] = [];
  for (const [e, t] of g.selfTime) {
    if (t !== null && t >= now - PERSON_WINDOW) targets.push(e);
    else { history.push(e); weights.push(t === null ? WISH : 1); }
  }
  if (targets.length >= 3 && history.length >= 3) tr.push({ fan: g.self, history, weights, targets, weight: tr.length ? (PERSON_SHARE / (1 - PERSON_SHARE)) * tr.length : 1 });
  return { train: tr, test: te };
}

interface Rows { ents: number[]; x: Float64Array; walk: Walk }
interface Ctx { g: Graph; s: Snapshot; d: number; names: readonly string[]; follows: Map<number, Set<number>>; scratch: Scratch }

/** The fans `u` follows, and the follows of every fan with a list: the social term's inputs. */
function followsOf(g: Graph, s: Snapshot): Map<number, Set<number>> {
  const m = new Map<number, Set<number>>();
  if (s.followed.length) m.set(g.self, new Set(s.followed));
  for (const [id, ids] of Object.entries(s.follows ?? {})) { const f = g.fanIndex.get(Number(id)); if (f !== undefined && ids.length) m.set(f, new Set(ids)); }
  return m;
}

/** A case's candidate rows: raw features for the top `size` by a fixed prior. Targets outside the cut are never added: their low walk score would teach a negative walk weight. */
function rowsFor(c: Ctx, fan: number, hist: number[], weights: number[] | null, size: number, exclude: Set<number> | null): Rows {
  const { g } = c;
  const walk = walkFrom(g, hist, weights, fan, g.kind === "albums", c.scratch);
  const { p3 } = walk;
  const histSet = new Set(hist);
  const cnt = (attr: number[]) => { const m = new Map<number, number>(); for (const e of hist) { const v = attr[e]!; if (v) m.set(v, (m.get(v) ?? 0) + 1); } return m; };
  const mass = (attr: number[]) => { const m = new Map<number, number>(); for (const e of walk.touched) { const v = attr[e]!; if (v && p3[e]! > 0) m.set(v, (m.get(v) ?? 0) + p3[e]!); } return m; };
  const ownBand = cnt(g.band), ownLabel = cnt(g.label), ownGenre = cnt(g.genre);
  const nbBand = mass(g.band), nbLabel = mass(g.label), nbGenre = mass(g.genre);
  // The pool: everything reached, the albums of the history's bands and of the bands with the most walk mass; never the history (albums) or what is excluded.
  const pool = new Set<number>();
  for (const e of walk.touched) if (p3[e]! > 0) pool.add(e);
  if (g.kind === "albums") {
    const bands = new Set<number>(ownBand.keys());
    for (const [b] of [...nbBand].sort((a, b2) => b2[1] - a[1] || a[0] - b2[0]).slice(0, NEIGHBOUR_BANDS)) bands.add(b);
    for (const b of bands) for (const e of (g.byBand.get(b) ?? []).slice(0, PER_BAND)) pool.add(e);
    for (const e of hist) pool.delete(e);
  } else for (const e of hist) pool.add(e);
  if (exclude) for (const e of exclude) pool.delete(e);
  const raw = (e: number): number[] => {
    const lg = (m: Map<number, number>, v: number, scale: number) => (v ? Math.log1p(scale * (m.get(v) ?? 0)) : 0);
    const share = (m: Map<number, number>, v: number) => (v && hist.length ? (m.get(v) ?? 0) / hist.length : 0);
    const walkF = Math.log1p(1e4 * p3[e]!), popF = Math.log(g.pop[e]!);
    return g.kind === "albums"
      ? [walkF, popF, 0, lg(ownBand, g.band[e]!, 1), lg(nbBand, g.band[e]!, 1e3), lg(ownLabel, g.label[e]!, 1), lg(nbLabel, g.label[e]!, 1e3), share(ownGenre, g.genre[e]!), lg(nbGenre, g.genre[e]!, 1e3)]
      : [walkF, popF, 0, histSet.has(e) ? 1 : 0, share(ownGenre, g.genre[e]!), lg(nbGenre, g.genre[e]!, 1e3)];
  };
  const scored = [...pool].map((e) => { const r = raw(e); let prior = 0; for (let k = 0; k < r.length; k++) if (k !== 1) prior += r[k]!; return { e, r, prior }; });
  scored.sort((a, b) => b.prior - a.prior || a.e - b.e);
  const kept = scored.slice(0, size);
  // The social term, for the kept rows only: fans `fan` follows, and fans who follow what `fan` follows, among the entity's buyers.
  const mine = c.follows.get(fan);
  if (mine?.size) {
    const sf = new Map<number, number>();
    for (const id of mine) { const f = g.fanIndex.get(id); if (f !== undefined && f !== fan) sf.set(f, (sf.get(f) ?? 0) + 1); }
    for (const [f, theirs] of c.follows) { if (f === fan) continue; let n = 0; for (const id of theirs) if (mine.has(id)) n++; if (n) sf.set(f, (sf.get(f) ?? 0) + n / Math.sqrt(mine.size * theirs.size)); }
    for (const x of kept) { let t = 0; for (const f of g.entFans[x.e]!) if (f !== fan) t += sf.get(f) ?? 0; x.r[2] = Math.log1p(t); }
  }
  const x = new Float64Array(kept.length * c.d);
  kept.forEach((k, i) => { for (let j = 0; j < c.d; j++) x[i * c.d + j] = k.r[j]!; });
  return { ents: kept.map((k) => k.e), x, walk };
}

export interface Metric { cases: number; recall20: number; recall100: number; ndcg20: number; se20: number; reached: number }
/** Recall at 20 and 100, nDCG at 20, the share of targets ranked at all; means over cases, recall@20's standard error. */
export function metrics<K>(cases: Array<{ ranked: K[]; targets: K[] }>): Metric {
  const r20: number[] = [], r100: number[] = [], nd: number[] = [], reach: number[] = [];
  for (const c of cases) {
    if (!c.targets.length) continue;
    const pos = new Map(c.ranked.map((k, i) => [k, i] as [K, number]));
    let h20 = 0, h100 = 0, hit = 0, dcg = 0, idcg = 0;
    for (const t of c.targets) { const p = pos.get(t); if (p === undefined) continue; hit++; if (p < 20) { h20++; dcg += 1 / Math.log2(p + 2); } if (p < 100) h100++; }
    for (let i = 0; i < Math.min(20, c.targets.length); i++) idcg += 1 / Math.log2(i + 2);
    r20.push(h20 / c.targets.length); r100.push(h100 / c.targets.length); nd.push(idcg ? dcg / idcg : 0); reach.push(hit / c.targets.length);
  }
  const n = r20.length; const mean = (a: number[]) => (n ? a.reduce((x, y) => x + y, 0) / n : 0);
  const m20 = mean(r20);
  const sd = n > 1 ? Math.sqrt(r20.reduce((x, y) => x + (y - m20) ** 2, 0) / (n - 1)) : 0;
  return { cases: n, recall20: m20, recall100: mean(r100), ndcg20: mean(nd), se20: n ? sd / Math.sqrt(n) : 0, reached: mean(reach) };
}

const dot = (w: Float64Array, x: Float64Array, i: number, d: number): number => { let t = 0; for (let j = 0; j < d; j++) t += w[j]! * x[i * d + j]!; return t; };

interface Trained { w: Float64Array; mu: Float64Array; sd: Float64Array; losses: number[] }
/** Standardises the rows, then full-batch Adam on the softmax loss with the prior's pull. */
function train(cases: Array<{ rows: Rows; pos: number[]; weight: number }>, d: number, w0: Float64Array): Trained {
  const mu = new Float64Array(d), sd = new Float64Array(d); let n = 0;
  for (const c of cases) { const m = c.rows.ents.length; n += m; for (let i = 0; i < m; i++) for (let j = 0; j < d; j++) mu[j]! += c.rows.x[i * d + j]!; }
  for (let j = 0; j < d; j++) mu[j] = n ? mu[j]! / n : 0;
  for (const c of cases) { const m = c.rows.ents.length; for (let i = 0; i < m; i++) for (let j = 0; j < d; j++) sd[j]! += (c.rows.x[i * d + j]! - mu[j]!) ** 2; }
  for (let j = 0; j < d; j++) sd[j] = n > 1 && sd[j]! > 0 ? Math.sqrt(sd[j]! / (n - 1)) : 1;
  const zs = cases.map((c) => { const m = c.rows.ents.length; const z = new Float64Array(m * d); for (let i = 0; i < m; i++) for (let j = 0; j < d; j++) z[i * d + j] = (c.rows.x[i * d + j]! - mu[j]!) / sd[j]!; return z; });
  const w = Float64Array.from(w0); const m1 = new Float64Array(d), m2 = new Float64Array(d);
  const omega = cases.reduce((t, c) => t + c.weight, 0) || 1;
  const losses: number[] = [];
  for (let step = 1; step <= STEPS; step++) {
    const grad = new Float64Array(d); let loss = 0;
    for (let j = 0; j < d; j++) { grad[j] = 2 * L2 * (w[j]! - w0[j]!); loss += L2 * (w[j]! - w0[j]!) ** 2; }
    cases.forEach((c, ci) => {
      const z = zs[ci]!; const m = c.rows.ents.length; if (!m || !c.pos.length) return;
      const s = new Float64Array(m); let max = -Infinity;
      for (let i = 0; i < m; i++) { s[i] = dot(w, z, i, d); if (s[i]! > max) max = s[i]!; }
      let sum = 0; for (let i = 0; i < m; i++) sum += Math.exp(s[i]! - max);
      const lse = max + Math.log(sum); const k = c.weight / omega;
      let posMean = 0; for (const p of c.pos) posMean += s[p]!; posMean /= c.pos.length;
      loss += k * (lse - posMean);
      for (let i = 0; i < m; i++) { const p = Math.exp(s[i]! - lse); for (let j = 0; j < d; j++) grad[j]! += k * p * z[i * d + j]!; }
      for (const p of c.pos) for (let j = 0; j < d; j++) grad[j]! -= (k / c.pos.length) * z[p * d + j]!;
    });
    losses.push(loss);
    for (let j = 0; j < d; j++) { m1[j] = 0.9 * m1[j]! + 0.1 * grad[j]!; m2[j] = 0.999 * m2[j]! + 0.001 * grad[j]! ** 2; w[j]! -= (RATE * (m1[j]! / (1 - 0.9 ** step))) / (Math.sqrt(m2[j]! / (1 - 0.999 ** step)) + 1e-8); }
  }
  return { w, mu, sd, losses };
}

/** Why an entity is there: the group of terms that carried its score, with the counts the card's line needs (the name is filled by the hub). */
export type Why = { form: "band"; fans: number } | { form: "label"; fans: number } | { form: "walk"; fans: number } | { form: "tags"; items: number };
export interface Ranked { key: string; ent: number; score: number; member: string; band: number; label: number; why: Why; /** Reached fans who bought it. */ fans: number }
export interface Learned {
  ranked: Ranked[]; score: ModelScore | null; losses: number[]; graph: Graph; walk: Walk | null;
  /** 014 (albums; empty for labels): the RP3 walk's order at the fusion's penalty, and New to me: the walk at its own penalty over bands the person never bought or wished. */
  walkRanked: Ranked[]; newToMe: Ranked[];
}

/** 014: reciprocal rank fusion of 012's order and the walk's: 1/(k + rank) plus w/(k + rank), one term for an entity only one list holds; the first list's entry (its reason) wins. */
export function fuse(own: Ranked[], walk: Ranked[], k = RRF_K, w = RRF_WALK): Ranked[] {
  const out = new Map<number, Ranked>();
  own.forEach((x, i) => out.set(x.ent, { ...x, score: 1 / (k + i) }));
  walk.forEach((x, i) => { const v = w / (k + i); const was = out.get(x.ent); out.set(x.ent, was ? { ...was, score: was.score + v } : { ...x, score: v }); });
  return [...out.values()].sort((a, b) => b.score - a.score || a.ent - b.ent);
}

/** Learns the weights on the train cases, scores the test cases, and ranks for the person under the settings. */
export function learn(s: Snapshot, kind: EntityKind, o: { now: number; taste: 0 | 1 | 2; seed: "all" | "30d" | "90d"; graph?: Graph }): Learned {
  const g = o.graph ?? buildGraph(s, kind);
  const names = FEATURES[kind]; const d = names.length;
  const ctx: Ctx = { g, s, d, names, follows: followsOf(g, s), scratch: scratchFor(g) };
  const w0 = Float64Array.from(names, (n) => PRIOR[n] ?? 0);
  const { train: trainCases, test } = splitCases(g, kind, o.now);
  const built = trainCases.map((c) => { const rows = rowsFor(ctx, c.fan, c.history, c.weights, TRAIN_CANDIDATES, null); const at = new Map(rows.ents.map((e, i) => [e, i])); return { rows, pos: c.targets.map((t) => at.get(t)!).filter((i) => i !== undefined), weight: c.weight }; });
  const t = built.length ? train(built, d, w0) : { w: w0, mu: new Float64Array(d), sd: new Float64Array(d).fill(1), losses: [] };
  const scoreRows = (rows: Rows): number[] => rows.ents.map((_, i) => { let v = 0; for (let j = 0; j < d; j++) v += t.w[j]! * ((rows.x[i * d + j]! - t.mu[j]!) / t.sd[j]!); return v; });
  const rank = (rows: Rows): number[] => { const sc = scoreRows(rows); return rows.ents.map((e, i) => ({ e, v: sc[i]! })).sort((a, b) => b.v - a.v || a.e - b.e).map((x) => x.e); };

  // The score: the test fans, the closest of them, the person (trained on).
  let score: ModelScore | null = null;
  if (test.length && built.length) {
    const mine = new Set(g.fanEnts[g.self]);
    const results = test.map((c) => ({ ranked: rank(rowsFor(ctx, c.fan, c.history, null, SCORE_CANDIDATES, null)), targets: c.targets, close: g.fanEnts[c.fan]!.filter((e) => mine.has(e)).length >= CLOSE }));
    const close = results.filter((r) => r.close);
    const me = trainCases.find((c) => c.fan === g.self);
    score = {
      model: kind, test: metrics(results), close: close.length ? metrics(close) : null,
      person: me ? metrics([{ ranked: rank(rowsFor(ctx, me.fan, me.history, me.weights, SCORE_CANDIDATES, null)), targets: me.targets }]) : null,
      train: built.length, weights: names.map((name, j) => ({ name, w: Math.round(t.w[j]! * 1000) / 1000 })),
    };
  }

  // Serving: the person's history under Seed, the wishlist at half; owned, wished and Not for me excluded (albums).
  const window = o.seed === "all" ? null : (o.seed === "30d" ? 30 : 90) * DAY;
  const all = [...g.selfTime];
  const recentOwned = window === null ? [] : all.filter(([, at]) => at !== null && at >= o.now - window);
  const owned = (recentOwned.length ? recentOwned : all.filter(([, at]) => at !== null));
  const hist = [...owned.map(([e]) => e), ...all.filter(([, at]) => at === null).map(([e]) => e)];
  const weights = [...owned.map(() => 1), ...all.filter(([, at]) => at === null).map(() => WISH)];
  const exclude = new Set<number>();
  if (kind === "albums") { for (const [e] of all) exclude.add(e); const fold = entityOf(s, "albums"); for (const k of s.negatives.items) { const e = g.entIndex.get(fold(k) ?? k); if (e !== undefined) exclude.add(e); } }
  const rows = rowsFor(ctx, g.self, hist, weights, SERVE_CANDIDATES, exclude);
  const rp = kind === "albums" ? walkFrom(g, hist, weights, g.self, true, scratchFor(g), RP3_ALPHA) : null;
  let inWindow: (e: number) => boolean = () => true;
  const base = scoreRows(rows); const popAt = names.indexOf("pop");
  let order = rows.ents.map((e, i) => ({ e, v: base[i]! + TASTE_SHIFT[o.taste] * rows.x[i * d + popAt]!, i }));
  // Recent: only what reached fans bought, or what was released, inside the window.
  if (window !== null) {
    const month = (() => { const dt = new Date(o.now - window); return dt.getUTCFullYear() * 100 + dt.getUTCMonth() + 1; })();
    const ok = new Set<number>();
    for (const f of rows.walk.fans) { const es = g.fanEnts[f]!; for (let k = 0; k < g.pageLen[f]!; k++) { const m = g.pageMonth[f]![k]; if (m !== null && m !== undefined && m >= month) ok.add(es[k]!); } }
    inWindow = (e) => ok.has(e) || (g.released[e] !== null && g.released[e]! >= o.now - window);
    order = order.filter((x) => inWindow(x.e));
  }
  order.sort((a, b) => b.v - a.v || a.e - b.e);
  // 014: one RP3 walk from the same history, two penalties: the fusion's list, and New to me without the person's bands.
  const walkOrder = (beta: number, keep: (e: number) => boolean): Array<{ e: number; v: number }> => {
    if (!rp) return [];
    const out: Array<{ e: number; v: number }> = [];
    for (const e of rp.touched) { const p = rp.p3[e]!; if (p > 0 && !exclude.has(e) && inWindow(e) && keep(e)) out.push({ e, v: p / g.entFans[e]!.length ** beta }); }
    return out.sort((a, b) => b.v - a.v || a.e - b.e).slice(0, SERVE_CANDIDATES);
  };
  const myBands = new Set<number>(); for (const [e] of all) if (g.band[e]) myBands.add(g.band[e]!);
  const walkList = walkOrder(FUSE_BETA, () => true);
  const newList = walkOrder(NEW_BETA, (e) => !myBands.has(g.band[e]!));
  // The reason: the group of terms contributing most; counts of reached fans by entity, band and label.
  const reached = rows.walk.fans;
  const top = [...order.slice(0, 400), ...walkList.slice(0, 400), ...newList.slice(0, 400)];
  const want = new Set(top.map((x) => x.e)); const wantBand = new Set(top.map((x) => g.band[x.e]!)); const wantLabel = new Set(top.map((x) => g.label[x.e]!));
  const fansOn = new Map<number, number>(), fansBand = new Map<number, number>(), fansLabel = new Map<number, number>();
  for (const f of reached) {
    const bs = new Set<number>(), ls = new Set<number>();
    for (const e of g.fanEnts[f]!) { if (want.has(e)) fansOn.set(e, (fansOn.get(e) ?? 0) + 1); const b = g.band[e]!, l = g.label[e]!; if (b && wantBand.has(b)) bs.add(b); if (l && wantLabel.has(l)) ls.add(l); }
    for (const b of bs) fansBand.set(b, (fansBand.get(b) ?? 0) + 1); for (const l of ls) fansLabel.set(l, (fansLabel.get(l) ?? 0) + 1);
  }
  const genreItems = new Map<number, number>(); for (const e of hist) { const gg = g.genre[e]!; if (gg) genreItems.set(gg, (genreItems.get(gg) ?? 0) + 1); }
  const groups: Record<string, Why["form"]> = { walk: "walk", social: "walk", own: "label", ownBand: "band", nbBand: "band", ownLabel: "label", nbLabel: "label", ownGenre: "tags", nbGenre: "tags" };
  const asWalk = (x: { e: number; v: number }): Ranked => ({ key: g.ents[x.e]!, ent: x.e, score: x.v, member: g.member[x.e]!, band: g.band[x.e]!, label: g.label[x.e]!, why: { form: "walk", fans: fansOn.get(x.e) ?? 0 }, fans: fansOn.get(x.e) ?? 0 });
  const ranked: Ranked[] = order.map((x) => {
    const sum: Record<string, number> = {};
    for (let j = 0; j < d; j++) { const form = groups[names[j]!]; if (!form) continue; sum[form] = (sum[form] ?? 0) + t.w[j]! * ((rows.x[x.i * d + j]! - t.mu[j]!) / t.sd[j]!); }
    const form = (Object.entries(sum).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "walk") as Why["form"];
    const e = x.e;
    const why: Why = form === "band" ? { form, fans: fansBand.get(g.band[e]!) ?? 0 } : form === "label" ? { form, fans: kind === "labels" ? (fansOn.get(e) ?? 0) : (fansLabel.get(g.label[e]!) ?? 0) } : form === "tags" ? { form, items: genreItems.get(g.genre[e]!) ?? 0 } : { form: "walk", fans: fansOn.get(e) ?? 0 };
    return { key: g.ents[e]!, ent: e, score: x.v, member: g.member[e]!, band: g.band[e]!, label: g.label[e]!, why, fans: fansOn.get(e) ?? 0 };
  });
  return { ranked, score, losses: t.losses, graph: g, walk: rows.walk, walkRanked: walkList.map(asWalk), newToMe: newList.map(asWalk) };
}
