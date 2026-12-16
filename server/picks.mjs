// The track an album plays (spec 036): of an album's tracks with two or more buyers, the one whose buyers are nearest to what a list is about,
// read at ask time from the week's file (<data>/picks/picks.db, written by ml/jobs/picks.py and taken by take.mjs, which checks it once, when
// it goes into service). Read-only: an ask writes nothing, and nothing of an ask is kept. This file is the one place here that knows the file's
// shape (impl-spec): `vec(id, v)` 64 int8; `pick(album, v)` records of 80 bytes (int64 track, int32 n, float32 scale, 64 int8) in the order ties
// are settled; `second(node, v)` int64 album, int64 track pairs; `meta(k, v)`. The file came from a bucket: every blob is read as untrusted.
import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { Refused } from "./wire.mjs";
import { tasteBody } from "./taste.mjs";

const KEY = /^[at]\d{1,16}$/;
const DIM = 64, REC = 80, RECS = 1_000, PAIR = 16, PAIRS = 50_000;   // the take's own limits
const SLICE = 250;            // albums read between two looks at the deadline and the socket
const BY = ["popular", "taste", "like", "second"];
const MAX_SEEDS = 10, RECENT = 20, RECENT_ROWS = 200;
const META = ["fan_b", "fan_k", "fan_sd", "seed_b", "seed_k", "seed_sd"];
const SAFE = BigInt(Number.MAX_SAFE_INTEGER);
const turn = () => new Promise((resolve) => setImmediate(resolve));
const id = (key) => (key[0] === "t" ? -1 : 1) * Number(key.slice(1));

/** The request, checked whole. A refusal names the field and never a value. `seeds` is read only for `like`, `radio` only for `second`; the fan is never a field. */
export function picksBody(body) {
  const { keys } = tasteBody(body);
  if (!BY.includes(body.by)) throw new Refused(400, "by");
  let seeds, radio;
  if (body.by === "like") {
    seeds = body.seeds;
    if (!Array.isArray(seeds) || seeds.length < 1 || seeds.length > MAX_SEEDS || !seeds.every((s) => typeof s === "string" && KEY.test(s) && Number.isSafeInteger(Number(s.slice(1))))) throw new Refused(400, "seeds");
    seeds = [...new Set(seeds)];
  }
  if (body.by === "second") { radio = body.radio; if (!Number.isSafeInteger(radio) || radio < 0) throw new Refused(400, "radio"); }
  return { keys, by: body.by, seeds, radio };
}

/** An album's records, or null for anything that is not a whole answer: not 80 bytes each, or a track that is not a positive safe integer, an n under 1, a scale that is not a number. */
function records(blob) {
  if (!(blob instanceof Uint8Array) || !blob.byteLength || blob.byteLength % REC || blob.byteLength > REC * RECS) return null;
  const view = new DataView(blob.buffer, blob.byteOffset, blob.byteLength); const out = [];
  for (let i = 0; i < blob.byteLength; i += REC) {
    const track = view.getBigInt64(i, true), n = view.getInt32(i + 8, true), scale = view.getFloat32(i + 12, true);
    if (track < 1n || track > SAFE || n < 1 || !Number.isFinite(scale)) return null;
    out.push({ track: Number(track), n, scale, d: new Int8Array(blob.buffer, blob.byteOffset + i + 16, DIM) });
  }
  return out;
}
/** A radio's (album, track) pairs, a pair that is not two positive safe ids left out. */
function pairs(blob) {
  const out = new Map();
  if (!(blob instanceof Uint8Array) || !blob.byteLength || blob.byteLength % PAIR || blob.byteLength > PAIR * PAIRS) return out;
  const view = new DataView(blob.buffer, blob.byteOffset, blob.byteLength);
  for (let i = 0; i < blob.byteLength; i += PAIR) { const a = view.getBigInt64(i, true), t = view.getBigInt64(i + 8, true); if (a >= 1n && a <= SAFE && t >= 1n && t <= SAFE) out.set(Number(a), Number(t)); }
  return out;
}
/** The unit context of some vectors (blobs of 64 int8): each made unit, their mean made unit again; null where none is a vector or they cancel. */
function context(blobs) {
  const sum = new Float64Array(DIM); let any = false;
  for (const b of blobs) {
    if (!(b instanceof Uint8Array) || b.byteLength !== DIM) continue;
    const v = new Int8Array(b.buffer, b.byteOffset, DIM); let norm = 0; for (let j = 0; j < DIM; j++) norm += v[j] * v[j];
    if (!norm) continue; norm = Math.sqrt(norm); for (let j = 0; j < DIM; j++) sum[j] += v[j] / norm; any = true;
  }
  if (!any) return null;
  let norm = 0; for (let j = 0; j < DIM; j++) norm += sum[j] * sum[j];
  if (!(norm > 1e-12)) return null;
  norm = Math.sqrt(norm); for (let j = 0; j < DIM; j++) sum[j] /= norm;
  return sum;
}
/** The track with the highest ln n + b * n/(n+k) * (d . c) / sd; the first highest wins. */
function best(recs, c, { b, k, sd }) {
  let top = -Infinity, track = recs[0].track;
  for (const r of recs) {
    let dot = 0; for (let j = 0; j < DIM; j++) dot += r.d[j] * c[j];
    const score = Math.log(r.n) + b * r.n / (r.n + k) * r.scale * dot / sd;
    if (score > top) { top = score; track = r.track; }
  }
  return track;
}

/** A file that is swapped by rename, open read-only, reopened when its inode changes; an ask under way keeps the one it began with. */
class Swapped {
  constructor(file, make) { this.file = file; this.make = make; this.cur = null; this.bad = null; }
  /** Throws Refused 404 for no file or one that is not the week's (not opened again until another takes its place). */
  open() {
    let ino; try { ino = fs.statSync(this.file).ino; } catch { throw new Refused(404, "none"); }
    if (this.bad === ino) throw new Refused(404, "none");
    if (this.cur?.ino !== ino) {
      let next; try { next = this.make(this.file, ino); } catch { this.bad = ino; throw new Refused(404, "none"); }
      const old = this.cur; this.cur = next; this.bad = null;
      if (old) { old.stale = true; if (!old.users) old.db.close(); }
    }
    return this.cur;
  }
}
const release = (n) => { if (!--n.users && n.stale) n.db.close(); };

/** One week's file, open read-only, with its statements. */
class Week {
  constructor(file, ino) {
    this.ino = ino; this.users = 0; this.stale = false;
    this.db = new DatabaseSync(file, { readOnly: true });
    try {
      this.db.exec("pragma trusted_schema = off; pragma cache_size = -16384");   // a file from a bucket: read as data
      const meta = Object.fromEntries(this.db.prepare("select k, v from meta").all().map((r) => [r.k, r.v]));
      if (!Number.isFinite(meta.built_at) || meta.dim !== DIM || !META.every((k) => typeof meta[k] === "number" && Number.isFinite(meta[k])) || meta.fan_sd <= 0 || meta.seed_sd <= 0) throw new Error("its meta");
      this.builtAt = meta.built_at;
      this.fan = { b: meta.fan_b, k: meta.fan_k, sd: meta.fan_sd }; this.seed = { b: meta.seed_b, k: meta.seed_k, sd: meta.seed_sd };
      this.vec = this.db.prepare("select v from vec where id = ?"); this.pick = this.db.prepare("select v from pick where album = ?"); this.second = this.db.prepare("select v from second where node = ?");
    } catch (e) { this.db.close(); throw e; }   // a handle left open at each ask would end in no file opening anywhere in the server
  }
}
/** The Like index's `owns` and `ent`, a handle of its own (as scenes.mjs's): a fan's newest purchases. */
class Owns {
  constructor(file, ino) {
    this.ino = ino; this.users = 0; this.stale = false;
    this.db = new DatabaseSync(file, { readOnly: true });
    try { this.db.exec("pragma trusted_schema = off; pragma cache_size = -4096"); this.q = this.db.prepare(`select e.type, e.item from owns o join ent e on e.id = o.ent where o.fan = ? order by o.at desc, o.ent desc limit ${RECENT_ROWS}`); }
    catch (e) { this.db.close(); throw e; }
  }
}

export class Picks {
  /** `likeFile`: the Like index (<data>/like/index.db), for a fan's newest purchases. */
  constructor(file, likeFile) { this.weeks = new Swapped(file, (f, i) => new Week(f, i)); this.owns = new Swapped(likeFile, (f, i) => new Owns(f, i)); }
  /** A fan's newest purchases `has` accepts, as vector ids (an album's, or minus a stand-alone track's): 20 of at most 200 read. Nothing is kept. */
  #recent(fanId, has) {
    const o = this.owns.open(); o.users++;
    try { let kept = 0; for (const r of o.q.all(fanId)) { const v = r.type === "t" ? -r.item : r.item; if (Number.isSafeInteger(v) && has(v) && ++kept >= RECENT) break; } } finally { release(o); }
  }
  /**
   * `{ built_at, picks: [["a123", track], ...] }`: only albums with evidence, in the order asked; `null` where there is no context to pick by
   * (`taste`: no album of the fan's has a vector; `like`: no seed has one). `fanId` is the token's.
   */
  async ask({ keys, by, seeds, radio }, fanId, { deadline = Infinity, closed = () => false } = {}) {
    const w = this.weeks.open(); w.users++;
    try {
      const check = () => { if (closed()) throw new Refused(400, "cut off"); if (Date.now() > deadline) throw new Refused(503, "deadline"); };
      check();
      let c = null, p = null, second = null;
      if (by === "taste" || by === "like") {
        const blobs = [];
        if (by === "like") for (const s of seeds) blobs.push(w.vec.get(id(s))?.v);
        else { try { this.#recent(fanId, (v) => { const b = w.vec.get(v)?.v; if (b?.byteLength !== DIM) return false; blobs.push(b); return true; }); } catch { return null; } }
        c = context(blobs); if (!c) return null;
        p = by === "taste" ? w.fan : w.seed;
      }
      if (by === "second") second = pairs(w.second.get(radio)?.v);
      const out = [];
      for (let i = 0; i < keys.length; i++) {
        if (i && i % SLICE === 0) { await turn(); check(); }
        if (keys[i][0] !== "a") continue;
        const album = id(keys[i]); if (!Number.isSafeInteger(album)) continue;
        const recs = records(w.pick.get(album)?.v); if (!recs) continue;
        out.push([keys[i], second?.get(album) ?? (c ? best(recs, c, p) : recs[0].track)]);
      }
      return { built_at: w.builtAt, picks: out };
    } finally { release(w); }
  }
}
