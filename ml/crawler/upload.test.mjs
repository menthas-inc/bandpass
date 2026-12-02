// The upload to the server (spec 006 slice A): what leaves the Mac, in what order, and when it counts as there.
// Shapes are cut from stored answers (key names only); every id and string is a placeholder. Run: node --test "ml/**/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { deflateSync, inflateSync } from "node:zlib";
import { DatabaseSync } from "node:sqlite";
import { Queue } from "../../server/queue.mjs";
import { RateController } from "../../server/rate.mjs";
import { Agreement, drain, forUpload, ledgerChunk, prepare, Uploader, openLedger, openReadOnly, readConfig, report } from "./upload.mjs";
import { Archive } from "../../server/archive.mjs";
import { rollups } from "../../server/seal.mjs";
import { sha, batchSha } from "../../server/wire.mjs";

const json = (o) => JSON.stringify(o);
const STREAM = "https://bandcamp.com/stream_redirect?enc=mp3-128&track_id=11&ts=1&t=placeholder";
const details = () => ({ id: 5, type: "a", title: "T", bandcamp_url: "https://x.bandcamp.com/album/t", band: { band_id: 9, name: "B" }, featured_track_id: 11,
  tracks: [{ track_id: 11, title: "one", track_num: 1, streaming_url: { "mp3-128": STREAM }, duration: 61.5, is_streamable: true, price: 1 }, { track_id: 12, title: "two", track_num: 2, streaming_url: null, duration: 30 }],
  tags: [{ name: "x", norm_name: "x" }], streaming_limit: 3 });
const page = () => ({ items: [
  { fan_id: 1, item_type: "album", item_id: 21, tralbum_type: "a", tralbum_id: 21, band_id: 9, purchased: "01 Jan 2026 00:00:00 GMT", token: "1:21:a::", item_title: "A", is_private: false, hidden: null },
  { fan_id: 1, item_type: "album", item_id: 22, tralbum_type: "a", tralbum_id: 22, band_id: 9, token: "1:22:a::", item_title: "B", is_private: true },
  { fan_id: 1, item_type: "track", item_id: 23, tralbum_type: "t", tralbum_id: 23, band_id: 9, token: "1:23:t::", item_title: "C", hidden: 1 },
  { fan_id: 1, item_type: "track", item_id: 24, tralbum_type: "t", tralbum_id: 24, band_id: 9, token: "1:24:t::", item_title: "D" },
], more_available: true, last_token: "1:24:t::", tracklists: { a21: [{ id: 1, track_number: 1, duration: 10 }], a22: [{ id: 2, track_number: 1, duration: 10 }], t23: [{ id: 3 }], t24: [{ id: 4 }] } });
const discover = () => ({ results: [{ item_id: 31, item_type: "a", title: "T", band_id: 9, featured_track: { id: 41, title: "f", stream_url: STREAM, duration: 9 }, is_wishlisted: null, is_owned: false, is_following_band: null, track_count: 4 }],
  result_count: 1, is_following_discover_spec: null, cursor: "c" });

test("a release answer loses every stream address and nothing else", () => {
  const want = details(); for (const t of want.tracks) delete t.streaming_url;
  assert.deepEqual(JSON.parse(forUpload("tralbum_details", "ok", json(details()))), want);
});

test("a fan page loses its private and hidden items and keeps the rest in order", () => {
  const out = JSON.parse(forUpload("collection_items", "ok", json(page())));
  assert.deepEqual(out.items.map((i) => i.item_id), [21, 24]);
  assert.deepEqual(Object.keys(out.tracklists), ["a21", "t24"]);
  assert.equal(out.more_available, true); assert.equal(out.last_token, "1:24:t::");
  assert.deepEqual(JSON.parse(forUpload("wishlist_items", "ok", json(page()))).items.map((i) => i.item_id), [21, 24]);
});

test("a discover answer loses its stream address and what it says about the viewer", () => {
  const out = JSON.parse(forUpload("discover", "ok", json(discover())));
  assert.deepEqual(out.results[0], { item_id: 31, item_type: "a", title: "T", band_id: 9, featured_track: { id: 41, title: "f", duration: 9 }, track_count: 4 });
  assert.deepEqual(Object.keys(out), ["results", "result_count", "cursor"]);
});

test("stripping twice is stripping once", () => {
  for (const [endpoint, body] of [["tralbum_details", details()], ["collection_items", page()], ["discover", discover()], ["band_details", { id: 9, name: "B", discography: [{ item_id: 5 }] }], ["collectors", { thumbs: [{ fan_id: 2, token: "t" }], more_thumbs_available: false }]]) {
    const once = forUpload(endpoint, "ok", json(body));
    assert.equal(forUpload(endpoint, "ok", once), once, endpoint);
  }
});

test("an error answer and an answer that is not JSON are left byte for byte", () => {
  const err = '{"error":true,  "error_message":"no such fan"}';
  assert.equal(forUpload("collection_items", "client", err), err);
  assert.equal(forUpload("band_details", "ok", "<html>not json</html>"), "<html>not json</html>");
});

test("an error answer is stripped like any other, and a follow list loses what it says about the viewer", () => {
  const out = JSON.parse(forUpload("discover", "client", json({ error: true, is_owned: true, results: [{ item_id: 1, streaming_url: { "mp3-128": STREAM }, is_wishlisted: false }] })));
  assert.deepEqual(out, { error: true, results: [{ item_id: 1 }] });
  assert.deepEqual(JSON.parse(forUpload("collection_items", "client", json({ error: true, items: [{ item_id: 1, is_private: true }, { item_id: 2 }] }))).items, [{ item_id: 2 }]);
  assert.deepEqual(JSON.parse(forUpload("following_bands", "ok", json({ followeers: [{ band_id: 9, name: "B", is_following: false, is_subscribed: null }], more_available: false }))), { followeers: [{ band_id: 9, name: "B" }], more_available: false });
});

test("a signed address is refused too", () => {
  assert.throws(() => forUpload("band_details", "ok", json({ id: 1, download: "https://example.test/download/album?id=1&sig=abc" })), /left in the answer/);
});

test("an answer still holding a stream address is refused, named by id and endpoint and never by its body", () => {
  assert.throws(() => forUpload("band_details", "ok", `not json but ${STREAM}`), /stream address/);
  assert.throws(() => forUpload("collection_items", "client", `an error page with ${STREAM}`), /stream address/);
  assert.equal(forUpload("collection_items", "client", json({ error: STREAM })), "{}");   // as a value it is removed, in an error answer too
  const r = { id: 77, endpoint: "band_details", key: "k", params: "{}", fetched_at: 1, status: 200, ms: 1, outcome: "ok", body: deflateSync(`SECRETBODY ${STREAM}`) };
  assert.throws(() => prepare(r), (e) => /response 77/.test(e.message) && /band_details/.test(e.message) && !/SECRETBODY|stream_redirect\?/.test(e.message));
});

test("a prepared row carries the checksum of its stripped text and inflates back to it", () => {
  const r = { id: 3, endpoint: "tralbum_details", key: "k", params: '{"band_id":9}', fetched_at: 5, status: 200, ms: 7, outcome: "ok", body: deflateSync(json(details())) };
  const w = prepare(r, { requesters: ["ring1"], priority: 2 });
  const text = inflateSync(Buffer.from(w.body, "base64")).toString("utf8");
  assert.equal(text, forUpload("tralbum_details", "ok", json(details())));
  assert.equal(w.sha, sha(text));
  assert.deepEqual({ ...w, body: 0, sha: 0 }, { id: 3, endpoint: "tralbum_details", key: "k", params: '{"band_id":9}', fetched_at: 5, status: 200, ms: 7, outcome: "ok", requesters: ["ring1"], priority: 2, body: 0, sha: 0 });
  // A row stored before 2026-10-19 is plain text, not deflated.
  assert.equal(prepare({ ...r, body: "{}" }).sha, sha("{}"));
});

// ---- the uploader ----
/** A crawl database with `n` answers; answer i was fetched by job i (requester "ring1", priority i) and reused by a later job. */
function crawl(n, body = (i) => json({ id: i, name: "B" })) {
  const db = new DatabaseSync(":memory:"); new Queue(db, new RateController());
  for (let i = 1; i <= n; i++) {
    db.prepare("insert into responses(id, endpoint, key, params, fetched_at, status, ms, outcome, body) values (?,?,?,?,?,?,?,?,?)").run(i, "band_details", `k${i}`, json({ band_id: i }), 100 + i, 200, 9, "ok", deflateSync(body(i)));
    db.prepare("insert into jobs(id, endpoint, params, key, priority, requester, max_age_s, created_at, state, response_id) values (?,?,?,?,?,?,?,?,?,?)").run(i, "band_details", "{}", `k${i}`, i, "ring1", 1, 1, "done", i);
  }
  return db;
}
const ledgerOf = () => openLedger(":memory:");
/** A server that stores into a real archive, so the wire is checked end to end. */
function fakeServer() {
  const archive = new Archive(new DatabaseSync(":memory:")); const posts = [];
  return { archive, posts, post: async (rows) => { posts.push(rows.map((r) => r.id)); try { return { status: 200, body: archive.store(rows) }; } catch (e) { return { status: e.status ?? 500, body: { error: e.message } }; } } };
}
const acked = (ledger) => ledger.prepare("select id from uploaded order by id").all().map((r) => r.id);

test("uploads in id order, a batch at a time, and records what the server confirmed", async () => {
  const db = crawl(5); const ledger = ledgerOf(); const s = fakeServer();
  const u = new Uploader({ db, ledger, post: s.post, now: () => 777, batchRows: 2 });
  assert.deepEqual(await u.step(), { sent: 2 }); assert.deepEqual(await u.step(), { sent: 2 }); assert.deepEqual(await u.step(), { sent: 1 }); assert.deepEqual(await u.step(), { idle: true });
  assert.deepEqual(s.posts, [[1, 2], [3, 4], [5]]);
  assert.deepEqual(acked(ledger), [1, 2, 3, 4, 5]);
  assert.deepEqual({ ...ledger.prepare("select sha, acked_at from uploaded where id = 3").get() }, { sha: s.archive.get(3).sha, acked_at: 777 });
  assert.deepEqual(s.archive.status(), { maxId: 5, count: 5 });
  assert.deepEqual(u.state(), { ackedId: 5, waiting: 0, lastAckAt: 777, stopped: null });
});

test("an answer goes up with every requester that asked for it, the fetching job's first, and that job's priority", async () => {
  const db = crawl(2); const s = fakeServer();
  db.prepare("insert into jobs(id, endpoint, params, key, priority, requester, max_age_s, created_at, state, response_id) values (50,'band_details','{}','k1',9,'round0-person',1,1,'done',1)").run();
  db.prepare("insert into jobs(id, endpoint, params, key, priority, requester, max_age_s, created_at, state, response_id) values (51,'band_details','{}','k1',9,'ring1',1,1,'done',1)").run();
  db.prepare("insert into responses(id, endpoint, key, params, fetched_at, status, ms, outcome, body) values (3,'band_details','k3','{}',1,200,1,'ok',?)").run(deflateSync("{}"));   // no job at all
  await new Uploader({ db, ledger: ledgerOf(), post: s.post }).step();
  assert.deepEqual([s.archive.get(1).requesters, s.archive.get(1).priority], [["ring1", "round0-person"], 1]);
  assert.deepEqual([s.archive.get(3).requesters, s.archive.get(3).priority], [[], null]);
});

test("what arrives is stripped", async () => {
  const db = crawl(1, () => json(details())); db.exec("update responses set endpoint = 'tralbum_details'"); const s = fakeServer();
  await new Uploader({ db, ledger: ledgerOf(), post: s.post }).step();
  assert.ok(!/stream_redirect|streaming_url|mp3-128/.test(s.archive.get(1).text));
  assert.equal(JSON.parse(s.archive.get(1).text).streaming_limit, 3);   // the play limit is not a stream address
  assert.equal(JSON.parse(s.archive.get(1).text).tracks.length, 2);
});

test("a batch counts only when the server's checksum is the one computed here", async () => {
  const db = crawl(3); const ledger = ledgerOf(); let posts = 0;
  const lying = async (rows) => { posts++; return { status: 200, body: { stored: rows.length, known: 0, maxId: 3, sha: batchSha(rows.map((r) => ({ ...r, sha: sha("other") }))) } }; };
  const u = new Uploader({ db, ledger, post: lying });
  const r = await u.step();
  assert.match(r.stopped, /checksum/); assert.match(r.stopped, /1 to 3/);
  assert.deepEqual(acked(ledger), []);
  assert.deepEqual(await u.step(), { stopped: r.stopped }); assert.equal(posts, 1);   // stopped stays stopped; nothing more is sent
  assert.equal(u.state().stopped, r.stopped); assert.equal(u.state().waiting, 3);
  const short = async (rows) => ({ status: 200, body: { stored: rows.length - 1, known: 0, maxId: 3, sha: batchSha(rows) } });
  assert.match((await new Uploader({ db, ledger, post: short }).step()).stopped, /checksum|count/);
  assert.deepEqual(acked(ledger), []);
});

test("a conflict, a refused key and a refused batch stop the upload and say why", async () => {
  for (const [status, said] of [[409, /different answer/], [401, /key/], [400, /refused/], [413, /refused/]]) {
    const ledger = ledgerOf(); const u = new Uploader({ db: crawl(2), ledger, post: async () => ({ status, body: { error: "SECRET server words" } }) });
    const r = await u.step();
    assert.match(r.stopped, said); assert.ok(!/SECRET/.test(r.stopped)); assert.deepEqual(acked(ledger), []);
  }
});

test("an answer that fails the stream guard stops the upload before anything is sent", async () => {
  const db = crawl(3, (i) => (i === 2 ? `plain ${STREAM}` : "{}")); const s = fakeServer();
  const r = await new Uploader({ db, ledger: ledgerOf(), post: s.post }).step();
  assert.match(r.stopped, /response 2/); assert.deepEqual(s.posts, []);
});

test("an unreachable server is tried again, from 30 seconds to 15 minutes, and success starts over", async () => {
  const db = crawl(1); const ledger = ledgerOf(); let mode = "throw"; const s = fakeServer();
  const post = async (rows) => { if (mode === "throw") throw new Error("ECONNREFUSED"); if (mode === "503") return { status: 503, body: {} }; if (mode === "507") return { status: 507, body: {} }; return s.post(rows); };
  const u = new Uploader({ db, ledger, post });
  const waits = []; for (let i = 0; i < 7; i++) waits.push((await u.step()).retryMs);
  assert.deepEqual(waits, [30_000, 60_000, 120_000, 240_000, 480_000, 900_000, 900_000]);
  mode = "503"; assert.equal((await u.step()).retryMs, 900_000);
  mode = "507"; assert.equal((await u.step()).retryMs, 900_000);
  assert.equal(u.state().stopped, null); assert.deepEqual(acked(ledger), []);
  mode = "ok"; assert.deepEqual(await u.step(), { sent: 1 });
  db.prepare("insert into responses(id, endpoint, key, params, fetched_at, status, ms, outcome, body) values (2,'band_details','k2','{}',1,200,1,'ok',?)").run(deflateSync("{}"));
  mode = "throw"; assert.equal((await u.step()).retryMs, 30_000);
});

test("a failed read of the crawl database is tried again, not a stop", async () => {
  const db = crawl(1); let broken = true; const s = fakeServer();
  const flaky = { prepare: (sql) => { if (broken) throw Object.assign(new Error("database is locked"), { errcode: 5 }); return db.prepare(sql); } };
  const u = new Uploader({ db: flaky, ledger: ledgerOf(), post: s.post });
  assert.deepEqual(await u.step(), { retryMs: 30_000 });
  assert.equal(u.stopped, null);
  broken = false; assert.deepEqual(await u.step(), { sent: 1 });
});

test("a batch is measured whole, keys and requesters included", async () => {
  const db = crawl(3); db.exec(`update responses set key = '${"k".repeat(3_000)}' || id`); const s = fakeServer();
  const u = new Uploader({ db, ledger: ledgerOf(), post: s.post, batchBytes: 5_000 });
  await u.step(); await u.step(); await u.step();
  assert.deepEqual(s.posts, [[1], [2], [3]]);
});

test("a restart carries on from the ledger", async () => {
  const db = crawl(4); const ledger = ledgerOf(); const s = fakeServer();
  await new Uploader({ db, ledger, post: s.post, batchRows: 2 }).step();
  const again = new Uploader({ db, ledger, post: s.post, batchRows: 2 });
  assert.equal(again.state().ackedId, 2);
  await again.step();
  assert.deepEqual(s.posts, [[1, 2], [3, 4]]);
});

test("a batch stops short of the byte limit but always holds one answer", async () => {
  const db = crawl(3, (i) => json({ id: i, pad: String(i).repeat(50) + Math.random().toString(36).repeat(40) })); const s = fakeServer();
  const u = new Uploader({ db, ledger: ledgerOf(), post: s.post, batchBytes: 10 });
  await u.step(); await u.step(); await u.step();
  assert.deepEqual(s.posts, [[1], [2], [3]]);
});

test("the queue keeps answering while an upload is in flight", async () => {
  const db = new DatabaseSync(":memory:"); const q = new Queue(db, new RateController(), { now: () => 0 });
  q.enqueue({ endpoint: "band_details", params: { band_id: 1 } });
  db.prepare("insert into responses(id, endpoint, key, params, fetched_at, status, ms, outcome, body) values (1,'band_details','k','{}',1,200,1,'ok',?)").run(deflateSync("{}"));
  let release; const hung = new Promise((r) => { release = r; });
  const step = new Uploader({ db, ledger: ledgerOf(), post: () => hung }).step();
  assert.deepEqual(q.next().job.params, { band_id: 1 });
  release({ status: 503, body: {} }); await step;
});

test("the loop sleeps between tries and ends when the upload stops", async () => {
  const db = crawl(1); const sleeps = []; let n = 0;
  const post = async () => (++n < 3 ? { status: 503, body: {} } : { status: 409, body: {} });
  await new Uploader({ db, ledger: ledgerOf(), post }).run({ sleep: async (ms) => { sleeps.push(ms); } });
  assert.deepEqual(sleeps, [30_000, 60_000]);
});

test("the crawl database is opened read-only, and the ledger is a file of its own", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bandpass-upload-")); const file = path.join(dir, "crawl.db");
  try {
    const w = new DatabaseSync(file); new Queue(w, new RateController()); w.close();
    const ro = openReadOnly(file);
    assert.throws(() => ro.exec("create table x(a)"), /readonly/);
    assert.throws(() => ro.prepare("delete from responses").run(), /readonly/);
    ro.close();
    const ledger = openLedger(path.join(dir, "upload.db")); ledger.close();
    assert.deepEqual(fs.readdirSync(dir).filter((f) => f.endsWith(".db")).sort(), ["crawl.db", "upload.db"]);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("the settings come from the environment or the file, and only an https server is taken", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bandpass-upload-")); const file = path.join(dir, "upload.env");
  try {
    assert.equal(readConfig({}, file), null);
    fs.writeFileSync(file, "# the upload\nBANDPASS_SERVER=https://example.test/\nBANDPASS_UPLOAD_KEY = abc123 \n");
    assert.deepEqual(readConfig({}, file), { server: "https://example.test", key: "abc123" });
    fs.writeFileSync(file, "BANDPASS_SERVER='https://example.test'\nBANDPASS_UPLOAD_KEY=\"abc123\"\n");
    assert.deepEqual(readConfig({}, file), { server: "https://example.test", key: "abc123" });
    assert.deepEqual(readConfig({ BANDPASS_SERVER: "https://other.test", BANDPASS_UPLOAD_KEY: "k" }, file), { server: "https://other.test", key: "k" });
    assert.equal(readConfig({ BANDPASS_SERVER: "http://example.test", BANDPASS_UPLOAD_KEY: "k" }, file), null);
    assert.equal(readConfig({ BANDPASS_SERVER: "https://example.test" }, path.join(dir, "missing")), null);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("draining uploads until nothing waits, waits out a server that is away, and ends on a stop", async () => {
  const db = crawl(5); const ledger = ledgerOf(); const s = fakeServer(); let fails = 2; const said = []; const slept = [];
  const post = async (rows) => (fails-- > 0 ? { status: 503, body: {} } : s.post(rows));
  const end = await drain(new Uploader({ db, ledger, post, batchRows: 2 }), { sleep: async (ms) => { slept.push(ms); }, log: (l) => said.push(l), every: 1 });
  assert.equal(end, "done"); assert.deepEqual(acked(ledger), [1, 2, 3, 4, 5]); assert.deepEqual(slept, [30_000, 60_000]);
  assert.ok(said.some((l) => /5 of 5/.test(l)), said.join(" | "));
  const stopped = await drain(new Uploader({ db: crawl(2), ledger: ledgerOf(), post: async () => ({ status: 409, body: {} }) }), { sleep: async () => undefined, log: () => undefined });
  assert.match(stopped, /different answer/);
});

// ---- the report (AC-6) ----
test("the report agrees when the Mac, the ledger and the server hold the same answers", async () => {
  const db = crawl(3); const ledger = ledgerOf(); const s = fakeServer();
  const u = new Uploader({ db, ledger, post: s.post }); await u.step();
  const r = report({ db, ledger, server: s.archive.status() });
  assert.equal(r.ok, true);
  assert.deepEqual(r.lines, ["On the Mac: 3 answers, the last is 3", "Confirmed by checksum: 3 answers, the last is 3", "On the server: 3 answers, the last is 3", "They agree."]);
});

test("the report says what waits, and that it cannot agree without the server", async () => {
  const db = crawl(3); const ledger = ledgerOf(); const s = fakeServer();
  await new Uploader({ db, ledger, post: s.post, batchRows: 2 }).step();
  const r = report({ db, ledger, server: s.archive.status() });
  assert.equal(r.ok, false); assert.equal(r.lines.at(-1), "They do not agree: 1 answer waits to be uploaded.");
  const down = report({ db, ledger, server: null });
  assert.equal(down.ok, false); assert.equal(down.lines[2], "On the server: no answer from the server"); assert.match(down.lines.at(-1), /do not agree/);
  await new Uploader({ db, ledger, post: s.post }).step();
  assert.equal(report({ db, ledger, server: { maxId: 3, count: 2 } }).ok, false);
});

// Spec 024 AC-30: after the handover the server holds more than the Mac ever will; the report stops at the handover id.
test("after the handover the report is frozen at its id: the Mac and the ledger must agree up to it, and the server has gone past", async () => {
  const db = crawl(3); const ledger = ledgerOf(); const s = fakeServer();
  await new Uploader({ db, ledger, post: s.post }).step();
  const r = report({ db, ledger, server: { maxId: 950, count: 950 }, upTo: 3 });
  assert.equal(r.ok, true);
  assert.deepEqual(r.lines, ["On the Mac: 3 answers, the last is 3", "Confirmed by checksum: 3 answers, the last is 3", "On the server: 950 answers, the last is 950", "Frozen at the handover (answer 3): the Mac and the ledger agree, and the server has carried on from there."]);
  assert.equal(report({ db, ledger, server: { maxId: 2, count: 2 }, upTo: 3 }).ok, false);   // a server behind the handover id is not that server
  assert.equal(report({ db, ledger, server: null, upTo: 3 }).ok, false);
});

test("while the crawl adds answers the uploader sends them in batches: a rest after a part batch, none while a full one waits", async () => {
  const db = crawl(5); const s = fakeServer(); const sleeps = []; let last = 5;
  const add = (n) => { for (let k = 0; k < n; k++) { last++; db.prepare("insert into responses(id, endpoint, key, params, fetched_at, status, ms, outcome, body) values (?,?,?,?,?,?,?,?,?)").run(last, "band_details", `k${last}`, "{}", 1, 200, 9, "ok", deflateSync("{}")); } };
  const u = new Uploader({ db, ledger: ledgerOf(), post: s.post, batchRows: 4 });
  // The crawl lands one answer during the first rest and nine during the second; the third rest ends the test.
  await u.run({ sleep: async (ms) => { sleeps.push(ms); if (sleeps.length === 1) add(1); else if (sleeps.length === 2) add(9); else u.stop("the test is over"); } });
  assert.deepEqual(s.posts, [[1, 2, 3, 4], [5, 6], [7, 8, 9, 10], [11, 12, 13, 14]]);   // never one request an answer
  assert.deepEqual(sleeps, [300_000, 300_000, 300_000]);
});

// ---- 022 AC-33: the ledger beside what the server has read of its own ----
const agreeing = (o = {}) => {
  const ledger = openLedger(":memory:"); const put = ledger.prepare("insert into uploaded(id, sha, acked_at) values (?,?,1)"); for (let i = 1; i < 3_000; i++) put.run(i, String(i).padStart(64, "0"));
  const server = { check: { through: 1, rollups: rollups([0, 1].map((c) => ledgerChunk(ledger, c).rollup)) } }; const clock = { now: 5 * 86_400_000 }; let asked = 0;
  const a = new Agreement({ ledger, status: async () => { asked++; if (o.fails?.()) throw new Error("no"); return server; }, now: () => clock.now });
  return { a, ledger, server, clock, asked: () => asked };
};

test("the Mac's ledger and the server's own answers agree, looked at once a day", async () => {
  const w = agreeing(); assert.equal(w.a.state(), null); await w.a.tick(); assert.deepEqual(w.a.state(), { at: w.clock.now, ok: true, lastId: 1_999 });
  w.clock.now += 3_600_000; await w.a.tick(); assert.equal(w.asked(), 1); w.clock.now += 86_400_000; await w.a.tick(); assert.equal(w.asked(), 2); assert.equal(w.a.state().at, w.clock.now);
});

test("a ledger that holds something else is said, and goes on being said until it agrees", async () => {
  const w = agreeing(); w.ledger.exec("update uploaded set sha = 'x' where id = 1500"); await w.a.tick(); assert.deepEqual(w.a.state(), { at: w.clock.now, ok: false, lastId: 1_999 });
  w.ledger.prepare("update uploaded set sha = ? where id = 1500").run("1500".padStart(64, "0")); w.clock.now += 3_600_000; await w.a.tick(); assert.equal(w.a.state().ok, true, "not left for a day");
});

test("a server that does not answer, or has read nothing yet, changes nothing and is asked again in an hour", async () => {
  let down = true; const w = agreeing({ fails: () => down }); await w.a.tick(); assert.equal(w.a.state(), null); await w.a.tick(); assert.equal(w.asked(), 1); down = false; w.clock.now += 3_600_000; await w.a.tick(); assert.equal(w.a.state().ok, true);
  const x = agreeing(); x.server.check = null; await x.a.tick(); assert.equal(x.a.state(), null); x.server.check = { through: 1e9, rollups: "z" }; x.clock.now += 3_600_000; await x.a.tick(); assert.equal(x.a.state(), null, "past what the ledger holds");
});
