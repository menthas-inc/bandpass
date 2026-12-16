// The take (spec 022 B8, AC-17): what the server asked for, whole and checked, into a folder of its own; nothing else.
// Run: node --test "server/**/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { State } from "./state.mjs";
import { Take } from "./take.mjs";
import { Links } from "./serve.mjs";
import { likeIndex, picksDb, q8 } from "./fixtures.mjs";

const hex = (b) => createHash("sha256").update(b).digest("hex");
const HOUR = 3_600_000, DAY = 86_400_000, T0 = Date.UTC(2026, 10, 25, 8, 50);
const R1 = "n-20261125-00000001", R2 = "n-20261125-00000002", R3 = "n-20261126-00000003", TR = "t-20261125-00000009";
class Fake {
  constructor() { this.o = new Map(); this.gets = []; this.fails = () => null; this.lie = null; }
  async get(key, { to = null, max = 64 << 20 } = {}) {
    this.gets.push(key); const e = this.fails(key); if (e) throw e;
    const b = this.o.get(key); if (!b) return null; if (b.length > max) throw new Error(`bucket: GET ${key}: larger than ${max} bytes`);
    if (!to) return b; fs.writeFileSync(to, b); return { size: b.length, sha256: hex(b) };
  }
  async list(prefix) { return [...this.o].filter(([k]) => k.startsWith(prefix)).sort().map(([key, b]) => ({ key, size: b.length })); }
  async del(key) { this.o.delete(key); }
  put(key, v) { this.o.set(key, Buffer.isBuffer(v) ? v : Buffer.from(typeof v === "string" ? v : JSON.stringify(v))); }
}
const list = (fan) => JSON.stringify({ fan_id: fan, items: [{ album_id: 1 }] });
const ents = (n) => Array.from({ length: n }, (_, i) => ({ id: i + 1 }));
// Thirty fans who each hold entity 1 and some others, so a walk from it answers.
const buys = (n) => { const out = []; for (let f = 1; f <= 30; f++) for (let e = 1; e <= n; e++) if (e === 1 || (e + f) % 2) out.push([e, f, 19_000]); return out; };
function index(dir, n, name = "index.db") { const f = path.join(dir, name); likeIndex(f, { ents: ents(n), buys: buys(n) }); return f; }

function world(t, { mode = "serve", fans = [5, 900], own = 20 } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "take-")); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const data = path.join(dir, "data"); fs.mkdirSync(path.join(data, "night"), { recursive: true });
  if (own) index(path.join(data, "like"), own);
  const clock = { now: T0 }, said = []; const db = new DatabaseSync(":memory:"); const state = new State(db, { now: () => clock.now });
  for (const f of fans) state.addFan(`fan${f}`, f);
  const work = new Fake(), releases = new Fake(); const room = { free: 100e9 }; const links = new Links(data, () => {}); links.migrate();
  const make = () => new Take({ state, work, releases, links, dataDir: data, mode, now: () => clock.now, log: (l) => said.push(l), free: () => room.free });
  const w = { dir, data, work, releases, links, clock, said, state, db, room, make, take: make(),
    run(id = R1, o = {}) { state.addRun({ id, kind: "night", version: 12, askedAt: clock.now, upto: 1999, fans, ...o }); },
    publish(run, kind, files, o = {}) {
      for (const [name, body] of Object.entries(files)) work.put(`runs/${run}/${kind}/${name}`, body);
      work.put(`runs/${run}/${kind}.json`, { run, kind, built_at: clock.now, upto: 1999, model: null, not_scored: [], files: Object.entries(files).map(([name, body]) => ({ name, size: Buffer.byteLength(body), sha256: hex(body) })), ...o });
    },
    kept: (kind) => { try { return fs.readdirSync(path.join(data, "taken", kind)).sort(); } catch { return []; } },
    file: (kind, run, name) => fs.readFileSync(path.join(data, "taken", kind, run, name), "utf8"),
    why: (kind) => w.take.state()[kind]?.refused ?? null };
  return w;
}
const LISTS = { "5.json": list(5), "900.json": list(900) };
const SCENES = { "5.json": JSON.stringify({ v: 2, built_at: T0, nodes: [{ id: 11, name: "Scene", sentence: "", level: 0, count: 2 }] }), "900.json": JSON.stringify({ v: 2, built_at: T0, nodes: [] }) };

test("each kind is taken when it is there, whole, by itself, and once", async (t) => {
  const w = world(t); w.run(); await w.take.tick(); assert.deepEqual(w.kept("lists"), []);
  w.publish(R1, "lists", LISTS); await w.take.tick(); assert.deepEqual([w.kept("lists"), w.kept("scenes")], [[R1], []]); assert.equal(w.file("lists", R1, "5.json"), list(5));
  w.publish(R1, "scenes", SCENES); const f = index(w.dir, 20); w.publish(R1, "like", { "index.db": fs.readFileSync(f) }); await w.take.tick();
  assert.deepEqual([w.kept("scenes"), w.kept("like")], [[R1], [R1]], w.said.join()); assert.deepEqual(["lists", "scenes", "like"].map(w.why), [null, null, null]);
  assert.equal(w.take.state().like.run, R1);
  const n = w.work.gets.filter((k) => /lists|scenes|like/.test(k)).length; await w.take.tick(); assert.equal(w.work.gets.filter((k) => /lists|scenes|like/.test(k)).length, n, "nothing is fetched twice");
  assert.equal(w.take.state().lists.run, R1); assert.equal(w.links.current("lists"), R1);
});

const refusals = {
  "another run's list": [(w) => w.publish(R1, "lists", LISTS, { run: R2 }), "another run"],
  "another kind's": [(w) => w.publish(R1, "lists", LISTS, { kind: "scenes" }), "another run"],
  "another last id": [(w) => w.publish(R1, "lists", LISTS, { upto: 2999 }), "another last id"],
  "not JSON": [(w) => w.work.put(`runs/${R1}/lists.json`, "{"), "its list does not parse"],
  "no files": [(w) => w.publish(R1, "lists", {}), "its list is not one"],
  "a name in a folder": [(w) => w.publish(R1, "lists", { "a/5.json": list(5), ...LISTS }), "a name"],
  "a name above": [(w) => w.publish(R1, "lists", { "../5.json": list(5), ...LISTS }), "a name"],
  "an absolute name": [(w) => w.publish(R1, "lists", { "/etc/5.json": list(5), ...LISTS }), "a name"],
  "a name of another shape": [(w) => w.publish(R1, "lists", { "latest.json": list(5), ...LISTS }), "a name"],
  "a name twice": [(w) => w.publish(R1, "lists", LISTS, { files: [5, 5].map(() => ({ name: "5.json", size: 1, sha256: "0".repeat(64) })) }), "a name"],
  "a size that is not one": [(w) => w.publish(R1, "lists", LISTS, { files: [{ name: "5.json", size: -1, sha256: "0".repeat(64) }] }), "its list is not one"],
  "a file over its cap": [(w) => w.publish(R1, "lists", { "5.json": JSON.stringify({ items: [1], x: "y".repeat(4 << 20) }), "900.json": list(900) }), "a size"],
  "a size that is not the file's": [(w) => { w.publish(R1, "lists", LISTS); w.work.put(`runs/${R1}/lists/5.json`, "short"); }, "5.json is not the one named"],
  "a longer file": [(w) => { w.publish(R1, "lists", LISTS); w.work.put(`runs/${R1}/lists/5.json`, `${list(5)} `); }, "5.json is not the one named"],
  "a checksum": [(w) => { w.publish(R1, "lists", LISTS); w.work.put(`runs/${R1}/lists/5.json`, list(6)); }, "5.json is not the one named"],
  "too little room": [(w) => { w.publish(R1, "lists", LISTS); w.room.free = 5e9; }, "no room"],
  "a list that does not parse": [(w) => w.publish(R1, "lists", { ...LISTS, "5.json": "{" }), "5.json is not usable"],
  "a list with no items": [(w) => w.publish(R1, "lists", { ...LISTS, "5.json": JSON.stringify({ items: [] }) }), "5.json is not usable"],
  "a fan without a list": [(w) => w.publish(R1, "lists", { "5.json": list(5) }), "fan 900 has none"],
  "a fan nobody asked for": [(w) => w.publish(R1, "lists", { ...LISTS, "77.json": list(77) }), "fan 77 was not asked for"],
  "scenes of the old shape": [(w) => w.publish(R1, "scenes", { ...SCENES, "5.json": JSON.stringify({ ids: [1], pct: [] }) }), "5.json is not usable", "scenes"],
  "scenes with no v": [(w) => w.publish(R1, "scenes", { ...SCENES, "5.json": JSON.stringify({ built_at: T0, nodes: [] }) }), "5.json is not usable", "scenes"],
  "an index that is not one": [(w) => w.publish(R1, "like", { "index.db": "not a database" }), "index.db is not usable", "like"],
  "an index with something that runs": [(w) => { const f = index(w.dir, 20); const d = new DatabaseSync(f); d.exec("create view v as select 1"); d.close(); w.publish(R1, "like", { "index.db": fs.readFileSync(f) }); }, "index.db is not usable", "like"],
  "an index that answers nothing": [(w) => { const f = path.join(w.dir, "i.db"); likeIndex(f, { ents: ents(20), buys: [] }); w.publish(R1, "like", { "index.db": fs.readFileSync(f) }); }, "index.db is not usable", "like"],
  "an index whose ids would fill the memory": [(w) => { const f = index(w.dir, 20); const d = new DatabaseSync(f); d.exec("insert into ent(id, type, item, fans) values (4000000000, 'a', 9, 0)"); d.close(); w.publish(R1, "like", { "index.db": fs.readFileSync(f) }); }, "index.db is not usable", "like"],
  "an index a tenth smaller": [(w) => w.publish(R1, "like", { "index.db": fs.readFileSync(index(w.dir, 17)) }), "17 entities, 20 in service", "like"],
};
for (const [name, [make, why, kind = "lists"]] of Object.entries(refusals)) {
  test(`refused whole, with its reason: ${name}`, async (t) => {
    const w = world(t); w.run(); make(w); const before = fs.readdirSync(w.dir, { recursive: true }).filter((p) => !/taken/.test(p)).sort();
    await w.take.tick(); assert.equal(w.why(kind), why); assert.deepEqual(w.kept(kind), [], "not a file of it stays");
    assert.deepEqual(fs.readdirSync(w.dir, { recursive: true }).filter((p) => !/taken/.test(p)).sort(), before, "nothing outside its folder");
    const n = w.work.gets.filter((k) => k.startsWith(`runs/${R1}/${kind}/`)).length; await w.take.tick(); assert.equal(w.work.gets.filter((k) => k.startsWith(`runs/${R1}/${kind}/`)).length, n, "not tried again as it is");
  });
}

test("what was refused is tried again when its list changes, as after a run started again", async (t) => {
  const w = world(t); w.run(); w.publish(R1, "lists", { "5.json": list(5) }); await w.take.tick(); assert.equal(w.why("lists"), "fan 900 has none");
  w.publish(R1, "lists", LISTS); await w.take.tick(); assert.deepEqual([w.kept("lists"), w.why("lists")], [[R1], null]);
});

test("a refusal is no longer said once a newer run of the kind is taken", async (t) => {
  // Seen live 2026-12-08: the night page said the scenes were refused for two days after they had been taken.
  const w = world(t); w.run(R1); w.publish(R1, "scenes", {}); await w.take.tick(); assert.equal(w.why("scenes"), "its list is not one");
  w.clock.now += 60_000; w.run(R2); w.publish(R2, "scenes", SCENES); await w.take.tick();
  assert.deepEqual([w.kept("scenes"), w.why("scenes")], [[R2], null]);
});

test("no more of a file is ever read than its list says it is", async (t) => {
  const w = world(t); w.run(); w.publish(R1, "lists", LISTS); const asked = []; const get = w.work.get.bind(w.work);
  w.work.get = (key, o) => { if (o?.to) asked.push(o.max); return get(key, o); }; await w.take.tick(); assert.deepEqual(asked, [list(5).length, list(900).length]);
});

test("a list that keeps changing is not downloaded for ever", async (t) => {
  const w = world(t); w.run(); let n = 0;
  for (let i = 0; i < 40; i++) { w.publish(R1, "lists", { ...LISTS, "900.json": "{" }, { built_at: i }); w.work.gets.length = 0; await w.take.tick(); n += w.work.gets.filter((k) => k.endsWith("/5.json")).length; }
  assert.equal(n, 20); assert.deepEqual(w.kept("lists"), []);
});

test("room that comes back is enough to take it", async (t) => {
  const w = world(t); w.run(); w.publish(R1, "lists", LISTS); w.room.free = 5e9; await w.take.tick(); assert.equal(w.why("lists"), "no room");
  w.room.free = 100e9; await w.take.tick(); assert.deepEqual([w.kept("lists"), w.why("lists")], [[R1], null]);
});

test("a fan named as not scored needs no list; an index within a tenth is taken; with none in service any that answers is", async (t) => {
  const w = world(t); w.run(); w.publish(R1, "lists", { "5.json": list(5) }, { not_scored: [900] }); w.publish(R1, "like", { "index.db": fs.readFileSync(index(w.dir, 18)) }); await w.take.tick();
  assert.deepEqual([w.kept("lists"), w.kept("like")], [[R1], [R1]], JSON.stringify(w.take.state()));
  const x = world(t, { own: 0 }); x.run(); x.publish(R1, "like", { "index.db": fs.readFileSync(index(x.dir, 5)) }); await x.take.tick(); assert.deepEqual(x.kept("like"), [R1]);
});

test("a run the server did not ask for is never looked at, and one that is not newer than what was taken is refused", async (t) => {
  // (The day's sweep reads one pointer of its own, the candidate model in use: spec 025. No run's file is read.)
  const w = world(t); w.publish(R2, "lists", LISTS); await w.take.tick(); assert.deepEqual([w.work.gets.filter((k) => !k.startsWith("models/") || !k.endsWith(".json")), w.kept("lists")], [[], []]);
  w.run(R1); w.clock.now += 60_000; w.run(R2); await w.take.tick(); assert.deepEqual(w.kept("lists"), [R2]);
  w.publish(R1, "lists", LISTS); await w.take.tick(); assert.deepEqual(w.kept("lists"), [R2]); assert.equal(w.take.state().lists.run, R2);
});

// Spec 025 slice 1: the night's vectors, one SQLite file. Unit vectors of 64 little-endian floats; ids are an album's, or minus a stand-alone track's.
const vec = (i) => { const v = new Float32Array(64); v[i % 64] = 1; return Buffer.from(v.buffer); };
function vectors(dir, { albums = 20, fans = [5, 900], run = "t-20261122-0000000c", name = "v.db", edit = null } = {}) {
  const f = path.join(dir, name); fs.rmSync(f, { force: true }); const d = new DatabaseSync(f);
  d.exec("create table album(id integer primary key, v blob); create table fan(id integer primary key, v blob); create table near(id integer primary key, v blob); create table meta(k text primary key, v)");
  const a = d.prepare("insert into album values (?, ?)"); for (let i = 1; i <= albums; i++) a.run(i % 7 ? i : -i, vec(i));
  const q = d.prepare("insert into fan values (?, ?)"); for (const id of fans) q.run(id, vec(id));
  const m = d.prepare("insert into meta values (?, ?)"); m.run("built_at", 1_796_000_000); m.run("cg_run", run); m.run("dim", 64);
  edit?.(d); d.close(); return fs.readFileSync(f);
}
const rows = (file, table) => { const d = new DatabaseSync(file, { readOnly: true }); try { return d.prepare(`select id from ${table} order by id`).all().map((r) => r.id); } finally { d.close(); } };

test("the vectors are taken as one file, checked as data, and go into service", async (t) => {
  const w = world(t); w.run(); w.publish(R1, "vectors", { "vectors.db": vectors(w.dir) }); await w.take.tick();
  assert.deepEqual(w.kept("vectors"), [R1], w.said.join()); assert.equal(w.why("vectors"), null); assert.equal(w.links.current("vectors"), R1);
  assert.deepEqual(rows(path.join(w.data, "vectors/vectors.db"), "fan"), [5, 900]); assert.equal(rows(path.join(w.data, "vectors/vectors.db"), "album").length, 20);
  // The night's other kinds do not wait for it, and it does not wait for them.
  assert.deepEqual(w.kept("lists"), []);
});

test("a fan who is not listed has no row in the vectors once they are taken, and the file is not written again after", async (t) => {
  const w = world(t); w.run(); w.publish(R1, "vectors", { "vectors.db": vectors(w.dir, { fans: [5, 77, 900] }) }, { fans: undefined }); await w.take.tick();
  const f = path.join(w.data, "taken/vectors", R1, "vectors.db"); assert.deepEqual(rows(f, "fan"), [5, 900]);
  const at = fs.statSync(f).mtimeMs; w.clock.now += 60_000; await w.take.tick(); await w.take.tick(); assert.equal(fs.statSync(f).mtimeMs, at);
  assert.deepEqual(fs.readdirSync(path.dirname(f)), ["vectors.db"], "no journal is left beside it");
});

const vectorRefusals = {
  "not a database": [() => "not a database", "vectors.db is not usable"],
  "a table that is not its own": [(w) => vectors(w.dir, { edit: (d) => d.exec("create table extra(x)") }), "vectors.db is not usable"],
  "something that runs": [(w) => vectors(w.dir, { edit: (d) => d.exec("create view v as select 1") }), "vectors.db is not usable"],
  "a trigger": [(w) => vectors(w.dir, { edit: (d) => d.exec("create trigger tr after insert on fan begin delete from album; end") }), "vectors.db is not usable"],
  "no fans' table": [(w) => vectors(w.dir, { edit: (d) => d.exec("drop table fan") }), "vectors.db is not usable"],
  "no night named": [(w) => vectors(w.dir, { edit: (d) => d.exec("delete from meta where k = 'built_at'") }), "vectors.db is not usable"],
  "a model's run that is not one": [(w) => vectors(w.dir, { run: "../../etc" }), "vectors.db is not usable"],
  "another width": [(w) => vectors(w.dir, { edit: (d) => d.exec("update meta set v = 32 where k = 'dim'") }), "vectors.db is not usable"],
  "a vector of another length": [(w) => vectors(w.dir, { edit: (d) => d.prepare("update album set v = ? where id = 3").run(Buffer.alloc(255)) }), "vectors.db is not usable"],
  "an album's neighbours that are not whole ids": [(w) => vectors(w.dir, { edit: (d) => d.prepare("insert into near values (3, ?)").run(Buffer.alloc(12)) }), "vectors.db is not usable"],
  "more than a hundred neighbours an album": [(w) => vectors(w.dir, { edit: (d) => d.prepare("insert into near values (3, ?)").run(Buffer.alloc(808)) }), "vectors.db is not usable"],
  "neighbours that are not bytes": [(w) => vectors(w.dir, { edit: (d) => d.prepare("insert into near values (3, 'ids')").run() }), "vectors.db is not usable"],
  "no albums": [(w) => vectors(w.dir, { albums: 0 }), "vectors.db is not usable"],
};
for (const [name, [make, why]] of Object.entries(vectorRefusals)) {
  test(`the vectors are refused whole, with the reason: ${name}`, async (t) => {
    const w = world(t); w.run(); w.publish(R1, "vectors", { "vectors.db": make(w) }); await w.take.tick();
    assert.equal(w.why("vectors"), why); assert.deepEqual(w.kept("vectors"), []); assert.equal(w.links.current("vectors"), "own");
  });
}

test("vectors a tenth under the ones in service are refused; the two newest are kept and the one before can be put back", async (t) => {
  const w = world(t); w.run(); w.publish(R1, "vectors", { "vectors.db": vectors(w.dir, { albums: 20 }) }); await w.take.tick();
  w.clock.now += HOUR; w.run(R2); w.publish(R2, "vectors", { "vectors.db": vectors(w.dir, { albums: 17 }) }); await w.take.tick();
  assert.equal(w.why("vectors"), "17 albums, 20 in service"); assert.equal(w.links.current("vectors"), R1);
  w.clock.now += HOUR; w.run(R3); w.publish(R3, "vectors", { "vectors.db": vectors(w.dir, { albums: 19 }) }); await w.take.tick();
  assert.equal(w.links.current("vectors"), R3); assert.deepEqual(w.kept("vectors"), [R1, R3].sort());
  assert.equal(w.links.back("vectors", w.take.order("vectors")), R1); assert.equal(rows(path.join(w.data, "vectors/vectors.db"), "album").length, 20);
});

// Spec 031: the scenes atlas, one SQLite file, not fan-keyed.
function atlas(dir, { albums = 20, arm = "ee592b54f0f0", name = "atlas.db", edit = null } = {}) {
  const f = path.join(dir, name); fs.rmSync(f, { force: true }); const d = new DatabaseSync(f);
  d.exec("create table meta(k text primary key, v); create table node(id integer primary key, parent integer, level integer, size integer); create table album(id integer primary key, node integer, buyers integer, frozen integer); create table name(node integer primary key, name text, sentence text, aliases text, flags text); create table radio(node integer, rank integer, album integer, buyers integer, primary key (node, rank))");
  const m = d.prepare("insert into meta values (?, ?)"); m.run("built_at", 1_796_000_000); m.run("release", "v23"); m.run("arm", arm);
  d.prepare("insert into node values (0, -1, 0, 1)").run();
  const a = d.prepare("insert into album values (?, 0, 1, 1)"); for (let i = 1; i <= albums; i++) a.run(i);
  edit?.(d); d.close(); return fs.readFileSync(f);
}

test("the scenes atlas is taken as one file, checked as data, and goes into service", async (t) => {
  const w = world(t); w.run(); w.publish(R1, "atlas", { "atlas.db": atlas(w.dir) }); await w.take.tick();
  assert.deepEqual(w.kept("atlas"), [R1], w.said.join()); assert.equal(w.why("atlas"), null); assert.equal(w.links.current("atlas"), R1);
  assert.equal(rows(path.join(w.data, "scenes2/atlas.db"), "album").length, 20);
  assert.deepEqual(w.kept("lists"), [], "the night's other kinds do not wait for it");
});

const atlasRefusals = {
  "not a database": [() => "not a database", "atlas.db is not usable"],
  "a table that is not its own": [(w) => atlas(w.dir, { edit: (d) => d.exec("create table extra(x)") }), "atlas.db is not usable"],
  "something that runs": [(w) => atlas(w.dir, { edit: (d) => d.exec("create view v as select 1") }), "atlas.db is not usable"],
  "no meta.arm": [(w) => atlas(w.dir, { edit: (d) => d.exec("delete from meta where k = 'arm'") }), "atlas.db is not usable"],
  "no albums": [(w) => atlas(w.dir, { albums: 0 }), "atlas.db is not usable"],
};
for (const [name, [make, why]] of Object.entries(atlasRefusals)) {
  test(`the scenes atlas is refused whole, with the reason: ${name}`, async (t) => {
    const w = world(t); w.run(); w.publish(R1, "atlas", { "atlas.db": make(w) }); await w.take.tick();
    assert.equal(w.why("atlas"), why); assert.deepEqual(w.kept("atlas"), []); assert.equal(w.links.current("atlas"), "own");
  });
}

test("an atlas a tenth under the one in service is refused", async (t) => {
  const w = world(t); w.run(); w.publish(R1, "atlas", { "atlas.db": atlas(w.dir, { albums: 20 }) }); await w.take.tick();
  w.clock.now += HOUR; w.run(R2); w.publish(R2, "atlas", { "atlas.db": atlas(w.dir, { albums: 17 }) }); await w.take.tick();
  assert.equal(w.why("atlas"), "17 albums, 20 in service"); assert.equal(w.links.current("atlas"), R1);
});

// Spec 036 slice A: the week's picks, one SQLite file, not fan-keyed. Its records are read as data: lengths, and the floor of two buyers (BP-3).
function picks(dir, { albums = 20, n = 3, meta = {}, edit = null, name = "picks.db" } = {}) {
  const f = path.join(dir, name); fs.rmSync(f, { force: true });
  const D = 0.2 / 127; const ids = Array.from({ length: albums }, (_, i) => i + 1);
  picksDb(f, { vecs: ids.map((i) => [i, q8(i % 64)]), picks: ids.map((i) => [i, [[i * 10 + 1, n, D, q8(i % 64)], [i * 10 + 2, 2, D, q8(1)]]]), second: [[7, [[1, 12]]]], meta });
  if (edit) { const d = new DatabaseSync(f); edit(d); d.close(); }
  return fs.readFileSync(f);
}

test("the week's picks are taken as one file, checked as data, and go into service", async (t) => {
  const w = world(t); w.run(); w.publish(R1, "picks", { "picks.db": picks(w.dir) }); await w.take.tick();
  assert.deepEqual(w.kept("picks"), [R1], w.said.join()); assert.equal(w.why("picks"), null); assert.equal(w.links.current("picks"), R1);
  assert.equal(rows(path.join(w.data, "picks/picks.db"), "vec").length, 20);
});

const BAD = { sql: (x) => (w) => picks(w.dir, { edit: (d) => d.exec(x) }) };
const picksRefusals = {
  "not a database": [() => "not a database"],
  "a fifth table": [BAD.sql("create table extra(x)")],
  "something that runs": [BAD.sql("create view v as select 1")],
  "a trigger": [BAD.sql("create trigger tr after insert on vec begin delete from pick; end")],
  "no fan_sd": [BAD.sql("delete from meta where k = 'fan_sd'")],
  "a sd of 0": [BAD.sql("update meta set v = 0 where k = 'seed_sd'")],
  "a floor of 3": [(w) => picks(w.dir, { meta: { floor: 3 } })],
  "a floor of 1": [(w) => picks(w.dir, { meta: { floor: 1 } })],
  "another width": [(w) => picks(w.dir, { meta: { dim: 32 } })],
  "a run that is not one": [(w) => picks(w.dir, { meta: { cg_run: "../../etc" } })],
  "a track with one buyer": [(w) => picks(w.dir, { n: 1 })],
  "a track with no buyers": [(w) => picks(w.dir, { n: 0 })],
  "a pick of 79 bytes": [BAD.sql("update pick set v = substr(v, 1, 79) where album = 3")],
  "a pick of 81 bytes": [BAD.sql("update pick set v = v || x'00' where album = 3")],
  "a pick with no bytes": [BAD.sql("update pick set v = zeroblob(0) where album = 3")],
  "a pick of 1,001 records": [(w) => picks(w.dir, { edit: (d) => { const one = d.prepare("select v from pick where album = 3").get().v; d.prepare("update pick set v = ? where album = 3").run(Buffer.concat(Array(1001).fill(one.subarray(0, 80)))); } })],
  "a pick that is text": [BAD.sql("update pick set v = 'picks' where album = 3")],
  "a vec of 63 bytes": [BAD.sql("update vec set v = zeroblob(63) where id = 3")],
  "a second of 15 bytes": [BAD.sql("update second set v = zeroblob(15) where node = 7")],
  "no albums": [(w) => picks(w.dir, { albums: 0 })],
};
for (const [name, [make]] of Object.entries(picksRefusals)) {
  test(`the picks are refused whole, and the one in service stays: ${name}`, async (t) => {
    const w = world(t); w.run(); w.publish(R1, "picks", { "picks.db": picks(w.dir) }); await w.take.tick();
    w.clock.now += HOUR; w.run(R2); w.publish(R2, "picks", { "picks.db": make(w) }); await w.take.tick();
    assert.equal(w.why("picks"), "picks.db is not usable"); assert.deepEqual(w.kept("picks"), [R1]); assert.equal(w.links.current("picks"), R1);
  });
}

test("a picks file a tenth under the one in service is refused; a file over 2 GB is not read", async (t) => {
  const w = world(t); w.run(); w.publish(R1, "picks", { "picks.db": picks(w.dir, { albums: 20 }) }); await w.take.tick();
  w.clock.now += HOUR; w.run(R2); w.publish(R2, "picks", { "picks.db": picks(w.dir, { albums: 17 }) }); await w.take.tick();
  assert.equal(w.why("picks"), "17 albums, 20 in service"); assert.equal(w.links.current("picks"), R1);
  w.clock.now += HOUR; w.run(R3); w.publish(R3, "picks", { "picks.db": picks(w.dir, { albums: 19 }) }, { files: [{ name: "picks.db", size: 2 * 1024 ** 3 + 1, sha256: "0".repeat(64) }] }); await w.take.tick();
  assert.equal(w.why("picks"), "a size");
});

test("the day's sweep keeps the run models/picks.json names, however old", async (t) => {
  const w = world(t); const old = "t-20260101-000000b1", other = "t-20260101-000000b2";
  for (const r of [old, other, "t-20261120-000000b3", "t-20261121-000000b4"]) w.work.put(`models/${r}/cg.db`, "x");   // the newest two of a kind stay on their own
  w.work.put("models/picks.json", { run: old, trained_at: 1, files: [] });
  await w.take.sweep(); assert.ok(w.work.o.has(`models/${old}/cg.db`)); assert.ok(!w.work.o.has(`models/${other}/cg.db`));
});

test("a file of a fan no longer listed is dropped, at the take and after it", async (t) => {
  const w = world(t); w.run(); w.state.db.prepare("delete from fan where fan_id = 900").run(); w.publish(R1, "lists", LISTS); await w.take.tick();
  assert.deepEqual(fs.readdirSync(path.join(w.data, "taken/lists", R1)), ["5.json"]);
  w.state.db.prepare("delete from fan where fan_id = 5").run(); await w.take.tick(); assert.deepEqual(fs.readdirSync(path.join(w.data, "taken/lists", R1)), []);
});

test("the newest two are kept", async (t) => {
  const w = world(t);
  for (const id of [R1, R2, R3]) { w.clock.now += HOUR; w.run(id); w.publish(id, "lists", LISTS); await w.take.tick(); }
  assert.deepEqual(w.kept("lists"), [R2, R3]);
});

test("a restart in the middle of a take leaves nothing half, and takes it again", async (t) => {
  const w = world(t); w.run(); w.publish(R1, "lists", LISTS); w.work.fails = (k) => (k.endsWith("900.json") ? new Error(`bucket: GET ${k}: 503`) : null);
  await w.take.tick(); assert.deepEqual(w.kept("lists"), []); assert.match(w.said.join("\n"), /take failed bucket: GET runs\/.*: 503/); assert.equal(w.why("lists"), null, "a bucket that did not answer is no refusal");
  fs.mkdirSync(path.join(w.data, "taken/lists", `.${R1}`), { recursive: true }); fs.writeFileSync(path.join(w.data, "taken/lists", `.${R1}`, "old"), "x");
  w.take = w.make(); assert.deepEqual(w.kept("lists"), []); w.work.fails = () => null; await w.take.tick(); assert.deepEqual(fs.readdirSync(path.join(w.data, "taken/lists", R1)).sort(), ["5.json", "900.json"]);
});

test("a link where its folder goes is removed, not followed", async (t) => {
  const w = world(t); w.run(); w.publish(R1, "lists", LISTS); const out = path.join(w.dir, "outside"); fs.mkdirSync(out); fs.mkdirSync(path.join(w.data, "taken/lists"), { recursive: true }); fs.symlinkSync(out, path.join(w.data, "taken/lists", `.${R1}`));
  await w.take.tick(); assert.deepEqual(fs.readdirSync(out), []); assert.deepEqual(w.kept("lists"), [R1]); assert.ok(fs.lstatSync(path.join(w.data, "taken/lists", R1)).isDirectory());
});

test("looked at each minute for eight hours, then each hour for a day, then not; off never", async (t) => {
  const w = world(t); w.run(); const n = () => { const c = w.work.gets.filter((k) => !k.startsWith("models/") || !k.endsWith(".json")).length; w.work.gets.length = 0; return c; };   // the day's sweep reads that one pointer (025)
  await w.take.tick(); assert.ok(n()); w.clock.now += 60_000; await w.take.tick(); assert.ok(n());
  w.clock.now = T0 + 9 * HOUR; await w.take.tick(); n(); w.clock.now += 60_000; await w.take.tick(); assert.equal(n(), 0); w.clock.now += HOUR; await w.take.tick(); assert.ok(n());
  w.clock.now = T0 + 25 * HOUR; await w.take.tick(); assert.equal(n(), 0);
  const off = world(t, { mode: "off" }); off.run(); await off.take.tick(); assert.equal(off.work.gets.length, 0);
});

test("a night without its report eight hours on is recorded as crashed; one with it as it says", async (t) => {
  const w = world(t); w.run(); await w.take.tick(); w.clock.now += 8 * HOUR + 1; await w.take.tick(); assert.equal(w.state.runs()[0].outcome, "crashed");
  const x = world(t); x.run(); x.work.put(`runs/${R1}/report.json`, { run: R2, outcome: "ok" }); await x.take.tick(); assert.equal(x.state.runs()[0].outcome, null, "another run's report is not this one's");
  x.work.put(`runs/${R1}/report.json`, { run: R1, kind: "night", outcome: "failed", failed_step: "like" }); await x.take.tick(); assert.equal(x.state.runs()[0].outcome, "failed");
  x.publish(R1, "lists", LISTS); await x.take.tick(); assert.deepEqual(x.kept("lists"), [R1], "what a failed run published stands");
});

test("once a day the bucket lets go of what is old and of what is an unlisted fan's", async (t) => {
  const w = world(t); const old = "n-20260901-0000000a", mid = "n-20261010-0000000b", older = "t-20260801-0000000c", oldest = "t-20260701-0000000d";
  for (const r of [old, mid, R1, R3]) for (const k of ["log.txt", "report.json", "lists/5.json", "lists/77.json", "scenes/77.json", "like/index.db"]) w.work.put(`runs/${r}/${k}`, "x");
  for (const r of [oldest, older, TR]) w.work.put(`models/${r}/ranker.txt`, "x");
  w.work.put(`asks/${old}/state/ranker.txt`, "x"); w.work.put(`asks/${mid}/state/ranker.txt`, "x"); for (const k of ["asks/night.json", "models/current.json", "state/gammas.json", "notes.txt"]) w.work.put(k, "x");
  w.work.put(`models/${oldest}x`, "x"); await w.take.sweep();
  const left = [...w.work.o.keys()].sort();
  assert.deepEqual(left, [`asks/${mid}/state/ranker.txt`, "asks/night.json", "models/current.json", `models/${older}/ranker.txt`, `models/${TR}/ranker.txt`, `models/${oldest}x`,
    ...[mid].flatMap((r) => ["like/index.db", "lists/5.json", "report.json"].map((k) => `runs/${r}/${k}`)), ...[R1, R3].flatMap((r) => ["like/index.db", "lists/5.json", "log.txt", "report.json"].map((k) => `runs/${r}/${k}`)), "notes.txt", "state/gammas.json"].sort());
  w.work.put(`runs/${old}/report.json`, "x"); w.work.fails = () => null; w.run(); w.clock.now += 60_000; await w.take.tick(); assert.ok(w.work.o.has(`runs/${old}/report.json`), "once a day"); w.clock.now += DAY; await w.take.tick(); assert.ok(!w.work.o.has(`runs/${old}/report.json`));
});

test("a candidate model a pointer names is never swept; a day's pointer goes once its table is made and it is old; a table goes when it is past every week that could use it (025)", async (t) => {
  const w = world(t);   // the clock stands at 2026-11-25
  const asof = "t-20260517-000000a1", gate = "t-20261025-000000a2", inUse = "t-20260815-000000a3", loose = "t-20260601-000000a4", done = "t-20260614-000000a5", newer = "t-20261122-000000a6", newest = "t-20261123-000000a7";
  for (const r of [asof, gate, inUse, loose, done, newer, newest]) for (const f of ["weights.safetensors", "catalog.npz"]) w.work.put(`models/${r}/${f}`, "x");
  const point = (day, run) => w.work.put(`models/dated/${day}.json`, { run, T: 1, files: [] });
  point("2026-05-17", asof); point("2026-10-25", gate); point("2026-06-14", done); w.work.put("models/dated/notes.txt", "x"); w.work.put("models/dated/2026-06-01.json", "{not json");
  w.work.put("models/cg.json", { run: inUse, files: [] }); w.work.put("models/current.json", "x");
  for (const d of ["2026-06-14", "2026-10-25", "2026-03-01"]) for (const x of ["parquet", "fans.json", "json"]) w.work.put(`tables/${d}.${x}`, "x");
  await w.take.sweep(); const left = new Set(w.work.o.keys());
  for (const r of [asof, gate, inUse, newer, newest]) assert.ok(left.has(`models/${r}/weights.safetensors`), `${r}: a pointer names it, or it is one of the newest two`);
  assert.ok(!left.has(`models/${loose}/weights.safetensors`), "old, and nothing names it"); assert.ok(!left.has(`models/${done}/catalog.npz`) && !left.has("models/dated/2026-06-14.json"), "its day's table is made and the day is long past: the pointer goes, and the model with it");
  assert.ok(left.has("models/dated/2026-05-17.json"), "no table yet: the training still needs this model, however old its day"); assert.ok(left.has("models/dated/2026-10-25.json"), "a table, but the day is recent: it will be a cutoff again");
  assert.ok(left.has("models/dated/notes.txt") && left.has("models/dated/2026-06-01.json"), "what is not a pointer is not this rule's");
  // A cutoff's table is used from seven weeks after its day until twenty-three, and the gate runs about six weeks behind the calendar: 230 days covers it.
  assert.ok(!left.has("tables/2026-03-01.parquet") && !left.has("tables/2026-03-01.json") && !left.has("tables/2026-03-01.fans.json"), "past 230 days no week uses it");
  assert.ok(left.has("tables/2026-10-25.parquet") && left.has("tables/2026-06-14.parquet") && left.has("tables/2026-06-14.json")); assert.ok(left.has("models/cg.json") && left.has("models/current.json"));
});

test("the last two runs of a kind are never swept, however old", async (t) => {
  const w = world(t); for (const r of ["n-20250101-00000001", "n-20250102-00000001", "n-20250103-00000001"]) w.work.put(`runs/${r}/report.json`, "x"); await w.take.sweep();
  assert.deepEqual([...w.work.o.keys()], ["runs/n-20250102-00000001/report.json", "runs/n-20250103-00000001/report.json"]);
});

// ---- B9: the report, each field from its owner, and the comparison ----
const REPORT = { v: 1, run: R1, kind: "night", started_at: 5, finished_at: 9, seconds: 4, outcome: "ok", steps: [{ name: "build", seconds: 3, code: 0, peak_mb: 70 }, { name: "like", seconds: 1, code: 0 }], model: "server", upto: 1999, version: 12,
  sizes: { archive_mb: 1, state_mb: 2, logs_mb: 3, free_mb: 4, dataset_mb: 5, recs_mb: 6 }, archive: { answers: 1 }, release: { release: "v12", purchases: 7, fans: 8, albums: 9 }, lists: { fans: 2 }, accuracy: { recall100: { model: 10.9, blend: 4.7 }, trained_at: 77 } };
test("a run under way is the page's, and its report replaces it: the run's fields are the run's, the server's are left to the server", async (t) => {
  const w = world(t); w.run(); w.work.put(`runs/${R1}/progress.json`, { run: R1, kind: "night", steps: [{ name: "build", seconds: 3, code: 0 }], current: { step: "predict", since: 4 } }); await w.take.tick();
  let p = w.take.page(); assert.deepEqual(p.running, { run: R1, kind: "night", started_at: T0, steps: [{ name: "build", seconds: 3, code: 0 }], current: { step: "predict", since: 4 } }); assert.equal(p.latest, null);
  w.work.put(`runs/${R1}/report.json`, REPORT); await w.take.tick(); p = w.take.page();
  assert.equal(p.running, null); assert.deepEqual(p.latest.sizes, { dataset_mb: 5, recs_mb: 6 }); assert.equal("archive" in p.latest, false); assert.deepEqual([p.latest.accuracy.trained_at, p.latest.run, p.latest.steps.length], [77, R1, 2]);
  assert.deepEqual(p.history, [{ where: "modal", run: R1, kind: "night", finished_at: 9, seconds: 4, outcome: "ok", steps: { build: 3, like: 1 }, peak_mb: 70, purchases: 7, fans: 8, albums: 9, recall100: 10.9, blend100: 4.7 }]);
  await w.take.tick(); assert.equal(w.take.page().history.length, 1, "one line a run"); w.take = w.make(); assert.equal(w.take.page().history.length, 1);
});

test("the new ranker's night says which ranker and which model made its lists: words, runs and numbers, nothing else (025 AC-17)", async (t) => {
  const w = world(t), long = "x".repeat(500); w.run();
  w.work.put(`runs/${R1}/report.json`, { ...REPORT, accuracy: { serve: "cg", recall100: { model: 13.1, cg: 13.1, base: 11, blend: 4.7 }, niche300: { cg: 17.2, served: 16.9 }, gate: { replace: false, why: long, served: "cg" } },
    models: { ranker_sha256: "ab".repeat(32), cg_run: "t-20261203-951d3fda", cg_age_days: 3, served: { cg: 5, base: 1, [long]: 9 }, fell_back: 1, title: "a name" } });
  await w.take.tick(); const [h] = w.take.page().history;
  assert.deepEqual([h.serve, h.niche300, h.gate, h.cg_run, h.cg_age_days, h.fell_back], ["cg", 17.2, "kept", "t-20261203-951d3fda", 3, 1]);
  assert.ok(!JSON.stringify(h).includes("xxx") && !JSON.stringify(h).includes("a name"), "a reason's sentence and anything unnamed stay in the report");
  const w2 = world(t); w2.run(); w2.work.put(`runs/${R1}/report.json`, REPORT); await w2.take.tick();
  for (const k of ["serve", "niche300", "gate", "cg_run", "cg_age_days", "fell_back"]) assert.equal(k in w2.take.page().history[0], false, `${k}: a night as before has a line as before`);
});

test("the training is a line of its own, and the night's account stays the night's", async (t) => {
  const w = world(t); w.run(); w.work.put(`runs/${R1}/report.json`, REPORT); await w.take.tick(); w.clock.now += 60_000; w.run(TR, { kind: "train", version: null, fans: [] });
  w.work.put(`runs/${TR}/report.json`, { ...REPORT, run: TR, kind: "train", outcome: "failed", failed_step: "train", steps: [{ name: "train", seconds: 9, code: 1 }], release_read: "v12" }); await w.take.tick();
  const p = w.take.page(); assert.equal(p.latest.run, R1); assert.deepEqual(p.history.map((h) => [h.run, h.kind, h.outcome, h.failed_step]), [[R1, "night", "ok", undefined], [TR, "train", "failed", "train"]]); assert.equal(w.state.run(TR).outcome, "failed");
});

test("what does not say it is this run's is not shown, nor what is not an object, nor more than a report's size", async (t) => {
  for (const [key, v] of [["progress", { run: R2, steps: [] }], ["progress", "[]"], ["progress", "{"], ["report", { ...REPORT, run: R2 }], ["report", { ...REPORT, pad: "x".repeat(300_000) }], ["report", "null"]]) {
    const w = world(t); w.run(); w.work.put(`runs/${R1}/${key}.json`, v); await w.take.tick(); const p = w.take.page(); assert.deepEqual([p.running, p.latest, p.history], [null, null, []], key); assert.equal(w.state.run(R1).outcome, null);
    w.clock.now += 8 * HOUR + 1; await w.take.tick(); assert.equal(w.state.run(R1).outcome, "crashed");
  }
});

test("what a run says of itself is cut to a line's length", async (t) => {
  const w = world(t), long = "x".repeat(20_000); w.run(); w.work.put(`runs/${R1}/report.json`, { ...REPORT, outcome: long, failed_step: long, finished_at: long, steps: Array.from({ length: 900 }, (_, i) => ({ name: `s${i}${long.slice(0, 100)}`, seconds: 1 })) });
  await w.take.tick();
  const p = w.take.page(); assert.equal(p.history.length, 1); assert.ok(JSON.stringify(p.history).length < 5_000, String(JSON.stringify(p.history).length));
  assert.equal("compared" in p, false, "nothing is compared since slice D");
});

// ---- slice C: serving what was taken ----
const served = (w, folder, name) => fs.readFileSync(path.join(w.data, folder, name), "utf8");

test("in serve each kind goes into service as it is taken, by itself; the one in service is never removed", async (t) => {
  const w = world(t, { mode: "serve" }); fs.writeFileSync(path.join(w.data, "recs.own/5.json"), "own");
  w.run(); w.publish(R1, "lists", LISTS); await w.take.tick(); assert.equal(served(w, "recs", "5.json"), list(5)); assert.equal(w.links.current("scenes"), "own", "the scenes wait for theirs");
  w.publish(R1, "scenes", SCENES); await w.take.tick(); assert.equal(w.links.current("scenes"), R1);
  for (const id of [R2, R3]) { w.clock.now += HOUR; w.run(id); w.publish(id, "lists", { "5.json": list(5).replace("1}", "2}"), "900.json": list(900) }); await w.take.tick(); }
  assert.equal(w.links.current("lists"), R3); w.links.swap("lists", R2); w.clock.now += HOUR; const R4 = "n-20261127-00000004"; w.run(R4); w.publish(R4, "lists", LISTS); await w.take.tick();
  assert.deepEqual(w.kept("lists"), [R3, R4].sort(), "the one in service and the one before it"); assert.equal(w.links.current("lists"), R4);
  assert.deepEqual(w.take.order("lists"), [R4, R3]);
});

test("in serve a run's end is a row of the scheduler's record, as the server's own night's were", async (t) => {
  const w = world(t, { mode: "serve" }); w.run(); w.work.put(`runs/${R1}/report.json`, { ...REPORT, seconds: 4100, outcome: "ok" }); await w.take.tick();
  w.clock.now += 60_000; w.run(TR, { kind: "train", version: null, fans: [] }); w.work.put(`runs/${TR}/report.json`, { ...REPORT, run: TR, kind: "train", seconds: 60, outcome: "failed" }); await w.take.tick();
  const x = world(t, { mode: "serve" }); x.run(); x.clock.now += 8 * HOUR + 1; await x.take.tick();
  assert.deepEqual(w.state.jobRuns().map((r) => [r.name, r.ms, r.outcome]), [["train", 60_000, "failed"], ["nightly", 4_100_000, "ok"]]); assert.deepEqual(x.state.jobRuns().map((r) => [r.name, r.outcome]), [["nightly", "crashed"]]);
});

test("the releases' bucket keeps the two newest and every Sunday's, and lets go of half ones only below them", async (t) => {
  const w = world(t); const sun = "2026-11-22T11:00:00+00:00", wed = "2026-11-25T10:00:00+00:00";
  const rel = (v, built) => { w.releases.put(`v${v}/tables/a.parquet`, "x"); if (built) w.releases.put(`v${v}/manifest.json`, { version: `v${v}`, built_at: built }); };
  rel(8, wed); rel(9, sun); rel(10, wed); rel(11, null); rel(12, wed); rel(13, wed); rel(14, null);
  await w.take.sweep(); assert.deepEqual([...new Set([...w.releases.o.keys()].map((k) => k.split("/")[0]))].sort(), ["v12", "v13", "v14", "v9"]);
  for (const whole of [[], [3]]) {      // the first nights: a release being written has no manifest yet, and nothing above it to be below
    const x = world(t); for (const v of whole) { x.releases.put(`v${v}/manifest.json`, { built_at: wed }); } x.releases.put("v4/tables/a.parquet", "x");
    await x.take.sweep(); assert.ok(x.releases.o.has("v4/tables/a.parquet"), JSON.stringify(whole));
  }
});
