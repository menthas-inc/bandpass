// Test rows for the server's tests. Placeholder ids and text only.
import fs from "node:fs";
import path from "node:path";
import { deflateSync } from "node:zlib";
import { DatabaseSync } from "node:sqlite";
import { sha } from "./wire.mjs";

/** A wire row as the Mac sends it: the text deflated and base64, the checksum of the text. */
export const row = (id, text = JSON.stringify({ n: id }), o = {}) => ({
  id, endpoint: "band_details", key: `band_details {"band_id":${id}}`, params: JSON.stringify({ band_id: id }), fetched_at: 1_000 + id, status: 200, ms: 120,
  outcome: "ok", requesters: ["ring1"], priority: 3, body: deflateSync(text).toString("base64"), sha: sha(text), ...o,
});

/**
 * A Like this index (spec 020) as the night writes it, under another name and renamed. The schema is read out of
 * ml/dataset/like_index.py, so the route's tests and the step that builds the real file cannot drift apart.
 * `ents`: { id, type = "a", item = id * 10, title = "T<id>", artist, band, label, art, released, track }; `buys`: [ent, fan, day]; `owned`: the same, of the person (036): in `owns` alone.
 */
export function likeIndex(file, { ents, buys, owned = [], tracks = [], builtAt = 20_000 * 86_400 }) {
  const schema = /SCHEMA = """([\s\S]*?)"""/.exec(fs.readFileSync(new URL("../ml/dataset/like_index.py", import.meta.url), "utf8"))[1];
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`; fs.rmSync(tmp, { force: true });
  const db = new DatabaseSync(tmp); db.exec(schema); db.exec("begin");
  const fans = new Map(); for (const [e] of buys) fans.set(e, (fans.get(e) ?? 0) + 1);
  const ent = db.prepare("insert into ent values (?,?,?,?,?,?,?,?,?,?,?)");
  for (const e of ents) ent.run(e.id, e.type ?? "a", e.item ?? e.id * 10, e.title === undefined ? `T${e.id}` : e.title, e.artist ?? null, e.band ?? null, e.label ?? null, e.art ?? null, e.released ?? null, fans.get(e.id) ?? 0, e.track ?? null);
  const b = db.prepare("insert into buys values (?,?,?)"); const o = db.prepare("insert into owns values (?,?,?)");
  for (const [e, fan, at] of buys) { b.run(e, fan, at); o.run(fan, at, e); }
  for (const [e, fan, at] of owned) o.run(fan, at, e);
  const tr = db.prepare("insert into track values (?,?)"); for (const [id, e] of tracks) tr.run(id, e);
  db.prepare("insert into meta values (?,?,?)").run(builtAt, "like@020.1", new Set(buys.map((x) => x[1])).size);
  db.exec("commit"); db.close();
  fs.renameSync(tmp, file);
}

/** A unit-ish vector for the vectors fixture: 64 little-endian float32, zero but for `value` at `axis` (and a second pair when given). */
export function unit(axis, value = 1, axis2, value2) {
  const v = new Float32Array(64); v[axis] = value; if (axis2 !== undefined) v[axis2] = value2;
  return Buffer.from(v.buffer);
}
/**
 * The night's vectors file (spec 025's impl-spec; spec 026 reads it) under another name and renamed, as the take puts one in service:
 * `album(id integer primary key, v blob)` where the id is an album's or minus a stand-alone track's, `fan(id, v)`, `near(id, v)`,
 * `meta(k text primary key, v)` holding `built_at`, `cg_run` and `dim`. `albums` and `fans`: [id, blob] pairs, hand-made.
 * `near` (027 slice C): [id, neighbours] pairs written as `ml/jobs/cg.py` writes them, 100 little-endian int64 after the key, nearest
 * first, zeros past the last; or [id, blob] for a row of another shape.
 */
export function nearBlob(ids, k = 100) { const b = Buffer.alloc(k * 8); ids.slice(0, k).forEach((id, i) => b.writeBigInt64LE(BigInt(id), i * 8)); return b; }
export function vectorsDb(file, { albums = [], fans = [], near = [], builtAt = 1_796_000_000, run = "t-20261122-0000000c" } = {}) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`; fs.rmSync(tmp, { force: true });
  const db = new DatabaseSync(tmp);
  db.exec("create table album(id integer primary key, v blob); create table fan(id integer primary key, v blob); create table near(id integer primary key, v blob); create table meta(k text primary key, v)");
  const a = db.prepare("insert into album values (?, ?)"); for (const [id, v] of albums) a.run(id, v);
  const f = db.prepare("insert into fan values (?, ?)"); for (const [id, v] of fans) f.run(id, v);
  const nr = db.prepare("insert into near values (?, ?)"); for (const [id, v] of near) nr.run(id, Array.isArray(v) ? nearBlob(v) : v);
  const m = db.prepare("insert into meta values (?, ?)"); m.run("built_at", builtAt); m.run("cg_run", run); m.run("dim", 64);
  db.close();
  fs.renameSync(tmp, file);
}

/** One `pick` record (spec 036 impl-spec, picks.db): 80 bytes, little-endian: int64 track, int32 n, float32 scale, 64 int8. `v`: 64 numbers already rounded. */
export function pickRec(track, n, scale, v) {
  const b = Buffer.alloc(80); b.writeBigInt64LE(BigInt(track), 0); b.writeInt32LE(n, 8); b.writeFloatLE(scale, 12); Buffer.from(Int8Array.from(v)).copy(b, 16); return b;
}
/** An int8 vector as `ml/jobs/picks.py` writes one, round(127 x): zero but for `value` at `axis` (and a second pair when given). A Buffer of 64. */
export function q8(axis, value = 1, axis2, value2) {
  const v = new Int8Array(64); v[axis] = Math.round(127 * value); if (axis2 !== undefined) v[axis2] = Math.round(127 * value2); return Buffer.from(v.buffer);
}
/**
 * The week's picks file (spec 036's impl-spec; `ml/jobs/picks.py` writes it, server/picks.mjs reads it) under another name and renamed.
 * `vecs`: [id, 64 bytes] (an album's id, or minus a stand-alone track's); `picks`: [album, [[track, n, scale, v], ...]] in the order ties
 * are settled, or [album, blob] for one of another shape; `second`: [radio, [[album, track], ...]] as int64 pairs, or [radio, blob].
 * `meta` overrides the defaults; a value of undefined leaves the key out.
 */
export function picksDb(file, { vecs = [], picks = [], second = [], meta = {} } = {}) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`; fs.rmSync(tmp, { force: true });
  const db = new DatabaseSync(tmp);
  db.exec("create table meta(k text primary key, v); create table vec(id integer primary key, v blob); create table pick(album integer primary key, v blob); create table second(node integer primary key, v blob)");
  const m = db.prepare("insert into meta values (?, ?)");
  const base = { built_at: 1_796_000_000, cg_run: "t-20261213-3ebeecb8", release: "v36", dim: 64, floor: 2, fan_b: 2, fan_k: 3, fan_sd: 0.1, seed_b: 4, seed_k: 10, seed_sd: 0.1 };
  for (const [k, v] of Object.entries({ ...base, ...meta })) if (v !== undefined) m.run(k, v);
  const vec = db.prepare("insert into vec values (?, ?)"); for (const [id, v] of vecs) vec.run(id, v);
  const pick = db.prepare("insert into pick values (?, ?)"); for (const [album, v] of picks) pick.run(album, Array.isArray(v) ? Buffer.concat(v.map((r) => pickRec(...r))) : v);
  const sec = db.prepare("insert into second values (?, ?)");
  for (const [node, v] of second) sec.run(node, Array.isArray(v) ? Buffer.concat(v.map(([a, t]) => { const b = Buffer.alloc(16); b.writeBigInt64LE(BigInt(a), 0); b.writeBigInt64LE(BigInt(t), 8); return b; })) : v);
  db.close();
  fs.renameSync(tmp, file);
}
