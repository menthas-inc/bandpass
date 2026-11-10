// The recommendation sources. 012: Albums and Labels from the learned models (learned.ts); Fans by
// 010's closeness over bands, labels and tags. The 009 walk stays for slice 0 (the feed's "Fans like
// you" order). Pure, deterministic, no I/O; runs in the model worker and, for slice 0, in the feed tab.
export interface FanRecord { fanId: number; slug?: string; /** The fan's first page: item key and purchase month (yyyymm) or null. */ items: Array<{ key: string; month: number | null }>; total?: number }
/** 012: title and artist only for the person's own items; the album, label and genre when Bandcamp said. */
export interface ItemRecord { key: string; type: "a" | "t"; id: number; bandId: number; artId: number; title?: string; artist?: string; supporters: number; releasedAt?: number; albumId?: number; labelId?: number; labelName?: string; genreId?: number }
export interface Snapshot {
  fanId: number;
  owned: string[]; purchasedAt: Record<string, number>; wished: string[]; followed: number[];
  negatives: { items: string[]; fans: number[] };
  /** 003's buyer lists: item key → fan ids. */
  buyers: Record<string, number[]>;
  /** Full list lengths for the lists sent trimmed (see the hub's snapshot). */
  buyerCounts?: Record<string, number>;
  fans: FanRecord[];
  items: Record<string, ItemRecord>;
  /** 010: the person's own keys → seller band id (the collection summary); label ids and tags for cached releases; the cached discographies; the followed bands the page knows. All optional: a snapshot without them runs the walk alone. */
  bandIds?: Record<string, number>;
  labels?: Record<string, number>;
  tags?: Record<string, string[]>;
  bands?: Record<string, BandSnapshot>;
  followedBands?: number[];
  /** 012: close fans' follow ids, by fan id. */
  follows?: Record<string, number[]>;
}
export interface BandSnapshot { id: number; name: string; kind: "artist" | "label" | "unknown"; releases: Array<{ key: string; releasedAt: number | null }> }
/** 010: why a card is there, by source. */
export type Reason = { form: "band" | "label"; name: string; fans: number } | { form: "walk"; fans: number } | { form: "tags"; items: number };
/** The seed window also bounds Recent: under 30d or 90d only what the neighbours bought in that window is a candidate (2026-09-10 rework). 012: three sources, no Both. */
export interface GenerateSettings { what: "albums" | "labels" | "fans" | "local"; taste: 0 | 1 | 2; seed: "all" | "30d" | "90d" }
export interface ReleaseRec { key: string; score: number; neighbours: number; shared: number; /** 010 */ bandId?: number; reason?: Reason; /** 012: a key to draw an album by when the album itself was never seen (one of its tracks). */ via?: string; /** 014: the album's tracks with the fans in the graph who bought them on their own, most first. */ trackBuyers?: Array<[trackId: number, fans: number]> }
/** 014: a randomised slot: at `pos`, a coin (1: 012's album, 0: the fused order's) chose `shown` over `other`. */
export interface Slot { pos: number; shown: string; other: string; coin: 0 | 1 }
export interface FanRec { fanId: number; slug?: string; score: number; shared: number; total?: number; unowned: number; /** The fan's own page items, for the person card's run. */ items: string[]; /** 010: of the person's labels and bands, how many the fan buys from. */ labels?: number; bands?: number }
export interface GenerateResult { releases: ReleaseRec[]; fans: FanRec[]; score: ModelScore | null; graph: { fans: number; items: number }; /** 014, Albums only. */ newToMe?: ReleaseRec[]; slots?: Slot[] }

import { bagOf, closeness, personBag, tagFrequency, type Bag, type TagFreq } from "./profile";
import { buildGraph, entityOf, fuse, learn, RP3_ALPHA, scratchFor, walkFrom, type Ranked } from "./learned";
import type { LikeSeed, ModelScore } from "../messages";

const BETA = [0, 0.5, 1] as const;
/** 010: the top twenty carries at most this many from one band, one label or one fan's page. */
const TOP_PER = 3;
const TOP = 20;
/** The feed pages twenty at a time from these. */
const RELEASES = 200;
/** 014: track buyers kept per album. */
const TRACK_BUYERS = 5;
const FANS = 100;
const DAY = 86_400_000;
const windowOf = (seed: GenerateSettings["seed"]): number | null => (seed === "all" ? null : seed === "30d" ? 30 * DAY : 90 * DAY);


/** Fan → the items we know they bought: their page plus every buyer list they appear in. */
interface Graph { fanIndex: Map<number, number>; fanOf: number[]; itemsOf: string[][]; monthOf: Map<string, number | null>[]; /** Every known item of the fan, for O(1) membership. */ pageOf: Set<string>[]; /** The fan's own page only (their recent purchases), for the unowned count. */ page: Set<string>[] }
/** Exported for its test. A fan with no page of their own who appears in one buyer list alone can carry mass nowhere (the walk would only lead back to that seed), so they are not allocated: with the feed's enrichment storing up to a thousand buyers per story, that was 300 000 fans and the extension process ran out of memory (2026-09-14). */
export function build(s: Snapshot): Graph {
  const paged = new Set(s.fans.map((f) => f.fanId));
  const listed = new Map<number, number>();
  for (const ids of Object.values(s.buyers)) for (const id of ids) listed.set(id, (listed.get(id) ?? 0) + 1);
  const fanIndex = new Map<number, number>(); const fanOf: number[] = []; const itemsOf: string[][] = []; const monthOf: Map<string, number | null>[] = []; const pageOf: Set<string>[] = []; const page: Set<string>[] = [];
  const at = (id: number): number => { let i = fanIndex.get(id); if (i === undefined) { i = fanOf.length; fanIndex.set(id, i); fanOf.push(id); itemsOf.push([]); monthOf.push(new Map()); pageOf.push(new Set()); page.push(new Set()); } return i; };
  for (const f of s.fans) { const i = at(f.fanId); for (const it of f.items) { page[i]!.add(it.key); if (!pageOf[i]!.has(it.key)) { pageOf[i]!.add(it.key); itemsOf[i]!.push(it.key); } monthOf[i]!.set(it.key, it.month); } }
  for (const [key, ids] of Object.entries(s.buyers)) for (const id of ids) { if (!paged.has(id) && (listed.get(id) ?? 0) < 2) continue; const i = at(id); if (!pageOf[i]!.has(key)) { pageOf[i]!.add(key); itemsOf[i]!.push(key); } }
  return { fanIndex, fanOf, itemsOf, monthOf, pageOf, page };
}


/** A seed's weight: owned 1, wished WISH (the person's call, 2026-09-10: the wishlist is an edge too, lighter). */
type Seeds = Map<string, number>;
const WISH = 0.5;

/** Walk mass on each fan after two steps from the seeds: Σ w_i / (W · |B(i)|), W the seeds' total weight. */
function twoStep(s: Snapshot, g: Graph, seeds: Seeds): Float64Array {
  const acc = new Float64Array(g.fanOf.length);
  let total = 0; for (const w of seeds.values()) total += w;
  if (total <= 0) return acc;
  for (const [key, wi] of seeds) {
    const b = s.buyers[key]; if (!b?.length) continue;
    const w = wi / (total * b.length);
    for (const id of b) { const i = g.fanIndex.get(id); if (i !== undefined) acc[i]! += w; }
  }
  return acc;
}

function popularity(s: Snapshot, key: string): number {
  const known = s.items[key]?.supporters;
  if (known && known > 0) return known;
  const b = s.buyerCounts?.[key] ?? s.buyers[key]?.length;
  return b && b > 0 ? b : 1;
}

/** The third step: score every item the reached fans bought, minus the exclusions. */
function threeStep(s: Snapshot, g: Graph, acc: Float64Array, exclude: Set<string>, beta: number, recentSince: number | null): Map<string, number> {
  const score = new Map<string, number>();
  const recentOk = recentSince === null ? null : new Set<string>();
  for (let i = 0; i < g.fanOf.length; i++) {
    const a = acc[i]!; if (a <= 0) continue;
    const items = g.itemsOf[i]!; const step = a / items.length;
    for (const key of items) {
      if (exclude.has(key)) continue;
      score.set(key, (score.get(key) ?? 0) + step);
      if (recentOk && recentSince !== null) { const m = g.monthOf[i]!.get(key); if (m !== undefined && m !== null && m >= recentSince) recentOk.add(key); }
    }
  }
  for (const [key, v] of score) {
    if (recentOk && !recentOk.has(key)) { score.delete(key); continue; }
    if (beta > 0) score.set(key, v / Math.pow(popularity(s, key), beta));
  }
  return score;
}


/** The reason line's two counts for a recommended item: fans reached who bought it, and the distinct seeds those fans share with you. */
function reason(g: Graph, acc: Float64Array, seedSet: Set<string>, key: string): { neighbours: number; shared: number } {
  let neighbours = 0; const shared = new Set<string>();
  for (let i = 0; i < g.fanOf.length; i++) {
    if (acc[i]! <= 0 || !g.itemsOf[i]!.includes(key)) continue;
    neighbours++;
    for (const k of g.itemsOf[i]!) if (seedSet.has(k)) shared.add(k);
  }
  return { neighbours, shared: shared.size };
}

/** Owned items at full weight (the last 90 days only under Seed 90d, all when none are that recent), the wishlist at WISH. */
function seedsFor(s: Snapshot, setting: GenerateSettings["seed"], now: number): Seeds {
  const w = windowOf(setting);
  const recent = w !== null ? s.owned.filter((k) => (s.purchasedAt[k] ?? 0) >= now - w) : s.owned;
  const owned = recent.length ? recent : s.owned;
  const seeds: Seeds = new Map(owned.map((k) => [k, 1]));
  for (const k of s.wished) if (!seeds.has(k)) seeds.set(k, WISH);
  return seeds;
}



// ---- 010: fans like you ----
/** The fans with any closeness to the person, their bags and closeness. */
function closeFans(s: Snapshot, g: Graph, person: Bag, freq: TagFreq): Array<{ f: FanRecord; bag: Bag; c: number }> {
  const skip = new Set([...s.negatives.fans, s.fanId]);
  const out: Array<{ f: FanRecord; bag: Bag; c: number }> = [];
  for (const f of s.fans) {
    if (skip.has(f.fanId)) continue;
    // Everything the graph knows the fan bought: their page and every seed's buyer list they appear in (as the walk's graph does).
    const gi = g.fanIndex.get(f.fanId);
    const keys = gi !== undefined ? g.itemsOf[gi]! : f.items.map((i) => i.key);
    const bag = bagOf(s, keys, freq);
    out.push({ f, bag, c: closeness(person, bag, f.total ?? keys.length) });
  }
  return out;
}
/** A label's own discography lists the releases it put out: they carry the label (2026-09-15). */
function withBandLabels(s0: Snapshot): Snapshot {
  const labels: Record<string, number> = { ...(s0.labels ?? {}) };
  for (const b of Object.values(s0.bands ?? {})) if (b.kind === "label") for (const r of b.releases) if (labels[r.key] === undefined) labels[r.key] = b.id;
  return { ...s0, labels };
}
/** Fans like you: by closeness, with the person's labels and bands they buy from; tags alone make no fan like you (010 What 7). */
function fansLikeYou(s0: Snapshot, g: Graph, seedKeys: string[]): FanRec[] {
  const s = withBandLabels(s0);
  const freq = tagFrequency(s);
  const person = personBag(s, freq, seedKeys);
  const seedSet = new Set([...seedKeys, ...s.wished]);
  const mine = new Set([...s.owned, ...s.wished]);
  const skip = new Set([...s.followed, ...s.negatives.fans, s.fanId]);
  const fanRecs: FanRec[] = [];
  for (const { f, bag, c } of closeFans(s, g, person, freq)) {
    if (c <= 0 || skip.has(f.fanId)) continue;
    let bands = 0; for (const b of bag.bands.keys()) if (person.bands.has(b)) bands++;
    let labels = 0; for (const l of bag.labels.keys()) if (person.labels.has(l)) labels++;
    if (bands === 0 && labels === 0) continue;
    // Shared: over everything the graph knows the fan bought (their page and the seeds' lists); unowned: their page alone.
    const gi = g.fanIndex.get(f.fanId);
    let shared = 0, unowned = 0;
    for (const k of gi !== undefined ? g.itemsOf[gi]! : f.items.map((i) => i.key)) if (seedSet.has(k)) shared++;
    for (const i of f.items) if (!mine.has(i.key)) unowned++;
    fanRecs.push({ fanId: f.fanId, ...(f.slug ? { slug: f.slug } : {}), score: c, shared, ...(f.total !== undefined ? { total: f.total } : {}), unowned, items: f.items.map((i) => i.key).slice(0, 20), labels, bands });
  }
  fanRecs.sort((a, b) => b.score - a.score || a.fanId - b.fanId);
  return fanRecs.slice(0, FANS);
}

// ---- 012: albums and labels ----
/** Exported for its test. Variety, page by page (2026-09-15): each page of twenty carries at most three from one band or one label; what a page
    turns away waits for the next by score, and a page the caps close early fills with diminishing returns. */
export function variety<T extends { score: number; band: number; label: number }>(scored: T[], n: number): T[] {
  const ordered: T[] = [];
  let waiting = scored;
  while (waiting.length && ordered.length < n) {
    const perBand = new Map<number, number>(), perLabel = new Map<number, number>();
    const page: T[] = [], later: T[] = [];
    const take = (x: T) => { page.push(x); if (x.band) perBand.set(x.band, (perBand.get(x.band) ?? 0) + 1); if (x.label) perLabel.set(x.label, (perLabel.get(x.label) ?? 0) + 1); };
    for (const x of waiting) {
      const ok = page.length < TOP && (!x.band || (perBand.get(x.band) ?? 0) < TOP_PER) && (!x.label || (perLabel.get(x.label) ?? 0) < TOP_PER);
      if (ok) take(x); else later.push(x);
    }
    while (page.length < TOP && later.length) {
      let best = 0, bestV = -Infinity;
      for (let i = 0; i < later.length; i++) {
        const x = later[i]!;
        const v = x.score - Math.log1p((x.band ? perBand.get(x.band) ?? 0 : 0) + (x.label ? perLabel.get(x.label) ?? 0 : 0));
        if (v > bestV) { bestV = v; best = i; }
      }
      take(later.splice(best, 1)[0]!);
    }
    ordered.push(...page); waiting = later;
  }
  return ordered.slice(0, n);
}
const releaseOf = (r: Ranked): ReleaseRec => {
  const w = r.why;
  const reason: Reason = w.form === "band" || w.form === "label" ? { form: w.form, name: "", fans: w.fans } : w.form === "walk" ? { form: "walk", fans: w.fans } : { form: "tags", items: w.items };
  return { key: r.key, score: r.score, neighbours: r.fans, shared: 0, ...(r.band ? { bandId: r.band } : {}), reason, ...(r.member !== r.key ? { via: r.member } : {}) };
};

/** 014: a seeded generator (mulberry32), so a Build's coins are reproducible from its seed. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/** 014 AC-2: per page of twenty, one position where 012's order and the fused order disagree (012's album not already listed), and a fair coin between the two there. */
export function coinSlots<T extends { key: string }>(fused: T[], own: T[], rnd: () => number): { list: T[]; slots: Slot[] } {
  const list = [...fused]; const keys = new Set(list.map((x) => x.key)); const slots: Slot[] = [];
  for (let p0 = 0; p0 < list.length; p0 += TOP) {
    const open: number[] = [];
    for (let i = p0; i < Math.min(p0 + TOP, list.length); i++) { const o = own[i]; if (o && o.key !== list[i]!.key && !keys.has(o.key)) open.push(i); }
    if (!open.length) continue;
    const pos = open[Math.floor(rnd() * open.length)]!; const coin = rnd() < 0.5 ? 1 : 0;
    const f = list[pos]!, o = own[pos]!;
    if (coin) { list[pos] = o; keys.delete(f.key); keys.add(o.key); }
    slots.push({ pos, shown: coin ? o.key : f.key, other: coin ? f.key : o.key, coin });
  }
  return { list, slots };
}
/** 014 AC-10: per album asked, its tracks with the fans in the graph who bought them on their own (pages and buyer lists, never the person), most first, ties by id. */
export function trackBuyers(s: Snapshot, albums: string[]): Map<string, Array<[number, number]>> {
  const want = new Set(albums.filter((k) => k[0] === "a")); const fold = entityOf(s, "albums");
  const by = new Map<string, Map<number, Set<number>>>();
  const add = (key: string, fan: number) => {
    if (key[0] !== "t" || fan === s.fanId) return;
    const a = fold(key); if (!a || !want.has(a)) return;
    const tracks = by.get(a) ?? new Map<number, Set<number>>(); by.set(a, tracks);
    const id = Number(key.slice(1)); const fans = tracks.get(id) ?? new Set<number>(); tracks.set(id, fans); fans.add(fan);
  };
  for (const f of s.fans) for (const it of f.items) add(it.key, f.fanId);
  for (const [key, ids] of Object.entries(s.buyers)) for (const id of ids) add(key, id);
  const out = new Map<string, Array<[number, number]>>();
  for (const [a, tracks] of by) out.set(a, [...tracks].map(([id, fans]): [number, number] => [id, fans.size]).sort((x, y) => y[1] - x[1] || x[0] - y[0]).slice(0, TRACK_BUYERS));
  return out;
}

const buyersOn = (s: Snapshot, keys: string[]) => { const b = trackBuyers(s, keys); return (r: ReleaseRec): ReleaseRec => { const t = b.get(r.key); return t ? { ...r, trackBuyers: t } : r; }; };

export function generate(s0: Snapshot, settings: GenerateSettings, o: { now: number; seed?: number }): GenerateResult {
  const s = withBandLabels(s0);
  const g = build(s);
  const graph = { fans: g.fanOf.length, items: new Set([...Object.keys(s.items), ...Object.keys(s.buyers)]).size };
  if (settings.what === "fans") {
    const seeds = seedsFor(s, settings.seed, o.now);
    return { releases: [], fans: fansLikeYou(s, g, [...seeds.keys()].filter((k) => seeds.get(k) === 1)), score: null, graph };
  }
  const opts = { now: o.now, taste: settings.taste, seed: settings.seed };
  if (settings.what === "albums") {
    const L = learn(s, "albums", opts);
    // 014: the fused order served, with one coin a page against 012's own order; New to me from the walk alone.
    const { list, slots } = coinSlots(variety(fuse(L.ranked, L.walkRanked), RELEASES), variety(L.ranked, RELEASES), rng(o.seed ?? 1));
    const newToMe = variety(L.newToMe, RELEASES);
    const withBuyers = buyersOn(s, [...list, ...newToMe].map((x) => x.key));
    return { releases: list.map(releaseOf).map(withBuyers), newToMe: newToMe.map(releaseOf).map(withBuyers), slots, fans: [], score: L.score, graph };
  }
  // Labels: the learned label order; each label's albums the person does not have, best reached first, three at most.
  const L = learn(s, "labels", opts);
  const A = buildGraph(s, "albums");
  const mine = new Set<number>(A.selfTime.keys());
  const negatives = new Set(s.negatives.items.map((k) => A.entIndex.get(k)).filter((e): e is number => e !== undefined));
  const hist = [...A.selfTime].filter(([, t]) => t !== null).map(([e]) => e);
  const walk = walkFrom(A, hist, null, A.self, true);
  const onLabel = new Map<number, number[]>();
  for (let e = 0; e < A.ents.length; e++) { const l = A.label[e]!; if (!l || mine.has(e) || negatives.has(e)) continue; const list = onLabel.get(l) ?? []; list.push(e); onLabel.set(l, list); }
  const releases: ReleaseRec[] = [];
  for (const lab of L.ranked) {
    if (releases.length >= RELEASES) break;
    const albums = (onLabel.get(lab.label || Number(lab.key.slice(1))) ?? []).sort((a, b) => walk.p3[b]! - walk.p3[a]! || A.pop[b]! - A.pop[a]! || a - b).slice(0, TOP_PER);
    for (const e of albums) releases.push({ key: A.ents[e]!, score: lab.score, neighbours: lab.fans, shared: 0, ...(A.band[e] ? { bandId: A.band[e]! } : {}), reason: { form: "label", name: "", fans: lab.why.form === "label" ? lab.why.fans : lab.fans }, ...(A.member[e] !== A.ents[e] ? { via: A.member[e]! } : {}) });
  }
  const out = releases.slice(0, RELEASES);
  return { releases: out.map(buyersOn(s, out.map((x) => x.key))), fans: [], score: L.score, graph };
}

// ---- 019: Like this ----
/** 019 AC-0: the walk's popularity penalty for a one-seed list (0.2 tied or beat 0.25 everywhere, ml/research/like). */
export const LIKE_BETA = 0.2;
/** A band or label seed starts from at most this many of its albums, newest first (the 2026-11-10 tech-lead review). */
const LIKE_SEED_ALBUMS = 20;
export interface LikeRelease { key: string; score: number; /** Reached fans who bought it. */ fans: number; bandId?: number; trackBuyers?: Array<[number, number]> }

/** 019 AC-9 to AC-11: 014's walk from one seed instead of the person: its buyers, what else they bought, the penalty;
    the seed (and for a band or label, everything by it or on it), what the person owns and Not for me left out; 014's
    caps per page. No learning: the graph and one walk. */
export function similar(s0: Snapshot, seed: LikeSeed, beta = LIKE_BETA): { releases: LikeRelease[]; graph: { fans: number; items: number } } {
  const s = withBandLabels(s0);
  const g = buildGraph(s, "albums");
  const graph = { fans: g.fanIds.length, items: g.ents.length };
  const fold = entityOf(s, "albums");
  const at = (k: string) => g.entIndex.get(fold(k) ?? k);
  const mine = (e: number) => (seed.kind === "band" ? g.band[e] === seed.bandId : seed.kind === "label" ? g.label[e] === seed.bandId : false);
  let start: number[] = [];
  if (seed.kind === "release") { const e = seed.key ? at(seed.key) : undefined; if (e !== undefined) start = [e]; }
  else for (let e = 0; e < g.ents.length; e++) if (mine(e)) start.push(e);
  start = start.sort((a, b) => (g.released[b] ?? -Infinity) - (g.released[a] ?? -Infinity) || a - b).slice(0, LIKE_SEED_ALBUMS);
  if (!start.length) return { releases: [], graph };
  const w = walkFrom(g, start, null, g.self, true, scratchFor(g), RP3_ALPHA);
  const out = new Set<number>(start);
  for (const k of s.owned) { const e = at(k); if (e !== undefined) out.add(e); }
  for (const k of s.negatives.items) { const e = at(k); if (e !== undefined) out.add(e); }
  const fansOn = new Map<number, number>();
  for (const f of w.fans) for (const e of g.fanEnts[f]!) fansOn.set(e, (fansOn.get(e) ?? 0) + 1);
  const scored: Array<{ e: number; score: number; band: number; label: number }> = [];
  for (const e of w.touched) { const p = w.p3[e]!; if (p > 0 && !out.has(e) && !mine(e)) scored.push({ e, score: p / g.entFans[e]!.length ** beta, band: g.band[e]!, label: g.label[e]! }); }
  scored.sort((a, b) => b.score - a.score || a.e - b.e);
  const list = variety(scored, RELEASES);
  const tb = trackBuyers(s, list.map((x) => g.ents[x.e]!));
  return { releases: list.map((x) => { const key = g.ents[x.e]!; const t = tb.get(key); return { key, score: x.score, fans: fansOn.get(x.e) ?? 0, ...(x.band ? { bandId: x.band } : {}), ...(t ? { trackBuyers: t } : {}) }; }), graph };
}

/** Slice 0 (AC-20): the loaded stories in the walk's order at Balanced taste, unknown ones last in their given order. */
export function rankStories(keys: string[], s: Snapshot): { order: string[]; reasons: Map<string, { neighbours: number; shared: number }> } {
  const g = build(s);
  const seeds = seedsFor(s, "all", 0);
  const acc = twoStep(s, g, seeds);
  const score = threeStep(s, g, acc, new Set(), BETA[1], null);
  const seedSet = new Set(seeds.keys());
  const known = keys.filter((k) => (score.get(k) ?? 0) > 0).sort((a, b) => score.get(b)! - score.get(a)!);
  const rest = keys.filter((k) => !((score.get(k) ?? 0) > 0));
  const reasons = new Map<string, { neighbours: number; shared: number }>();
  for (const k of known) reasons.set(k, reason(g, acc, seedSet, k));
  return { order: [...known, ...rest], reasons };
}
