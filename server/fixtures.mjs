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
 * `ents`: { id, type = "a", item = id * 10, title = "T<id>", artist, band, label, art, released, track }; `buys`: [ent, fan, day].
 */
export function likeIndex(file, { ents, buys, tracks = [], builtAt = 20_000 * 86_400 }) {
  const schema = /SCHEMA = """([\s\S]*?)"""/.exec(fs.readFileSync(new URL("../ml/dataset/like_index.py", import.meta.url), "utf8"))[1];
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`; fs.rmSync(tmp, { force: true });
  const db = new DatabaseSync(tmp); db.exec(schema); db.exec("begin");
  const fans = new Map(); for (const [e] of buys) fans.set(e, (fans.get(e) ?? 0) + 1);
  const ent = db.prepare("insert into ent values (?,?,?,?,?,?,?,?,?,?,?)");
  for (const e of ents) ent.run(e.id, e.type ?? "a", e.item ?? e.id * 10, e.title === undefined ? `T${e.id}` : e.title, e.artist ?? null, e.band ?? null, e.label ?? null, e.art ?? null, e.released ?? null, fans.get(e.id) ?? 0, e.track ?? null);
  const b = db.prepare("insert into buys values (?,?,?)"); const o = db.prepare("insert into owns values (?,?,?)");
  for (const [e, fan, at] of buys) { b.run(e, fan, at); o.run(fan, at, e); }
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
