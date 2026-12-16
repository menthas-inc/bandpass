// Like this on the server (spec 020): music like a seed, walked at ask time over the night's index
// (<data>/like/index.db, written by ml/dataset/like_index.py). Read-only: an ask writes nothing, anywhere (AC-7).
// The ranker is AC-0's: from the seed's buyers to what else they bought, each purchase weighing exp(-age / 365 days),
// a fan's weights over the root of their sum and of the fans walked, an album's total over its buyers to the power 0.2.
// Engine 2, the default (round 3, a-like): RRF(that walk at 0.1, the seed's buyers' same carts, RRF(the walk, a second step)), k = 60,
// the order likearms.py `e_rrf` gives (server/like.parity.json); BANDPASS_LIKE_ENGINE=1 is the walk alone.
import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { Refused } from "./wire.mjs";

export const MAX_SEEDS = 20;
export const MAX_BUYERS = 200;
const FANS_MAX = 2_000;      // a popular seed: its newest buyers, so the list is the same all night with no hash
const ROWS_MAX = 2_000;      // of a fan's purchases, the newest
const TOP = 500;
const SLICE = 50;            // fans walked before the loop is given back
const SLICE_ROWS = 20_000;   // or this many of their purchases
const WORD = 300;            // a seed's title or artist in the answer (027): the device refuses a longer one
const THIN = 20;             // under this many known buyers the device may improve the answer (AC-5)
const FLOOR = 5;             // under this many fans to walk from, no list
const SET_FLOOR = 3;         // of supplied fans, how many must have bought an album for it to be named (AC-9)
const LATE_MS = 20_000;      // a walk whose caller has been answered 503 may go on this long, to leave the file's pages read
const LATE_MAX = 2;          // such walks at once: each holds a walk's arrays (about 18 MB)
const TAU_DAYS = 365;
const BETA = 0.2;
const DAY_S = 86_400;
// Engine 2 (round 3, a-like; ml/research/v2-models/train/likearms.py `arms`, `e_rrf`): the research's constants.
const CART_DAYS = 3;         // a cart: purchases chained by gaps of 72 h or less; the index keeps days, so 3 days (never splits a true cart)
const STEP2_ALBUMS = 50, STEP2_PER = 200, STEP2_FANS = 3_000;
const RRF_K = 60;

const whole = (n) => Number.isSafeInteger(n) && n > 0;
/** The request, checked whole (AC-7a). A refusal names the field and never a value. */
export function likeBody(body) {
  const { seeds, buyers, engine = "walk" } = body && typeof body === "object" ? body : {};
  // 027 AC-19: one of two fixed words, or none (today's walk, so an older device keeps working); anything else refuses the whole ask.
  if (engine !== "walk" && engine !== "near") throw new Refused(400, "engine");
  if (!Array.isArray(seeds) || seeds.length < 1 || seeds.length > MAX_SEEDS || !seeds.every((s) => Array.isArray(s) && s.length === 2 && (s[0] === "a" || s[0] === "t") && whole(s[1]))) throw new Refused(400, "seeds");
  if (buyers !== undefined && (engine === "near" || !Array.isArray(buyers) || buyers.length < 1 || buyers.length > MAX_BUYERS || !buyers.every(whole))) throw new Refused(400, "buyers");
  return { seeds, buyers, engine };
}

const turn = () => new Promise((resolve) => setImmediate(resolve));

/** One night's file, open read-only, with its statements. Resident: SQLite's page cache (64 MB at most) and one number an entity. */
const ENTS_MAX = 20_000_000;    // eleven times today's; a walk holds 18 bytes for each
/** Every buyer of one entity: far past any entity's (2026-11), and short of what would fill the memory. */
export const BUYERS = "select fan, at from buys where ent = ? limit 1000000";
class Night {
  constructor(file, ino) {
    this.ino = ino; this.users = 0; this.stale = false;
    this.db = new DatabaseSync(file, { readOnly: true });
    // A file from elsewhere (022): read as data, and no walk over it may ask for memory past any catalogue.
    this.db.exec("pragma trusted_schema = off; pragma cache_size = -65536");
    const q = (sql) => this.db.prepare(sql);
    this.meta = q("select built_at, version from meta").get();
    this.size = (q("select max(id) n from ent").get().n ?? 0) + 1;
    if (this.size > ENTS_MAX) { this.db.close(); throw new Error("too many entities"); }
    this.q = {
      ent: q("select id from ent where type = ? and item = ?"), fold: q("select ent from track where id = ?"),
      buyers: q(BUYERS),
      // A fan some entity counts as a buyer: the person has rows in `owns` alone (036) and is never walked.
      known: q("select 1 from owns o join buys b on b.ent = o.ent and b.fan = o.fan where o.fan = ? limit 1"),
      owns: q(`select ent, at from owns where fan = ? order by at desc, ent desc limit ${ROWS_MAX}`),
      // An album's newest buyers. shortcut: buys is keyed (ent, fan), so this reads and sorts every buyer of the album; an index on (ent, at) bounds it at 200, if latency asks for it.
      newest: q(`select fan from buys where ent = ? order by at desc, fan limit ${STEP2_PER}`),
      card: q("select type, item, title, artist, band, label, art, released, track, fans from ent where id = ?"),
      weights: q("select id, fans, title is not null as titled from ent where id > ? order by id limit 100000"),
    };
    this.loading = null;
  }
  /** Per entity, the popularity penalty; 0 for one with no title, which no card can draw. Read once a night, in slices. */
  weights() {
    return (this.loading ??= (async () => {
      const w = new Float64Array(this.size);
      for (let last = 0; ;) {
        const rows = this.q.weights.all(last);
        for (const r of rows) w[r.id] = r.titled ? r.fans ** -BETA : 0;
        if (rows.length < 100_000) return w;
        last = rows.at(-1).id; await turn();
      }
    })());
  }
}

export class Like {
  /** `oneStep`: the walk alone, as before engine 2 (BANDPASS_LIKE_ENGINE=1 is the way back). */
  constructor(file, { oneStep = process.env.BANDPASS_LIKE_ENGINE === "1" } = {}) { this.file = file; this.night = null; this.lates = 0; this.oneStep = oneStep; }
  /** The file as it is now: opened again when the night has replaced it. A walk under way keeps the one it began with. */
  open() {
    let ino; try { ino = fs.statSync(this.file).ino; } catch { throw new Refused(404, "none"); }
    if (this.night?.ino !== ino) {
      const old = this.night; this.night = new Night(this.file, ino);
      if (old) { old.stale = true; if (!old.users) old.db.close(); }
    }
    return this.night;
  }
  /** The night's weights read before anybody asks: at start and whenever a new night's file is found, so the first ask after a deploy
   *  or a night does not pay for them inside its four seconds (live pass, 2026-12-03: a 503 at 4.4 s). Never throws; no file is nothing to do. */
  warm() {
    try {
      const n = this.open(); n.weights().catch(() => undefined);
      // The whole file read through once a night into the OS page cache (1.3 GB on 2026-11-24, of 24 GB), so a walk's random reads
      // do not each go to the volume: the weights alone left the first press after a deploy at 4.0 s and a 503 (live, 2026-12-14).
      n.paged ??= (async () => { let bytes = 0; for await (const chunk of fs.createReadStream(this.file, { highWaterMark: 8 << 20 })) bytes += chunk.length; return bytes; })().catch(() => 0);
    } catch { /* no index yet, or one that does not open: an ask will say so */ }
  }
  /**
   * `seeds`: [type, id] pairs; `buyers`: fan ids from the seed's public buyer list, used for this one answer and kept nowhere.
   * `deadline` (a time) refuses with 503 and `closed()` ends a walk nobody waits for; neither ever shortens a list.
   */
  async ask({ seeds, buyers, engine = "walk" }, { deadline = Infinity, closed = () => false, near } = {}) {
    const n = this.open(); n.users++;
    // `late`: the time until which a walk goes on though its caller has been answered 503 (below). Until then the caller's own limits hold.
    let late = 0;
    const check = () => {
      if (late) { if (Date.now() > late) throw new Refused(503, "deadline"); return; }
      if (closed()) throw new Refused(400, "cut off"); if (Date.now() > deadline) throw new Refused(503, "deadline");
    };
    const work = engine === "near" ? nearby(n, seeds, near, check, { deadline, closed }) : walk(n, seeds, buyers, check, this.oneStep);
    // The night's file is this ask's until its work has ended, however the caller was answered.
    work.then(() => undefined, () => undefined).finally(() => { if (late) this.lates--; if (!--n.users && n.stale) n.db.close(); });
    if (engine === "near" || !Number.isFinite(deadline)) return work;
    // The caller's time is up a moment before a slice of the walk would find it so. On a cold file (after a deploy, after a night) a
    // popular seed's walk needs longer than four seconds, and one dropped there leaves the next press as cold as this one (live pass,
    // 2026-12-03: three presses running). So it goes on to its end, for the file's pages alone: its answer is given to nobody and kept
    // nowhere, and the press that follows walks a warm file. Two such at most, each for LATE_MS at most.
    let timer;
    const up = new Promise((_, reject) => { timer = setTimeout(() => {
      if (this.lates < LATE_MAX) { this.lates++; late = Date.now() + LATE_MS; }
      reject(new Refused(503, "deadline"));
    }, Math.max(0, deadline - Date.now() - 25)); });
    try { return await Promise.race([work, up]); } finally { clearTimeout(timer); }
  }
}

/**
 * 027 slice C, Nearby albums: the albums nearest the seed in the candidate model, from the night's `near` table (server/taste.mjs reads it), named
 * by this index's own cards so the answer has the walk's shape. One row a seed (an artist's or a label's twenty releases are twenty rows, fused by
 * rank, 1 / (60 + place), ties by the smaller key, the seeds left out). No fan is read, so the list is the same for whoever asks; it names no count
 * and no score. A neighbour this index does not hold, or holds with no title, is left out. Work: 20 point reads of 800 bytes and two reads a named
 * album at most, 4,000 in all; nothing resident beyond the two files' page caches.
 */
const NEAR_K = 60;
async function nearby(n, seeds, near, check, o) {
  const { q } = n;
  check();
  if (!near) throw new Refused(404, "none");
  const own = [];
  for (const [type, item] of seeds) { const e = (type === "t" ? q.fold.get(item)?.ent : undefined) ?? q.ent.get(type, item)?.id; if (e && !own.includes(e)) own.push(e); }
  // A key as the catalogue keys it: an album's id, or minus a track's sold on its own.
  const keyOf = (c) => (c.type === "t" ? -c.item : c.item);
  const keys = own.map((e) => keyOf(q.card.get(e)));
  const got = await near.near(keys, o);
  if (!got) throw new Refused(404, "none");
  check();
  const seedKeys = new Set(keys);
  const sum = new Map();
  for (const row of got.rows) row.forEach((k, i) => { if (!seedKeys.has(k)) sum.set(k, (sum.get(k) ?? 0) + 1 / (NEAR_K + i + 1)); });
  const order = [...sum].sort((a, b) => b[1] - a[1] || a[0] - b[0]).map(([k]) => k);
  const named = own.length === 1 ? q.card.get(own[0]) : null;
  const seed = named?.title ? { seed: { type: named.type, title: named.title.slice(0, WORD), ...(named.artist ? { artist: named.artist.slice(0, WORD) } : {}) } } : {};
  const items = [];
  for (let i = 0; i < order.length; i++) {
    if (i && i % 250 === 0) { await turn(); check(); }
    const k = order[i];
    const e = q.ent.get(k > 0 ? "a" : "t", Math.abs(k))?.id; if (!e) continue;
    const c = q.card.get(e); if (!c?.title) continue;
    const item = { type: c.type, id: c.item, title: c.title };
    for (const f of ["artist", "band", "label", "art", "released", "track"]) if (c[f] !== null) item[f] = c[f];
    items.push({ ...item, fans: c.fans });
  }
  return { built_at: got.built_at, version: n.meta.version, known: 0, looked: 0, thin: false, engine: "near", ...seed, items };
}

async function walk(n, seeds, buyers, check, oneStep) {
  const { q } = n;
  check();
  const weight = await n.weights(); check();
  // A track counts as its album where the index knows it, as itself otherwise.
  const own = new Set();
  for (const [type, item] of seeds) { const e = (type === "t" ? q.fold.get(item)?.ent : undefined) ?? q.ent.get(type, item)?.id; if (e) own.add(e); }
  // The seed's own buyers, each at their newest purchase of it.
  const bought = new Map();
  for (const e of own) for (const r of q.buyers.all(e)) if ((bought.get(r.fan) ?? -1) < r.at) bought.set(r.fan, r.at);
  const known = bought.size;
  // Supplied fans count only as a set of twenty or more the index holds a page for (AC-9); otherwise they are left aside.
  const supplied = known < THIN && buyers ? [...new Set(buyers)].filter((f) => q.known.get(f)) : [];
  const fans = supplied.length >= THIN ? supplied : [...bought].sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, FANS_MAX).map(([f]) => f);
  // Whoever asks chooses these fans when they supply buyers, and also when they name several seeds (the union of their
  // buyers: one seed more can add one fan). Both answer as a set: a floor of three, and no number a fan could be subtracted out of.
  const set = fans === supplied || own.size > 1;
  // 027 A1: one seed is named in the index's own words, with what it is (the album a track was folded into: AC-12's heading), for the device's link to it; several
  // seeds are an artist's or a label's, whose name the device has from its own lookup. Text, cut to what the device takes.
  const named = own.size === 1 ? q.card.get([...own][0]) : null;
  const seed = named?.title ? { seed: { type: named.type, title: named.title.slice(0, WORD), ...(named.artist ? { artist: named.artist.slice(0, WORD) } : {}) } } : {};
  const head = { built_at: n.meta.built_at, version: n.meta.version, known, thin: known < THIN, ...seed };
  if (fans.length < FLOOR) return { ...head, looked: 0, items: [] };

  const today = Math.floor(n.meta.built_at / DAY_S);
  /** Walks `list`'s fans: each purchase weighs exp(-age / 365 days), a fan's weights over the root of their sum, times `share(i)`. */
  const walkFans = async (list, share, add) => {
    for (let i = 0, since = 0; i < list.length; i++) {
      const rows = q.owns.all(list[i]);
      let total = 0; for (const r of rows) total += r.w = Math.exp(-Math.max(0, today - r.at) / TAU_DAYS);
      add(rows, share(i) / Math.sqrt(total));
      // The loop is given back every fifty fans, sooner when they are large collectors, so syncs and the health check are answered meanwhile.
      since += rows.length;
      if (i + 1 < list.length && ((i + 1) % SLICE === 0 || since >= SLICE_ROWS)) { since = 0; await turn(); check(); }
    }
  };
  const sum = new Float64Array(n.size); const k = new Uint16Array(n.size); const touched = [];
  const cart = new Map();     // engine 2: an album, and how many walked fans bought it in one cart with a seed
  const perFan = 1 / Math.sqrt(fans.length);
  await walkFans(fans, () => perFan, (rows, step) => {
    for (const r of rows) { if (!k[r.ent]++) touched.push(r.ent); sum[r.ent] += r.w * step; }
    if (!oneStep) carts(rows, own, cart);
  });
  await turn(); check();
  const zero = (e) => own.has(e) || (set && k[e] < SET_FLOOR);
  let top;
  if (oneStep) {
    // The top 500 without sorting every album touched (hundreds of thousands for a popular seed): the 500th score first.
    const scores = new Float64Array(touched.length);
    touched.forEach((e, i) => { scores[i] = sum[e] = zero(e) ? 0 : sum[e] * weight[e]; });
    scores.sort();
    const least = Math.max(scores[Math.max(0, scores.length - TOP)] ?? 0, Number.MIN_VALUE);
    top = touched.filter((e) => sum[e] >= least).sort((a, b) => sum[b] - sum[a] || a - b).slice(0, TOP).map((e) => [e, sum[e]]);
  } else {
    // Engine 2. The second step: the walk's best fifty albums weigh their newest 200 buyers each; the 3,000 heaviest fans are walked
    // as the first step's are, each fan's share times its weight over the mean. An album only they reach joins the candidates.
    const walked = touched.length;
    const p = new Float64Array(walked); touched.forEach((e, i) => { p[i] = zero(e) ? 0 : sum[e] * weight[e]; });
    const best = ranked(p, touched).slice(0, STEP2_ALBUMS);
    const s2 = new Float64Array(n.size);
    if (best.length) {
      let tot = 0; for (const i of best) tot += p[i];
      const fw = new Map();
      for (const i of best) { const wa = p[i] / tot; for (const r of q.newest.all(touched[i])) fw.set(r.fan, (fw.get(r.fan) ?? 0) + wa); }
      await turn(); check();
      const F = [...fw].sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, STEP2_FANS);
      let mean = 0; for (const [, w] of F) mean += w; mean /= F.length;
      const per2 = 1 / Math.sqrt(F.length);
      await walkFans(F.map(([f]) => f), (i) => per2 * (F[i][1] / mean), (rows, step) => {
        for (const r of rows) { if (!k[r.ent] && !s2[r.ent]) touched.push(r.ent); s2[r.ent] += r.w * step; }
      });
      await turn(); check();
    }
    // The lists, each over its albums' buyers to its power; the seed, and on a set an album under three of its fans, in none.
    const L = touched.length;
    const w01 = new Float64Array(L), w02 = new Float64Array(L), c = new Float64Array(L), t2 = new Float64Array(L);
    touched.forEach((e, i) => {
      if (zero(e)) return;
      w02[i] = sum[e] * weight[e]; w01[i] = sum[e] * Math.sqrt(weight[e]); c[i] = (cart.get(e) ?? 0) * weight[e]; t2[i] = s2[e] * weight[e];
    });
    const fused = rrf(touched, w01, c, rrf(touched, w02, t2));
    await turn(); check();
    top = ranked(fused, touched).slice(0, TOP).map((i) => [touched[i], fused[i]]);
  }
  await turn(); check();
  const items = top.map(([e, score]) => {
    const c = q.card.get(e);
    const item = { type: c.type, id: c.item, title: c.title };
    for (const f of ["artist", "band", "label", "art", "released", "track"]) if (c[f] !== null) item[f] = c[f];
    // A set walk names no count and no score for an album, only its place: from either, two asks a fan apart would
    // read that fan's purchases out (and from the score, when they bought it). An album no walked fan bought (engine 2's
    // second step) has no count: the web and the phone take one of one or more, or none.
    return { ...item, fans: c.fans, ...(set ? {} : { score, ...(k[e] ? { k: k[e] } : {}) }) };
  });
  return { ...head, looked: set ? 0 : fans.length, items };
}

/** The places of `s`'s positive entries, best first, ties by the smaller entity. */
function ranked(s, ents) {
  const o = []; for (let i = 0; i < s.length; i++) if (s[i] > 0) o.push(i);
  return o.sort((a, b) => s[b] - s[a] || ents[a] - ents[b]);
}
/** Reciprocal-rank fusion as likearms.py `rrf`: 1 / (61 + place) from each list, nothing from a list that does not score an album. */
function rrf(ents, ...lists) {
  const out = new Float64Array(ents.length);
  for (const s of lists) ranked(s, ents).forEach((i, r) => { out[i] += 1 / (RRF_K + 1 + r); });
  return out;
}
/** Engine 2: counts into `cart` each album a fan bought in one cart with a seed (`rows` newest first, chained by gaps of CART_DAYS or less). */
function carts(rows, own, cart) {
  for (let i = 0; i < rows.length;) {
    let j = i + 1; while (j < rows.length && rows[j - 1].at - rows[j].at <= CART_DAYS) j++;
    let mine = false; for (let x = i; x < j && !mine; x++) mine = own.has(rows[x].ent);
    if (mine) for (let x = i; x < j; x++) if (!own.has(rows[x].ent)) cart.set(rows[x].ent, (cart.get(rows[x].ent) ?? 0) + 1);
    i = j;
  }
}
