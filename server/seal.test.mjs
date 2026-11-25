// The archive's copy in the bucket (spec 022 slice A): a chunk of a thousand ids goes up once it is whole, after every earlier
// one, checked; it comes back as the archive it was. Run: node --test "server/**/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { Archive } from "./archive.mjs";
import { chunkName, compareCopy, putChunk, restore, rollups, Seal, writeChunk } from "./seal.mjs";
import { row } from "./fixtures.mjs";

const hex = (b) => createHash("sha256").update(b).digest("hex");
const tmp = (t) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), "seal-")); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };
/** The bucket's client, in memory. `fails` takes over a call; `locked` is R2's lock: nothing under v1/ is written over or deleted. */
class Fake {
  constructor() { this.o = new Map(); this.calls = []; this.fails = () => null; }
  async #do(m, key) { this.calls.push(`${m} ${key}`); const e = this.fails(m, key); if (e) throw e; }
  async get(key, { to = null } = {}) { await this.#do("GET", key); const b = this.o.get(key); if (!b) return null; if (!to) return b; fs.writeFileSync(to, b); return { size: b.length, sha256: hex(b) }; }
  async put(key, from, { once = false } = {}) {
    await this.#do("PUT", key); const b = Buffer.isBuffer(from) ? from : fs.readFileSync(from.file);
    if (this.o.has(key)) { if (once) return { created: false }; if (key.startsWith("v1/")) throw new Error(`bucket: PUT ${key}: 409`); }
    this.o.set(key, b); return { created: true };
  }
  async list(prefix) { await this.#do("LIST", prefix); return [...this.o].filter(([k]) => k.startsWith(prefix)).sort().map(([key, b]) => ({ key, size: b.length })); }
}
const MARK = "v1/backlog.json";
/** An archive with the given ids, a bucket whose backlog is marked done through a chunk (or not at all), and a seal. */
function world(t, { ids, through = -1, text } = {}) {
  const dir = tmp(t); const db = new DatabaseSync(path.join(dir, "archive.db")); const archive = new Archive(db);
  for (let i = 0; i < ids.length; i += 400) archive.store(ids.slice(i, i + 400).map((id) => row(id, text?.(id))));
  const bucket = new Fake(); if (through !== null) bucket.o.set(MARK, Buffer.from(JSON.stringify({ through })));
  let now = 1_000_000; const said = [];
  return { dir, db, archive, bucket, said, pass: (ms) => { now += ms; }, seal: new Seal({ archive, bucket, dir: path.join(dir, "seal"), now: () => now, log: (l) => said.push(l) }) };
}
const span = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const json = (b, k) => JSON.parse(b.o.get(k).toString());

test("a chunk is a thousand ids by the id alone, as the dataset build's is, named in six digits", () => {
  assert.equal(chunkName(0), "v1/c000000"); assert.equal(chunkName(580), "v1/c000580");
});

test("a chunk goes up when the archive holds its last id or one past it, one a tick, the first unsealed first", async (t) => {
  const w = world(t, { ids: span(1, 2_500) });
  assert.deepEqual(await w.seal.tick(), { sealed: 0 }); assert.deepEqual(await w.seal.tick(), { sealed: 1 });
  assert.deepEqual(await w.seal.tick(), { idle: true });
  assert.deepEqual([...w.bucket.o.keys()].sort(), [MARK, "v1/c000000.db", "v1/c000000.json", "v1/c000001.db", "v1/c000001.json"].sort());
  w.archive.store(span(2_501, 2_999).map((id) => row(id)));
  assert.deepEqual(await w.seal.tick(), { sealed: 2 });
});

test("what a chunk's list says is what it holds: ids, count, size, checksum, and the archive's own roll-up", async (t) => {
  const w = world(t, { ids: [...span(1, 700), ...span(702, 1_000)] }); await w.seal.tick();
  const j = json(w.bucket, "v1/c000000.json"), bytes = w.bucket.o.get("v1/c000000.db");
  assert.deepEqual({ from: j.from, to: j.to, count: j.count, size: j.size, sha256: j.sha256, rollup: j.rollup },
    { from: 0, to: 999, count: 998, size: bytes.length, sha256: hex(bytes), rollup: w.archive.check(0, 999).sha });
  const f = path.join(w.dir, "c.db"); fs.writeFileSync(f, bytes); const c = new DatabaseSync(f, { readOnly: true });
  const cols = "id, endpoint, key, params, fetched_at, status, ms, outcome, requesters, priority, body, sha";
  assert.deepEqual(c.prepare(`select ${cols} from responses order by id`).all(), w.db.prepare(`select ${cols} from responses where id < 1000 order by id`).all()); c.close();
});

test("nothing is sealed before the backlog is marked done, and what it covered is not sealed again", async (t) => {
  const none = world(t, { ids: span(1, 1_500), through: null });
  assert.deepEqual(await none.seal.tick(), { waiting: "the backlog" }); assert.equal(none.bucket.calls.some((c) => c.startsWith("PUT")), false);
  const w = world(t, { ids: span(1, 3_200), through: 1 });
  assert.deepEqual(await w.seal.tick(), { sealed: 2 });
  assert.equal(w.bucket.o.has("v1/c000000.db"), false);
});

test("an answer the upload would strip today stops the seal and is named by its id, never by its words", async (t) => {
  const w = world(t, { ids: span(1, 1_000), text: (id) => (id === 417 ? JSON.stringify({ bio: "at https://x.test/stream_redirect?enc=mp3-128" }) : JSON.stringify({ n: id })) });
  const r = await w.seal.tick();
  assert.deepEqual(r, { stopped: "answer 417 (band_details): a stream or signed address" });
  assert.deepEqual(await w.seal.tick(), r); assert.equal([...w.bucket.o.keys()].length, 1);
  assert.doesNotMatch(w.said.join(), /x\.test/); assert.equal(w.seal.state().stopped, r.stopped);
});

test("an answer whose text is not what its checksum says stops the seal", async (t) => {
  const w = world(t, { ids: span(1, 1_000) }); w.db.exec("update responses set body = (select body from responses where id = 9) where id = 8");
  assert.deepEqual(await w.seal.tick(), { stopped: "answer 8 (band_details): the text is not the one its checksum names" });
});

test("a bucket that fails costs a wait, longer each time, and the seal carries on where it stopped", async (t) => {
  const w = world(t, { ids: span(1, 1_000) }); w.bucket.fails = (m) => (m === "PUT" ? new Error("bucket: PUT v1/c000000.db: 503") : null);
  assert.deepEqual(await w.seal.tick(), { failed: 1 });
  const asked = w.bucket.calls.length; w.pass(30_000); assert.deepEqual(await w.seal.tick(), { backoff: true }); assert.equal(w.bucket.calls.length, asked);
  w.pass(31_000); assert.deepEqual(await w.seal.tick(), { failed: 2 });
  w.pass(61_000); assert.deepEqual(await w.seal.tick(), { backoff: true });
  w.pass(60_000); w.bucket.fails = () => null; assert.deepEqual(await w.seal.tick(), { sealed: 0 });
  assert.equal(w.seal.state().failures, 0);
  assert.deepEqual(fs.readdirSync(path.join(w.dir, "seal")), [], "no temporary file is left");
});

test("a restart between a chunk and its list: the chunk that is there is checked and gets its list; one that is another chunk stops", async (t) => {
  const w = world(t, { ids: span(1, 1_000) }); w.bucket.fails = (m, k) => (m === "PUT" && k.endsWith("0.json") ? new Error("bucket: PUT: 503") : null);
  await w.seal.tick(); assert.ok(w.bucket.o.has("v1/c000000.db")); assert.equal(w.bucket.o.has("v1/c000000.json"), false);
  w.bucket.fails = () => null;
  // Written by another hand: not byte for byte the same (the requesters have grown), the same answers.
  const other = world(t, { ids: span(1, 1_000) }); other.db.exec("update responses set requesters = '[\"ring1\",\"later\"]'"); await other.seal.tick();
  const there = other.bucket.o.get("v1/c000000.db"); assert.notEqual(hex(there), hex(w.bucket.o.get("v1/c000000.db"))); w.bucket.o.set("v1/c000000.db", there);
  const again = new Seal({ archive: w.archive, bucket: w.bucket, dir: path.join(w.dir, "seal") });
  assert.deepEqual(await again.tick(), { sealed: 0 });
  assert.equal(json(w.bucket, "v1/c000000.json").sha256, hex(there));
  const bad = world(t, { ids: span(1, 1_000) }); const o = world(t, { ids: span(1, 1_000), text: (id) => JSON.stringify({ other: id }) }); await o.seal.tick();
  bad.bucket.o.set("v1/c000000.db", o.bucket.o.get("v1/c000000.db"));
  assert.deepEqual(await bad.seal.tick(), { stopped: "chunk 0: the bucket holds other answers under its name" });
});

test("a list already there with other answers stops; the same answers are passed over", async (t) => {
  const w = world(t, { ids: span(1, 2_000) }); await w.seal.tick();
  const again = new Seal({ archive: w.archive, bucket: w.bucket, dir: path.join(w.dir, "seal") });
  assert.deepEqual(await again.tick(), { sealed: 1 });
  const file = path.join(w.dir, "x.db"); const meta = await writeChunk(file, 0, w.archive.rows(0, 999)); w.bucket.o.delete("v1/c000000.db");
  w.bucket.o.set("v1/c000000.json", Buffer.from(JSON.stringify({ ...meta, rollup: "another" })));
  await assert.rejects(putChunk(w.bucket, 0, file, meta, w.dir), /chunk 0: the bucket holds other answers under its name/);
});

test("an answer of another chunk is refused", async (t) => {
  const w = world(t, { ids: span(1, 1_001) });
  await assert.rejects(writeChunk(path.join(w.dir, "x.db"), 0, w.archive.rows(990, 1_000)), /answer 1000 .*not of chunk 0/);
});

test("a chunk file holds one table and nothing that runs: a view, a trigger or another shape is refused, coming back and going up", async (t) => {
  for (const sql of ["alter table responses rename to r; create view responses as select * from r", "create trigger x after insert on responses begin select 1; end", "create table more(a)"]) {
    const w = await copied(t, span(1, 1_999)); const f = path.join(w.copy, "c000001.db"); const c = new DatabaseSync(f); c.exec(sql); c.close();
    const j = path.join(w.copy, "c000001.json"); fs.writeFileSync(j, JSON.stringify({ ...JSON.parse(fs.readFileSync(j)), size: fs.statSync(f).size, sha256: hex(fs.readFileSync(f)) }));
    assert.throws(() => restore(w.copy, w.out), /chunk 1: the file is not a chunk/, sql); assert.equal(fs.existsSync(w.out), false);
    // The right answers in a file that holds more than them: the roll-up alone would pass it.
    const f0 = path.join(w.copy, "c000000.db"); const c0 = new DatabaseSync(f0); c0.exec(sql); c0.close();
    w.bucket.o.set("v1/c000000.db", fs.readFileSync(f0)); w.bucket.o.delete("v1/c000000.json");
    assert.match((await new Seal({ archive: w.archive, bucket: w.bucket, dir: path.join(w.dir, "seal2") }).tick()).stopped ?? "", /^chunk 0: the bucket holds other answers/, sql);
  }
});

test("a backlog mark that covers more than the archive holds stops the seal", async (t) => {
  const w = world(t, { ids: span(1, 1_500), through: 7 });
  assert.deepEqual(await w.seal.tick(), { stopped: "the backlog is marked done through chunk 7, past what the archive holds" });
});

test("two ticks at once are one", async (t) => {
  const w = world(t, { ids: span(1, 1_000) });
  const [a, b] = await Promise.all([w.seal.tick(), w.seal.tick()]);
  assert.deepEqual([a, b], [{ sealed: 0 }, { busy: true }]);
});

test("a reader of the archive gets its turn while a chunk is made", async (t) => {
  const w = world(t, { ids: span(1, 1_000) }); let turns = 0; const go = setInterval(() => turns++, 0); await w.seal.tick(); clearInterval(go);
  assert.ok(turns > 5, `${turns} turns`);
});

test("state says the last id copied and when, what is wrong, and never a key or a word", async (t) => {
  const w = world(t, { ids: span(1, 2_500) });
  assert.deepEqual(w.seal.state(), { lastId: null, at: null, behind: 0, old: false, stopped: null, failures: 0, waiting: null });
  await w.seal.tick(); assert.deepEqual(w.seal.state(), { lastId: 999, at: 1_000_000, behind: 1, old: false, stopped: null, failures: 0, waiting: null });
  w.pass(86_400_001); assert.equal(w.seal.state().old, true, "a whole chunk has waited more than a day");
  await w.seal.tick(); w.pass(10 * 86_400_000); assert.deepEqual([w.seal.state().behind, w.seal.state().old], [0, false], "nothing waits: a quiet crawl is not an old copy");
  const again = new Seal({ archive: w.archive, bucket: w.bucket, dir: path.join(w.dir, "seal"), now: () => 5 }); await again.tick(); assert.equal(again.state().at, 1_000_000 + 86_400_001, "a restart reads when the last one was written");
});

test("the copy beside its source: the same figure from both, or which chunk is not the same", async (t) => {
  const w = world(t, { ids: span(1, 2_999) }); while ((await w.seal.tick()).sealed !== undefined);
  const own = (c) => { const r = w.archive.check(c * 1_000, c * 1_000 + 999); return { count: r.count, rollup: r.sha }; };
  const hash = rollups([0, 1, 2].map((c) => own(c).rollup));
  assert.deepEqual(await compareCopy(w.bucket, "The server", own), { ok: true, hash, last: 2, lines: [`The bucket: 3 chunks, 2999 answers, ids up to 2999, roll-ups ${hash}`, `The server: the same chunks, 2999 answers, roll-ups ${hash}`, "They agree."] });
  const r = await compareCopy(w.bucket, "The server", (c) => (c === 1 ? { count: 999, rollup: "x" } : own(c)));
  assert.equal(r.ok, false); assert.match(r.lines.at(-1), /^They do not agree: chunk 1\b/);
});

test("a chunk missing from the middle of the copy, or a chunk file with no list, is said", async (t) => {
  const w = world(t, { ids: span(1, 2_999) }); while ((await w.seal.tick()).sealed !== undefined);
  w.bucket.o.delete("v1/c000001.json");
  const r = await compareCopy(w.bucket, "The server", (c) => ({ count: w.archive.check(c * 1_000, c * 1_000 + 999).count, rollup: w.archive.check(c * 1_000, c * 1_000 + 999).sha }));
  assert.equal(r.ok, false); assert.match(r.lines.at(-1), /chunk 1 is not there/);
});

// ---- the restore ----
async function copied(t, ids) { const w = world(t, { ids }); while ((await w.seal.tick()).sealed !== undefined); const dir = path.join(w.dir, "copy"); fs.mkdirSync(dir); for (const [k, b] of w.bucket.o) if (k !== MARK) fs.writeFileSync(path.join(dir, path.basename(k)), b); return { ...w, copy: dir, out: path.join(w.dir, "restored.db") }; }

test("the chunks make the archive again: every row, its indexes, the same count and checksum", async (t) => {
  const w = await copied(t, span(1, 2_999)); const r = restore(w.copy, w.out);
  const c = w.archive.check(0, 2_999); assert.deepEqual(r, { chunks: 3, count: c.count, upto: 2_999, sha: c.sha, rollups: rollups([0, 1, 2].map((n) => w.archive.check(n * 1_000, n * 1_000 + 999).sha)) });
  const db = new DatabaseSync(w.out); const back = new Archive(db);
  assert.deepEqual(db.prepare("select * from responses order by id").all(), w.db.prepare("select * from responses order by id").all()); assert.deepEqual(back.check(), w.archive.check());
  db.close();
});

test("a restore up to a chunk takes only what is before it", async (t) => {
  const w = await copied(t, span(1, 2_999)); assert.equal(restore(w.copy, w.out, { upto: 1_999 }).count, 1_999);
});

test("a chunk that is missing, short, altered or listed wrong refuses the whole restore and leaves nothing", async (t) => {
  const breaks = { missing: (d) => fs.rmSync(path.join(d, "c000001.db")), unlisted: (d) => fs.rmSync(path.join(d, "c000001.json")), short: (d) => fs.truncateSync(path.join(d, "c000001.db"), 4_096),
    // A byte of one answer's body: the ids and checksums the roll-up reads are untouched, so only the file's own checksum can tell.
    altered: (d) => { const f = path.join(d, "c000001.db"); const b = fs.readFileSync(f); const i = b.indexOf(Buffer.from(row(1_500).body, "base64")); assert.ok(i > 0); b[i + 4] ^= 1; fs.writeFileSync(f, b); },
    listed: (d) => { const f = path.join(d, "c000001.json"); fs.writeFileSync(f, JSON.stringify({ ...JSON.parse(fs.readFileSync(f)), rollup: "0".repeat(64) })); } };
  for (const [name, go] of Object.entries(breaks)) {
    const w = await copied(t, span(1, 2_999)); go(w.copy);
    assert.throws(() => restore(w.copy, w.out), /chunk 1/, name); assert.equal(fs.existsSync(w.out), false, name);
  }
  const w = await copied(t, span(1, 2_999)); fs.writeFileSync(w.out, "here already");
  assert.throws(() => restore(w.copy, w.out), /exists/); assert.equal(fs.readFileSync(w.out, "utf8"), "here already");
});
