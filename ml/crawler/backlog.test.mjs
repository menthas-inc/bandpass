// The archive's copy from the Mac (spec 022 AC-4): every answer in the form it was uploaded in, checked against the ledger's
// checksum before it is written, resumable, marked done only when the bucket holds what the ledger records.
// Run: node --test "ml/**/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { deflateSync } from "node:zlib";
import { DatabaseSync } from "node:sqlite";
import { ledgerChunk, openLedger, prepare } from "./upload.mjs";
import { Backlog, markFile } from "./backlog.mjs";
import { Archive } from "../../server/archive.mjs";
import { PROBE, restore, rollups } from "../../server/seal.mjs";

const hex = (b) => createHash("sha256").update(b).digest("hex");
class Fake {
  constructor() { this.o = new Map(); this.puts = []; this.fails = () => null; }
  async get(key, { to = null } = {}) { const b = this.o.get(key); if (!b) return null; if (!to) return b; fs.writeFileSync(to, b); return { size: b.length, sha256: hex(b) }; }
  locked = true;
  async put(key, from, { once = false } = {}) {
    const e = this.fails(key); if (e) throw e; const b = Buffer.isBuffer(from) ? from : fs.readFileSync(from.file);
    if (this.o.has(key)) { if (once) return { created: false }; assert.equal(key, PROBE, "only the probe is ever written over or deleted"); if (this.locked) throw new Error(`bucket: PUT ${key}: 409`); }
    if (key !== PROBE) this.puts.push(key);
    this.o.set(key, b); return { created: true };
  }
  async del(key) { assert.equal(key, PROBE, "only the probe is ever written over or deleted"); if (this.locked) throw new Error(`bucket: DELETE ${key}: 409`); this.o.delete(key); }
  async list(prefix) { return [...this.o].filter(([k]) => k.startsWith(prefix)).sort().map(([key, b]) => ({ key, size: b.length })); }
}
/** A crawl database of `n` answers (a fan page with a private item each tenth), every one uploaded and in the ledger up to `acked`. */
function world(t, { n = 2_300, acked = n } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "backlog-")); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const db = new DatabaseSync(path.join(dir, "crawl.db"));
  db.exec(`create table responses(id integer primary key, endpoint text, key text, params text, fetched_at integer, status integer, ms integer, outcome text, body blob, next text);
    create table jobs(id integer primary key, requester text, priority integer, response_id integer)`);
  const put = db.prepare("insert into responses values (?,?,?,?,?,?,?,?,?,'')"); const job = db.prepare("insert into jobs(requester, priority, response_id) values (?,?,?)");
  const body = (id) => JSON.stringify({ items: [{ tralbum_type: "a", tralbum_id: id }, ...(id % 10 ? [] : [{ tralbum_type: "a", tralbum_id: id + 1, is_private: true }])], more_available: false });
  db.exec("begin"); for (let id = 1; id <= n; id++) { put.run(id, "collection_items", `k${id}`, `{"fan_id":${id}}`, 1_000 + id, 200, 5, "ok", deflateSync(body(id))); job.run("ring1", 3, id); } db.exec("commit");
  const ledger = openLedger(path.join(dir, "upload.db")); const led = ledger.prepare("insert into uploaded values (?,?,?)");
  for (const r of db.prepare("select * from responses where id <= ?").all(acked)) led.run(r.id, prepare(r).sha, 5);
  const bucket = new Fake(); const said = []; const mark = markFile(dir);
  const make = (o = {}) => new Backlog({ db, ledger, bucket, dir: path.join(dir, "tmp"), mark, now: () => 7_000, log: (l) => said.push(l), ...o });
  return { dir, db, ledger, bucket, said, mark, make };
}

test("every whole chunk of the ledger goes up, in order, and the mark says so here and in the bucket", async (t) => {
  const w = world(t); const r = await w.make().run();
  assert.deepEqual(r, { done: true, through: 1, sealed: 2, passed: 0 });
  assert.deepEqual(w.bucket.puts, ["v1/c000000.db", "v1/c000000.json", "v1/c000001.db", "v1/c000001.json", "v1/backlog.json"]);
  const hash = rollups([0, 1].map((c) => ledgerChunk(w.ledger, c).rollup));
  assert.deepEqual(JSON.parse(w.bucket.o.get("v1/backlog.json").toString()), { through: 1, chunks: 2, rollups: hash, at: 7_000 });
  assert.deepEqual(JSON.parse(fs.readFileSync(w.mark, "utf8")), { through: 1, chunks: 2, rollups: hash, at: 7_000 });
});

test("what goes up is what the server would have sealed: the uploaded text, its checksum, the requesters and the priority", async (t) => {
  const w = world(t); await w.make().run();
  const copy = path.join(w.dir, "copy"); fs.mkdirSync(copy); for (const [k, b] of w.bucket.o) if (/c\d{6}/.test(k)) fs.writeFileSync(path.join(copy, path.basename(k)), b);
  const out = path.join(w.dir, "out.db"); restore(copy, out); const a = new Archive(new DatabaseSync(out));
  const led = new Map(w.ledger.prepare("select id, sha from uploaded").all().map((x) => [x.id, x.sha]));
  for (const id of [1, 10, 999, 1_500]) { const g = a.get(id); assert.equal(g.sha, led.get(id)); assert.equal(hex(g.text), led.get(id)); assert.deepEqual(g.requesters, ["ring1"]); assert.equal(g.priority, 3); }
  assert.doesNotMatch(a.get(10).text, /is_private/);
});

test("an answer that is not what the ledger records stops it and is named by id; what was done is kept", async (t) => {
  const w = world(t); w.db.prepare("update responses set body = ? where id = 1200").run(deflateSync('{"items":[]}'));
  await assert.rejects(w.make().run(), /answer 1200 .*not the one the ledger records/);
  assert.deepEqual(w.bucket.puts, ["v1/c000000.db", "v1/c000000.json"]); assert.equal(fs.existsSync(w.mark), false);
});

test("a body the Mac no longer holds, and an answer the ledger has and the crawl has not, are named", async (t) => {
  const gone = world(t); gone.db.exec("update responses set body = '' where id = 7");
  await assert.rejects(gone.make().run(), /answer 7 .*no body here/);
  const lost = world(t); lost.db.exec("delete from responses where id = 7");
  await assert.rejects(lost.make().run(), /chunk 0: the crawl holds 998 of the 999 answers the ledger records/);
  const extra = world(t, { acked: 1_999 }); extra.ledger.exec("delete from uploaded where id = 1500");
  await assert.rejects(extra.make().run(), /chunk 1: the crawl holds 1000 of the 999 answers the ledger records/);
});

test("an answer the guard would stop today is not written", async (t) => {
  const w = world(t); const bad = JSON.stringify({ items: [], note: "x stream_redirect y" });
  w.db.prepare("update responses set body = ?, endpoint = 'band_details' where id = 5").run(deflateSync(bad)); w.ledger.prepare("update uploaded set sha = ? where id = 5").run(hex(bad));
  await assert.rejects(w.make().run(), /answer 5 \(band_details\)/);
  assert.equal(w.bucket.puts.length, 0); assert.doesNotMatch(w.said.join(), /stream_redirect/);
});

test("run again it passes over what is there and goes on; a chunk there with other answers stops it", async (t) => {
  const w = world(t); w.bucket.fails = (k) => (k.startsWith("v1/c000001") ? new Error("bucket: PUT v1/c000001.db: 503") : null);
  await assert.rejects(w.make({ tries: 1, waitMs: 0 }).run(), /503/);
  w.bucket.fails = () => null; assert.deepEqual(await w.make().run(), { done: true, through: 1, sealed: 1, passed: 1 });
  assert.deepEqual(await w.make().run(), { done: true, through: 1, sealed: 0, passed: 2 });
  const o = world(t); await o.make().run(); o.bucket.o.delete("v1/backlog.json"); o.ledger.exec("update uploaded set sha = 'x' where id = 3");
  await assert.rejects(o.make().run(), /chunk 0: the bucket holds other answers under its name/);
});

test("before anything is copied the bucket's lock is proved on a key of its own: written over and deleted must both be refused", async (t) => {
  const w = world(t); w.bucket.locked = false;
  await assert.rejects(w.make().run(), /the bucket's lock is not on/); assert.equal(w.bucket.puts.length, 0); assert.equal(fs.existsSync(w.mark), false);
  const half = world(t); half.bucket.del = async () => {}; await assert.rejects(half.make().run(), /the bucket's lock is not on/);
  const over = world(t); const put = over.bucket.put.bind(over.bucket); over.bucket.put = async (k, b, o) => (k === PROBE ? { created: true } : put(k, b, o));
  await assert.rejects(over.make().run(), /the bucket's lock is not on/);
  // A host that does not answer proves nothing.
  const away = world(t); away.bucket.del = async () => { throw new Error("bucket: DELETE k: ECONNRESET"); }; await assert.rejects(away.make({ tries: 1 }).run(), /ECONNRESET/);
  const fine = world(t); assert.equal((await fine.make().run()).done, true);
});

test("a mark in the bucket that covers more than the ledger records stops it, and is not kept here", async (t) => {
  const w = world(t); w.bucket.o.set("v1/backlog.json", Buffer.from(JSON.stringify({ through: 9 })));
  await assert.rejects(w.make().run(), /marked done through chunk 9, past what the ledger records/); assert.equal(w.bucket.puts.length, 0); assert.equal(fs.existsSync(w.mark), false);
});

test("a bucket that fails is tried again a few times, with a wait, before it is given up", async (t) => {
  const w = world(t); let left = 2; w.bucket.fails = (k) => (k === "v1/c000000.db" && left-- > 0 ? new Error("bucket: PUT v1/c000000.db: 503") : null);
  assert.equal((await w.make({ tries: 3, waitMs: 1 }).run()).done, true);
});

test("an answer not yet uploaded keeps its chunk for later", async (t) => {
  const w = world(t, { n: 2_300, acked: 1_700 });
  assert.deepEqual(await w.make().run(), { done: true, through: 0, sealed: 1, passed: 0 });
});

test("a later run after the mark writes nothing: from there on the server adds", async (t) => {
  const w = world(t, { n: 2_300, acked: 1_700 }); await w.make().run(); const puts = w.bucket.puts.length;
  const led = w.ledger.prepare("insert or ignore into uploaded values (?,?,?)"); for (const r of w.db.prepare("select * from responses").all()) led.run(r.id, prepare(r).sha, 5);
  assert.deepEqual(await w.make().run(), { done: true, through: 0, sealed: 0, passed: 1 }); assert.equal(w.bucket.puts.length, puts);
});

test("the ledger's own roll-up of a chunk is the server's", (t) => {
  const w = world(t); const a = new Archive(new DatabaseSync(":memory:"));
  a.store(w.db.prepare("select * from responses where id <= 400").all().map((r) => prepare(r, { requesters: ["ring1"], priority: 3 })));
  w.ledger.exec("delete from uploaded where id > 400");
  const c = a.check(0, 999); assert.deepEqual(ledgerChunk(w.ledger, 0), { count: c.count, rollup: c.sha });
});
