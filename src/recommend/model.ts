// The two trivial algorithms (009): releases by a three-step random walk with a popularity penalty
// (RP3β), fans by the same walk stopped after two steps with a size discount. Pure, deterministic
// for a seed, no I/O; runs in the model worker and, for slice 0, in the feed tab. The gist and the
// worked example are in the person's algorithm note of 2026-09-10.
export interface FanRecord { fanId: number; slug?: string; /** The fan's first page: item key and purchase month (yyyymm) or null. */ items: Array<{ key: string; month: number | null }>; total?: number }
export interface ItemRecord { key: string; type: "a" | "t"; id: number; bandId: number; artId: number; title: string; artist: string; supporters: number; releasedAt?: number }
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
}
export interface BandSnapshot { id: number; name: string; kind: "artist" | "label" | "unknown"; releases: Array<{ key: string; releasedAt: number | null }> }
/** 010: why a card is there, by source. */
export type Reason = { form: "band" | "label"; name: string; fans: number } | { form: "walk"; fans: number } | { form: "tags"; items: number };
/** The seed window also bounds Recent: under 30d or 90d only what the neighbours bought in that window is a candidate (2026-09-10 rework). */
export interface GenerateSettings { what: "releases" | "fans" | "both"; taste: 0 | 1 | 2; seed: "all" | "30d" | "90d" }
export interface ReleaseRec { key: string; score: number; neighbours: number; shared: number; /** 010 */ bandId?: number; reason?: Reason }
export interface FanRec { fanId: number; slug?: string; score: number; shared: number; total?: number; unowned: number; /** The fan's own page items, for the person card's run. */ items: string[]; /** 010: of the person's labels and bands, how many the fan buys from. */ labels?: number; bands?: number }
export interface GenerateResult { releases: ReleaseRec[]; fans: FanRec[]; score: { heldOut: number; recovered: number; k: number; /** 010: the walk on the same hold-out, for the record only. */ walk?: { heldOut: number; recovered: number; k: number } } | null; graph: { fans: number; items: number }; /** 010: the bands fans like you buy from, by weight. */ neighbourBands: Array<{ bandId: number; weight: number }> }

import { bagOf, closeness, personBag, tagFrequency, type Bag, type TagFreq } from "./profile";

const BETA = [0, 0.5, 1] as const;
/** 010: the top twenty carries at most this many from one band, one label or one fan's page. */
const TOP_PER = 3;
const TOP = 20;
const NAME_MAX = 120;
const K = 100;
/** The feed pages twenty at a time from these. */
const RELEASES = 200;
const FANS = 100;
const DAY = 86_400_000;
const windowOf = (seed: GenerateSettings["seed"]): number | null => (seed === "all" ? null : seed === "30d" ? 30 * DAY : 90 * DAY);

/** A small seeded generator so a Generate reproduces its held-out sample. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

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

const monthFloor = (ms: number): number => { const d = new Date(ms); return d.getUTCFullYear() * 100 + d.getUTCMonth() + 1; };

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

const top = (score: Map<string, number>, n: number): Array<[string, number]> => [...score.entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, n);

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



// ---- 010: the band model ----
interface BandModel { neighbourBands: Array<{ bandId: number; weight: number }>; releases: ReleaseRec[]; fans: FanRec[] }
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
function bandModel(s0: Snapshot, g: Graph, seedKeys: string[], exclude: Set<string>, settings: GenerateSettings, now: number, n: number, walkScore: Map<string, number>, acc: Float64Array): BandModel {
  // A release listed by a label's own discography carries that label (2026-09-15: a label's twenty artists owned a page); the cache's label ids come first.
  const labels: Record<string, number> = { ...(s0.labels ?? {}) };
  for (const b of Object.values(s0.bands ?? {})) if (b.kind === "label") for (const r of b.releases) if (labels[r.key] === undefined) labels[r.key] = b.id;
  const s: Snapshot = { ...s0, labels };
  const freq = tagFrequency(s);
  const person = personBag(s, freq, seedKeys);
  const fans = closeFans(s, g, person, freq);
  const beta = BETA[settings.taste];
  // Neighbour weight per band and per label: the closeness of the fans who buy from it, plus the person's own weight, over the count of graph fans buying from it to the power of Taste.
  const bandW = new Map<number, number>(), labelW = new Map<number, number>();
  const fansPerBand = new Map<number, number>(), fansPerLabel = new Map<number, number>();
  const closeFansPerBand = new Map<number, number>(), closeFansPerLabel = new Map<number, number>();
  for (const { bag, c } of fans) {
    for (const b of bag.bands.keys()) { fansPerBand.set(b, (fansPerBand.get(b) ?? 0) + 1); if (c > 0) { bandW.set(b, (bandW.get(b) ?? 0) + c); closeFansPerBand.set(b, (closeFansPerBand.get(b) ?? 0) + 1); } }
    for (const l of bag.labels.keys()) { fansPerLabel.set(l, (fansPerLabel.get(l) ?? 0) + 1); if (c > 0) { labelW.set(l, (labelW.get(l) ?? 0) + c); closeFansPerLabel.set(l, (closeFansPerLabel.get(l) ?? 0) + 1); } }
  }
  // The person's own weight by the log of what they own from the band, not the count (2026-09-15: a band with twenty records flooded the page).
  for (const [b, w] of person.bands) bandW.set(b, (bandW.get(b) ?? 0) + Math.log2(1 + w));
  for (const [l, w] of person.labels) labelW.set(l, (labelW.get(l) ?? 0) + Math.log2(1 + w));
  for (const b of fansPerBand.keys()) if (!bandW.has(b)) bandW.set(b, 0);
  if (beta > 0) {
    for (const [b, w] of bandW) bandW.set(b, w / Math.pow(Math.max(1, fansPerBand.get(b) ?? 0), beta));
    for (const [l, w] of labelW) labelW.set(l, w / Math.pow(Math.max(1, fansPerLabel.get(l) ?? 0), beta));
  }
  // Bounded for the message (2026-09-15: an unbounded list failed the result's schema on a real graph and the relay dropped it silently).
  const neighbourBands = [...bandW].map(([bandId, weight]) => ({ bandId, weight })).sort((a, b) => b.weight - a.weight || a.bandId - b.bandId).slice(0, 200);
  // Candidates: the fans' pages and the cached discographies, minus the exclusions; under Recent, bought or released inside the window.
  const w = windowOf(settings.seed);
  const recentMonth = w !== null ? monthFloor(now - w) : null;
  const bandOf = (key: string, fallback: number): number => s.items[key]?.bandId || fallback;
  const candidates = new Map<string, { bandId: number; via: number | null }>();
  for (const { f, c } of fans) for (const i of f.items) {
    if (exclude.has(i.key) || c <= 0) continue;
    if (recentMonth !== null && (i.month === null || i.month < recentMonth)) continue;
    if (!candidates.has(i.key)) candidates.set(i.key, { bandId: bandOf(i.key, 0), via: f.fanId });
  }
  for (const b of Object.values(s.bands ?? {})) for (const r of b.releases) {
    if (exclude.has(r.key)) continue;
    if (recentMonth !== null && (r.releasedAt === null || r.releasedAt < now - w!)) continue;
    if (!candidates.has(r.key)) candidates.set(r.key, { bandId: bandOf(r.key, b.id), via: null });
  }
  // The score: the band's weight, the label's, the tags' affinity, and the walk as a bonus on the band term's scale.
  let bandMax = 0; for (const v of bandW.values()) if (v > bandMax) bandMax = v;
  let walkMax = 0; for (const v of walkScore.values()) if (v > walkMax) walkMax = v;
  // Which of the person's items carry each tag, so the tags form counts distinct items (UX review 2026-09-14).
  const ownedByTag = new Map<string, Set<string>>(); for (const k of [...s.owned, ...s.wished]) for (const t of new Set(s.tags?.[k] ?? [])) { const set = ownedByTag.get(t) ?? new Set<string>(); set.add(k); ownedByTag.set(t, set); }
  let scored: Array<{ key: string; score: number; bandId: number; via: number | null; tagItems: number }> = [];
  for (const [key, c] of candidates) {
    let score = bandW.get(c.bandId) ?? 0;
    const label = s.labels?.[key]; if (label) score += labelW.get(label) ?? 0;
    let tagAff = 0; const tagged = new Set<string>();
    for (const t of new Set(s.tags?.[key] ?? [])) { const p = person.tags.get(t); if (p) { tagAff += p; for (const k of ownedByTag.get(t) ?? []) tagged.add(k); } }
    const tagItems = tagged.size;
    score += tagAff;
    const walk = walkScore.get(key) ?? 0;
    if (walk > 0 && walkMax > 0) score += 0.5 * bandMax * (walk / walkMax);
    if (score > 0) scored.push({ key, score, bandId: c.bandId, via: c.via, tagItems });
  }
  scored.sort((a, b) => b.score - a.score || (a.key < b.key ? -1 : 1));
  // An album and one of its tracks are one record to the person (2026-10-07: the same art twice on the page): a track whose
  // album is in the list, same band and same art, goes, and the album takes the better of the two scores.
  const artOf = (key: string): number => s.items[key]?.artId || 0;
  const albumAt = new Map<string, number>();
  scored.forEach((x, i) => { if (x.key.startsWith("a")) { const art = artOf(x.key); if (art && !albumAt.has(`${x.bandId}:${art}`)) albumAt.set(`${x.bandId}:${art}`, i); } });
  if (albumAt.size) {
    const drop = new Set<number>();
    scored.forEach((x, i) => {
      if (!x.key.startsWith("t")) return;
      const art = artOf(x.key); const ai = art ? albumAt.get(`${x.bandId}:${art}`) : undefined;
      if (ai === undefined) return;
      const album = scored[ai]!; if (x.score > album.score) album.score = x.score;
      drop.add(i);
    });
    if (drop.size) { scored = scored.filter((_, i) => !drop.has(i)); scored.sort((a, b) => b.score - a.score || (a.key < b.key ? -1 : 1)); }
  }
  // Variety, page by page (2026-09-15): each page of twenty carries at most three from one band, one label or one fan's page;
  // what a page turns away waits for the next, by score, so no page anywhere is one band's discography.
  const ordered: typeof scored = [];
  let waiting = scored;
  while (waiting.length && ordered.length < n) {
    const perBand = new Map<number, number>(), perLabel = new Map<number, number>(), perFan = new Map<number, number>();
    const page: typeof scored = [], later: typeof scored = [];
    for (const x of waiting) {
      const label = s.labels?.[x.key];
      const ok = page.length < TOP && (perBand.get(x.bandId) ?? 0) < TOP_PER && (label === undefined || (perLabel.get(label) ?? 0) < TOP_PER) && (x.via === null || (perFan.get(x.via) ?? 0) < TOP_PER);
      if (ok) { page.push(x); perBand.set(x.bandId, (perBand.get(x.bandId) ?? 0) + 1); if (label !== undefined) perLabel.set(label, (perLabel.get(label) ?? 0) + 1); if (x.via !== null) perFan.set(x.via, (perFan.get(x.via) ?? 0) + 1); }
      else later.push(x);
    }
    // A page the caps close early fills its remaining slots from what was turned away with diminishing returns: each pick is the
    // best of score over one plus how often its band, label and fan page already sit on the page (2026-09-15: with two deep
    // sources in supply, raw score gave a page to one label), so the feed's blocks of twenty line up with these pages.
    while (page.length < TOP && later.length) {
      let best = 0, bestV = -1;
      for (let i = 0; i < later.length; i++) {
        const x = later[i]!; const label = s.labels?.[x.key];
        const v = x.score / (1 + (perBand.get(x.bandId) ?? 0) + (label !== undefined ? perLabel.get(label) ?? 0 : 0) + (x.via !== null ? perFan.get(x.via) ?? 0 : 0));
        if (v > bestV) { bestV = v; best = i; }
      }
      const [x] = later.splice(best, 1); const label = s.labels?.[x!.key];
      page.push(x!); perBand.set(x!.bandId, (perBand.get(x!.bandId) ?? 0) + 1); if (label !== undefined) perLabel.set(label, (perLabel.get(label) ?? 0) + 1); if (x!.via !== null) perFan.set(x!.via, (perFan.get(x!.via) ?? 0) + 1);
    }
    ordered.push(...page); waiting = later;
  }
  // Shared counts and the walk's reason count every seed, the wishlist included; the profile's owned side is `seedKeys`.
  const seedSet = new Set([...seedKeys, ...s.wished]);
  const ownBandName = new Map<number, string>(); for (const k of s.owned) { const i = s.items[k]; if (i && !ownBandName.has(i.bandId)) ownBandName.set(i.bandId, i.artist); }
  const releases: ReleaseRec[] = ordered.slice(0, n).map((x) => {
    const r = reason(g, acc, seedSet, x.key);
    const name = (s.bands?.[String(x.bandId)]?.name || ownBandName.get(x.bandId) || "").slice(0, NAME_MAX);
    const label = s.labels?.[x.key];
    const labelName = label !== undefined ? (s.bands?.[String(label)]?.name ?? "").slice(0, NAME_MAX) : "";
    // The form follows the term that carried the score (UX review 2026-09-14): a band only when its weight is above zero, a label likewise, then the walk, then the tags.
    const why: Reason = name && (bandW.get(x.bandId) ?? 0) > 0 ? { form: "band", name, fans: closeFansPerBand.get(x.bandId) ?? 0 }
      : labelName && (labelW.get(label!) ?? 0) > 0 ? { form: "label", name: labelName, fans: closeFansPerLabel.get(label!) ?? 0 }
      : r.neighbours > 0 ? { form: "walk", fans: r.neighbours }
      : { form: "tags", items: x.tagItems };
    return { key: x.key, score: x.score, ...r, bandId: x.bandId, reason: why };
  });
  // Fans like you: by closeness, with the person's labels and bands they buy from.
  const mine = new Set([...s.owned, ...s.wished]);
  const skip = new Set([...s.followed, ...s.negatives.fans, s.fanId]);
  const fanRecs: FanRec[] = [];
  for (const { f, bag, c } of fans) {
    if (c <= 0 || skip.has(f.fanId)) continue;
    let bands = 0; for (const b of bag.bands.keys()) if (person.bands.has(b)) bands++;
    let labels = 0; for (const l of bag.labels.keys()) if (person.labels.has(l)) labels++;
    if (bands === 0 && labels === 0) continue; // tags alone make no fan like you (What 7)
    // Shared: over everything the graph knows the fan bought (their page and the seeds' lists); unowned: their page alone.
    const gi = g.fanIndex.get(f.fanId);
    let shared = 0, unowned = 0;
    for (const k of gi !== undefined ? g.itemsOf[gi]! : f.items.map((i) => i.key)) if (seedSet.has(k)) shared++;
    for (const i of f.items) if (!mine.has(i.key)) unowned++;
    fanRecs.push({ fanId: f.fanId, ...(f.slug ? { slug: f.slug } : {}), score: c, shared, ...(f.total !== undefined ? { total: f.total } : {}), unowned, items: f.items.map((i) => i.key).slice(0, 20), labels, bands });
  }
  fanRecs.sort((a, b) => b.score - a.score || a.fanId - b.fanId);
  return { neighbourBands, releases, fans: fanRecs.slice(0, FANS) };
}

export function generate(s: Snapshot, settings: GenerateSettings, o: { now: number; seed?: number }): GenerateResult {
  const g = build(s);
  const seeds = seedsFor(s, settings.seed, o.now);
  const negItems = new Set(s.negatives.items);
  const exclude = new Set([...s.owned, ...s.wished, ...negItems]);
  const wantReleases = settings.what !== "fans", wantFans = settings.what !== "releases";
  // The held-out score: a random tenth of the seeds (at most 100) removed from the seeds and the exclusions, recovered in the top K.
  let score: GenerateResult["score"] = null;
  // The walk's terms once, for the band model's bonus and the walk's own list.
  const acc = twoStep(s, g, seeds);
  const wModel = windowOf(settings.seed);
  const walkScore = threeStep(s, g, acc, exclude, BETA[settings.taste], wModel !== null ? monthFloor(o.now - wModel) : null);
  const seedKeys = [...seeds.keys()].filter((k) => seeds.get(k) === 1);
  if (wantReleases) {
    // The held-out score (010): a random tenth of the purchases (at most 100); for each held item, every item of its band and label
    // leaves the profile and the walk's seeds for the score pass, so a model cannot recover it by remembering the band.
    const n = Math.min(K, Math.floor(seedKeys.length / 10));
    if (n >= 1) {
      const rng = mulberry32(o.seed ?? 1);
      const shuffled = [...seedKeys]; for (let i = shuffled.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [shuffled[i], shuffled[j]] = [shuffled[j]!, shuffled[i]!]; }
      const held = new Set(shuffled.slice(0, n));
      const bandOf = (k: string) => s.bandIds?.[k] ?? s.items[k]?.bandId;
      const heldBands = new Set([...held].map(bandOf).filter((b): b is number => !!b));
      const heldLabels = new Set([...held].map((k) => s.labels?.[k]).filter((l): l is number => !!l));
      const out = (k: string) => held.has(k) || heldBands.has(bandOf(k) ?? -1) || heldLabels.has(s.labels?.[k] ?? -1);
      const keptKeys = seedKeys.filter((k) => !out(k));
      const kept: Seeds = new Map([...seeds].filter(([k]) => seeds.get(k) !== 1 || !out(k)));
      const ex = new Set([...s.owned.filter((k) => !held.has(k)), ...s.wished, ...negItems]);
      const accH = twoStep(s, g, kept);
      const walkH = threeStep(s, g, accH, ex, BETA[settings.taste], null);
      const walkRecovered = top(walkH, K).filter(([key]) => held.has(key)).length;
      const bandH = bandModel(s, g, keptKeys, ex, { ...settings, seed: "all" }, o.now, K, walkH, accH);
      const recovered = bandH.releases.filter((r) => held.has(r.key)).length;
      score = { heldOut: n, recovered, k: K, walk: { heldOut: n, recovered: walkRecovered, k: K } };
    }
  }
  const model = bandModel(s, g, seedKeys, exclude, settings, o.now, RELEASES, walkScore, acc);
  return {
    releases: wantReleases ? model.releases : [],
    fans: wantFans ? model.fans : [],
    score,
    graph: { fans: g.fanOf.length, items: new Set([...Object.keys(s.items), ...Object.keys(s.buyers)]).size },
    neighbourBands: model.neighbourBands,
  };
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
