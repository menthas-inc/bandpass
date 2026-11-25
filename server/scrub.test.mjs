// The standing check (spec 022 AC-33): every file in the bucket and every answer on the server read again, over and over, and
// anything that is not what it was is said. Run: node --test "server/**/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { deflateSync } from "node:zlib";
import { DatabaseSync } from "node:sqlite";
import { Archive } from "./archive.mjs";
import { rollups, Seal } from "./seal.mjs";
import { Scrub } from "./scrub.mjs";
import { row } from "./fixtures.mjs";

const hex = (b) => createHash("sha256").update(b).digest("hex"); const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
class Fake {
  constructor() { this.o = new Map(); this.gets = []; this.fails = () => null; }
  async get(key, { to = null } = {}) { this.gets.push(key); const e = this.fails(key); if (e) throw e; const b = this.o.get(key); if (!b) return null; if (!to) return b; fs.writeFileSync(to, b); return { size: b.length, sha256: hex(b) }; }
  async put(key, from, { once = false } = {}) { if (once && this.o.has(key)) return { created: false }; this.o.set(key, Buffer.isBuffer(from) ? from : fs.readFileSync(from.file)); return { created: true }; }
  async list(prefix) { return [...this.o].filter(([k]) => k.startsWith(prefix)).sort().map(([key, b]) => ({ key, size: b.length })); }
}
/** An archive of `n` whole chunks, sealed into a bucket, and the check beside them. */
async function world(t, n = 3) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "scrub-")); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const db = new DatabaseSync(":memory:"), archive = new Archive(db), state = new DatabaseSync(":memory:"), bucket = new Fake(), clock = { now: 1_000 * DAY }, said = [];
  for (let i = 1; i < n * 1000; i += 400) archive.store(Array.from({ length: Math.min(400, n * 1000 - i) }, (_, k) => row(i + k)));
  bucket.o.set("v1/backlog.json", Buffer.from(JSON.stringify({ through: -1 })));
  const seal = new Seal({ archive, bucket, dir: path.join(dir, "seal"), now: () => clock.now, log: () => {} }); while ((await seal.tick()).sealed !== undefined);
  const make = () => new Scrub({ archive, bucket, db: state, dir: path.join(dir, "scrub"), sealed: () => seal.state().lastId, now: () => clock.now, log: (l) => said.push(l) });
  const w = { dir, db, archive, state, bucket, clock, said, seal, make, scrub: make(), files: () => bucket.gets.filter((k) => k.endsWith(".db")).map((k) => Number(/c(\d+)/.exec(k)[1])), async run(k) { for (let i = 0; i < k; i++) { await w.scrub.tick(); clock.now += MIN; } } };
  bucket.gets.length = 0; return w;
}
/** A chunk file in the bucket with something done to it; with `told`, its list follows, as it would if the list were the liar. */
function harm(w, c, change, { told = false } = {}) {
  const key = `v1/c00000${c}`; const f = path.join(w.dir, "h.db"); fs.writeFileSync(f, w.bucket.o.get(`${key}.db`)); const d = new DatabaseSync(f); change(d); d.close();
  const b = fs.readFileSync(f); w.bucket.o.set(`${key}.db`, b); if (told) w.bucket.o.set(`${key}.json`, Buffer.from(JSON.stringify({ ...JSON.parse(w.bucket.o.get(`${key}.json`)), size: b.length, sha256: hex(b) })));
}
const bad = (w) => w.scrub.state().bad.map((b) => b.why);

test("what was just written is read back, one file a minute, until every one has been", async (t) => {
  const w = await world(t); assert.deepEqual(w.scrub.state(), { checked: 0, of: 3, oldest: null, bad: [], failures: 0 });
  await w.run(1); assert.deepEqual(w.files(), [0]); await w.run(2); assert.deepEqual(w.files(), [0, 1, 2]); const first = 1_000 * DAY;
  assert.deepEqual(w.scrub.state(), { checked: 3, of: 3, oldest: first, bad: [], failures: 0 }); await w.run(5); assert.deepEqual(w.files(), [0, 1, 2], "then it waits its turn");
  w.archive.store(Array.from({ length: 400 }, (_, i) => row(3000 + i))); w.archive.store(Array.from({ length: 400 }, (_, i) => row(3400 + i))); w.archive.store(Array.from({ length: 200 }, (_, i) => row(3800 + i))); await w.seal.tick(); await w.run(1); assert.deepEqual(w.files(), [0, 1, 2, 3], "a new one at once");
});

test("every one is read again within thirty days, the longest unread first, evenly; a restart goes on where it was", async (t) => {
  const w = await world(t); await w.run(3); w.bucket.gets.length = 0;
  for (let h = 0; h < 31 * 24; h++) { w.clock.now += HOUR; if (h === 300) w.scrub = w.make(); await w.scrub.tick(); }
  assert.deepEqual(w.files(), [0, 1, 2]); assert.ok(w.clock.now - w.scrub.state().oldest <= 31 * DAY);
});

const harms = {
  "a file that is gone": [(w) => w.bucket.o.delete("v1/c000001.db"), "the file is not there"],
  "a list that is gone": [(w) => w.bucket.o.delete("v1/c000001.json"), "its list is not there"],
  "a list that is not one": [(w) => w.bucket.o.set("v1/c000001.json", Buffer.from("{")), "its list is not one"],
  "a byte of the file": [(w) => { const b = Buffer.from(w.bucket.o.get("v1/c000001.db")); b[5000] ^= 1; w.bucket.o.set("v1/c000001.db", b); }, "the file is not the one its list names"],
  "a file that is not a chunk": [(w) => harm(w, 1, (d) => d.exec("create view v as select 1"), { told: true }), "the file is not a chunk"],
  "an answer missing from the file": [(w) => harm(w, 1, (d) => d.exec("delete from responses where id = 1500"), { told: true }), "the file's answers are not the ones its list names"],
  "a text of the file": [(w) => harm(w, 1, (d) => d.prepare("update responses set body = ? where id = 1500").run(deflateSync("other")), { told: true }), "answer 1500 in the file is not the one its checksum names"],
  "a body of the file that does not inflate": [(w) => harm(w, 1, (d) => d.prepare("update responses set body = ? where id = 1500").run(Buffer.from("x")), { told: true }), "answer 1500 in the file is not the one its checksum names"],
  "a text on the server": [(w) => w.db.prepare("update responses set body = ? where id = 1500").run(deflateSync("other")), "answer 1500 on the server is not the one its checksum names"],
  "a checksum on the server": [(w) => w.db.prepare("update responses set body = ?, sha = ? where id = 1500").run(deflateSync("other"), hex("other")), "the server's answers are not the file's"],
  "an answer missing on the server": [(w) => w.db.exec("delete from responses where id = 1500"), "the server's answers are not the file's"],
};
for (const [name, [change, why]] of Object.entries(harms)) {
  test(`said, with the file it is in: ${name}`, async (t) => {
    const w = await world(t); change(w); await w.run(3); assert.deepEqual(w.scrub.state().bad, [{ chunk: 1, why }]); assert.equal(w.scrub.state().checked, 3); assert.ok(w.said.some((l) => l === `scrub chunk=1 ${why}`), w.said.join());
    assert.ok(!/n":1500|other/.test(w.said.join()), "no text in a log");
  });
}

test("what is wrong is looked at again each day, and said until it is right", async (t) => {
  const w = await world(t); const good = w.bucket.o.get("v1/c000001.db"); harms["a byte of the file"][0](w); await w.run(3); w.scrub = w.make(); assert.equal(bad(w).length, 1);
  w.bucket.o.set("v1/c000001.db", good); await w.run(5); assert.equal(bad(w).length, 1); w.clock.now += DAY; await w.run(1); assert.deepEqual(bad(w), []);
});

test("a bucket that does not answer is not a damaged file: nothing is recorded, and it is tried again later", async (t) => {
  const w = await world(t); w.bucket.fails = (k) => new Error(`bucket: GET ${k}: 503`); await w.run(1); assert.deepEqual(w.scrub.state(), { checked: 0, of: 3, oldest: null, bad: [], failures: 1 }); assert.match(w.said.join(), /scrub failed bucket: GET .*: 503/);
  const n = w.bucket.gets.length; await w.run(1); assert.equal(w.bucket.gets.length, n, "not each minute"); w.bucket.fails = () => null; w.clock.now += 30 * MIN; await w.run(1); assert.deepEqual([w.scrub.state().checked, w.scrub.state().failures], [1, 0]);
});

test("never two at once, nothing while nothing is sealed, and nothing left on the disk", async (t) => {
  const w = await world(t); await Promise.all([w.scrub.tick(), w.scrub.tick()]); assert.deepEqual(w.files(), [0]); assert.deepEqual(fs.readdirSync(path.join(w.dir, "scrub")), []);
  const none = new Scrub({ archive: w.archive, bucket: w.bucket, db: new DatabaseSync(":memory:"), dir: path.join(w.dir, "s2"), sealed: () => null, now: () => 1 }); w.bucket.gets.length = 0; await none.tick(); assert.deepEqual(w.bucket.gets, []); assert.deepEqual(none.state(), { checked: 0, of: 0, oldest: null, bad: [], failures: 0 });
});

test("the server says what it holds as one figure over what it has read itself, for the Mac to hold against its ledger", async (t) => {
  const w = await world(t); assert.equal(w.scrub.figure(), null); await w.run(2);
  const own = [0, 1].map((c) => w.archive.check(c * 1000, c * 1000 + 999).sha); assert.deepEqual(w.scrub.figure(), { through: 1, rollups: rollups(own) });
  await w.run(1); assert.equal(w.scrub.figure().through, 2);
  const kept = w.state.prepare("select * from scrub where chunk = 1").get(); w.state.exec("delete from scrub where chunk = 1"); assert.equal(w.scrub.figure().through, 0, "not past one it has not read"); w.state.prepare("insert into scrub values (?,?,?,?)").run(kept.chunk, kept.at, kept.rollup, kept.bad);
  harms["a text on the server"][0](w); w.clock.now += 40 * DAY; await w.run(1); w.clock.now += 40 * DAY; await w.run(1); assert.deepEqual([w.scrub.figure().through, bad(w).length], [0, 1], "what is damaged here is not vouched for");
});
