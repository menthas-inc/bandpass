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
}
/** The seed window also bounds Recent: under 30d or 90d only what the neighbours bought in that window is a candidate (2026-09-10 rework). */
export interface GenerateSettings { what: "releases" | "fans" | "both"; taste: 0 | 1 | 2; seed: "all" | "30d" | "90d" }
export interface ReleaseRec { key: string; score: number; neighbours: number; shared: number }
export interface FanRec { fanId: number; slug?: string; score: number; shared: number; total?: number; unowned: number; /** The fan's own page items, for the person card's run. */ items: string[] }
export interface GenerateResult { releases: ReleaseRec[]; fans: FanRec[]; score: { heldOut: number; recovered: number; k: number } | null; graph: { fans: number; items: number } }

const BETA = [0, 0.5, 1] as const;
const GAMMA = 0.5;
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

function releasesFrom(s: Snapshot, g: Graph, seeds: Seeds, exclude: Set<string>, settings: GenerateSettings, now: number, n: number): ReleaseRec[] {
  const acc = twoStep(s, g, seeds);
  const w = windowOf(settings.seed);
  const score = threeStep(s, g, acc, exclude, BETA[settings.taste], w !== null ? monthFloor(now - w) : null);
  const seedSet = new Set(seeds.keys());
  return top(score, n).map(([key, v]) => ({ key, score: v, ...reason(g, acc, seedSet, key) }));
}

function fansFrom(s: Snapshot, g: Graph, seeds: Seeds, n: number): FanRec[] {
  const acc = twoStep(s, g, seeds);
  const seedSet = new Set(seeds.keys()); const mine = new Set([...s.owned, ...s.wished]);
  const skip = new Set([...s.followed, ...s.negatives.fans, s.fanId]);
  const bySlug = new Map(s.fans.map((f) => [f.fanId, f]));
  const out: FanRec[] = [];
  for (let i = 0; i < g.fanOf.length; i++) {
    const id = g.fanOf[i]!; const a = acc[i]!;
    if (a <= 0 || skip.has(id)) continue;
    const rec = bySlug.get(id); if (!rec) continue;
    const items = g.itemsOf[i]!;
    let shared = 0; for (const k of items) if (seedSet.has(k)) shared++;
    let unowned = 0; for (const k of g.page[i]!) if (!mine.has(k)) unowned++;
    out.push({ fanId: id, ...(rec.slug ? { slug: rec.slug } : {}), score: a / Math.pow(items.length, GAMMA), shared, ...(rec.total !== undefined ? { total: rec.total } : {}), unowned, items: [...g.page[i]!].slice(0, 20) });
  }
  return out.sort((x, y) => y.score - x.score || x.fanId - y.fanId).slice(0, n);
}

export function generate(s: Snapshot, settings: GenerateSettings, o: { now: number; seed?: number }): GenerateResult {
  const g = build(s);
  const seeds = seedsFor(s, settings.seed, o.now);
  const negItems = new Set(s.negatives.items);
  const exclude = new Set([...s.owned, ...s.wished, ...negItems]);
  const wantReleases = settings.what !== "fans", wantFans = settings.what !== "releases";
  // The held-out score: a random tenth of the seeds (at most 100) removed from the seeds and the exclusions, recovered in the top K.
  let score: GenerateResult["score"] = null;
  if (wantReleases) {
    // Only purchases are held out; the wishlist keeps seeding at its weight.
    const ownedSeeds = [...seeds.keys()].filter((k) => seeds.get(k) === 1);
    const n = Math.min(K, Math.floor(ownedSeeds.length / 10));
    if (n >= 1) {
      const rng = mulberry32(o.seed ?? 1);
      const shuffled = [...ownedSeeds]; for (let i = shuffled.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [shuffled[i], shuffled[j]] = [shuffled[j]!, shuffled[i]!]; }
      const held = new Set(shuffled.slice(0, n));
      const kept: Seeds = new Map([...seeds].filter(([k]) => !held.has(k)));
      const ex = new Set([...s.owned.filter((k) => !held.has(k)), ...s.wished, ...negItems]);
      const acc = twoStep(s, g, kept);
      const sc = threeStep(s, g, acc, ex, BETA[settings.taste], null);
      const recovered = top(sc, K).filter(([key]) => held.has(key)).length;
      score = { heldOut: n, recovered, k: K };
    }
  }
  return {
    releases: wantReleases ? releasesFrom(s, g, seeds, exclude, settings, o.now, RELEASES) : [],
    fans: wantFans ? fansFrom(s, g, seeds, FANS) : [],
    score,
    graph: { fans: g.fanOf.length, items: new Set([...Object.keys(s.items), ...Object.keys(s.buyers)]).size },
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
