// Sort by your taste on the server (spec 026): how close each album of a list is to the asking fan, read at ask time from the
// night's vectors (<data>/vectors/vectors.db, written by ml/jobs/cg.py and taken by take.mjs, which checks its schema once, when
// it goes into service). Read-only: an ask writes nothing, anywhere, and nothing of an ask is kept (AC-11). This file is the one
// place here that knows the file's shape: `album(id, v)` where the id is an album's or minus a stand-alone track's, `fan(id, v)`,
// `meta(k, v)` with `built_at`; each `v` 64 little-endian 32-bit floats, L2-normalised. The wire keeps `a123` and `t456`.
import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { Refused } from "./wire.mjs";

export const MAX_KEYS = 2_000;
const KEY = /^[at]\d{1,16}$/;
const DIM = 64;
const SLICE = 250;            // keys read between two looks at the deadline and the socket

/** The request, checked whole (AC-11). A refusal names the field and never a value; repeats are dropped. */
export function tasteBody(body) {
  const keys = body && typeof body === "object" && !Array.isArray(body) ? body.keys : undefined;
  if (!Array.isArray(keys) || keys.length < 1 || keys.length > MAX_KEYS || !keys.every((k) => typeof k === "string" && KEY.test(k))) throw new Refused(400, "keys");
  return { keys: [...new Set(keys)] };
}

/** A vector out of a blob, or null for anything that is not 64 floats. Through a DataView: a Uint8Array from SQLite has no alignment a Float32Array view can rely on. */
export function floats(blob) {
  if (!(blob instanceof Uint8Array) || blob.byteLength !== DIM * 4) return null;
  const view = new DataView(blob.buffer, blob.byteOffset, blob.byteLength); const out = new Float32Array(DIM);
  for (let i = 0; i < DIM; i++) out[i] = view.getFloat32(i * 4, true);
  return out;
}

const turn = () => new Promise((resolve) => setImmediate(resolve));

/** A row of `near` (ml/jobs/cg.py `near`): up to 100 little-endian int64, nearest first, zeros past the last. The take checks the shape and this
    reads it as untrusted all the same: anything but a blob of 8 to 800 bytes in eights is no row, and an id JavaScript cannot hold exactly ends it. */
export function neighbours(blob) {
  if (!(blob instanceof Uint8Array) || blob.byteLength < 8 || blob.byteLength > 800 || blob.byteLength % 8) return [];
  const view = new DataView(blob.buffer, blob.byteOffset, blob.byteLength); const out = [];
  for (let i = 0; i < blob.byteLength; i += 8) {
    const id = view.getBigInt64(i, true);
    if (id === 0n || id > BigInt(Number.MAX_SAFE_INTEGER) || id < -BigInt(Number.MAX_SAFE_INTEGER)) break;
    out.push(Number(id));
  }
  return out;
}

/** One night's file, open read-only, with its statements. Resident: SQLite's page cache, 16 MB at most. */
class Night {
  constructor(file, ino) {
    this.ino = ino; this.users = 0; this.stale = false;
    this.db = new DatabaseSync(file, { readOnly: true });
    try {
      // A file from elsewhere (022): read as data.
      this.db.exec("pragma trusted_schema = off; pragma cache_size = -16384");
      this.builtAt = this.db.prepare("select v from meta where k = 'built_at'").get()?.v;
      if (!Number.isFinite(this.builtAt)) throw new Error("no built_at");   // the device refuses an answer without it
      this.fan = this.db.prepare("select v from fan where id = ?");
      this.album = this.db.prepare("select v from album where id = ?");
      // 027 slice C: each album's nearest, one row an album. A file with no such table, or none in it yet (every night before the first
      // week that makes them), has no index; Your taste reads it all the same.
      try { this.near = this.db.prepare("select 1 from near limit 1").get() ? this.db.prepare("select v from near where id = ?") : null; } catch { this.near = null; }
    } catch (e) { this.db.close(); throw e; }   // a handle left open at each ask would end in no file opening anywhere in the server
  }
}

export class Taste {
  constructor(file) { this.file = file; this.night = null; this.bad = null; }
  /** The file as it is now: opened again when the night has replaced it (a swapped link is a new inode). An ask under way keeps the one it began with. */
  open() {
    let ino; try { ino = fs.statSync(this.file).ino; } catch { throw new Refused(404, "none"); }
    // A file that is not the night's (the take checks one before it serves, so: damaged since, or put by hand) is no file, and is
    // not opened again until another takes its place.
    if (this.bad === ino) throw new Refused(404, "none");
    if (this.night?.ino !== ino) {
      let next; try { next = new Night(this.file, ino); } catch { this.bad = ino; throw new Refused(404, "none"); }
      const old = this.night; this.night = next; this.bad = null;
      if (old) { old.stale = true; if (!old.users) old.db.close(); }
    }
    return this.night;
  }
  /**
   * The fan's score for each key that has a vector: a whole number 0 to 1000, `round((cosine + 1) * 500)`, comparable across asks of
   * the same night. `null` when the fan has no vector. One point read a key; `deadline` (a time) refuses with 503 and `closed()`
   * ends an ask nobody waits for, each looked at before the first read and every 250 after, with the loop given back in between.
   */
  /**
   * 027 slice C: the albums nearest each key in the candidate model, in order, from the night's `near` table: one point read a key (an
   * album's id, or minus a stand-alone track's). `null` when the file has no index; `[]` for a key with no row. No fan's row is read.
   */
  async near(keys, { deadline = Infinity, closed = () => false } = {}) {
    const n = this.open(); n.users++;
    try {
      const check = () => { if (closed()) throw new Refused(400, "cut off"); if (Date.now() > deadline) throw new Refused(503, "deadline"); };
      check();
      if (!n.near) return null;
      const rows = [];
      for (let i = 0; i < keys.length; i++) { if (i && i % SLICE === 0) { await turn(); check(); } rows.push(neighbours(n.near.get(keys[i])?.v)); }
      return { built_at: n.builtAt, rows };
    } finally { if (!--n.users && n.stale) n.db.close(); }
  }
  async ask(fanId, keys, { deadline = Infinity, closed = () => false } = {}) {
    const n = this.open(); n.users++;
    try {
      const check = () => { if (closed()) throw new Refused(400, "cut off"); if (Date.now() > deadline) throw new Refused(503, "deadline"); };
      check();
      const fan = floats(n.fan.get(fanId)?.v);
      if (!fan) return null;
      const scores = [];
      for (let i = 0; i < keys.length; i++) {
        if (i && i % SLICE === 0) { await turn(); check(); }
        const id = Number(keys[i].slice(1));
        const v = floats(n.album.get(keys[i][0] === "a" ? id : -id)?.v);
        if (!v) continue;
        let dot = 0; for (let j = 0; j < DIM; j++) dot += fan[j] * v[j];
        if (Number.isFinite(dot)) scores.push([keys[i], Math.min(1000, Math.max(0, Math.round((dot + 1) * 500)))]);
      }
      return { built_at: n.builtAt, scores };
    } finally { if (!--n.users && n.stale) n.db.close(); }
  }
}
