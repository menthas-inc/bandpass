// Sort by your taste on the server (spec 026): the reader over the night's vectors, then the route, its limits and its no-record rule.
// Run: node --test "server/**/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Archive } from "./archive.mjs";
import { State } from "./state.mjs";
import { createApp } from "./main.mjs";
import { Refused } from "./wire.mjs";
import { Taste, floats, tasteBody } from "./taste.mjs";
import { nearBlob, unit, vectorsDb } from "./fixtures.mjs";

function folder(t) { const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bandpass-taste-")); t.after(() => fs.rmSync(dir, { recursive: true, force: true })); return dir; }
const fileIn = (dir) => path.join(dir, "vectors", "vectors.db");
const B = 1_796_000_000;
/** Fan 42 points along the first axis, fan 43 along the second. Albums 1, 2, 3 sit at cosine 1, 0 and -1 to fan 42; track 4 is sold on its own. */
function small(t, o = {}) {
  const dir = folder(t);
  vectorsDb(fileIn(dir), { fans: [[42, unit(0)], [43, unit(1)]], albums: [[1, unit(0)], [2, unit(1)], [3, unit(0, -1)], [-4, unit(0)], [5, unit(0, 0.6, 1, 0.8)]], builtAt: B, ...o });
  return { dir, taste: new Taste(fileIn(dir)) };
}

test("A1: the fixture is the night's file: the four tables and no other, opened read-only, a fan's row and an album's row 64 floats wide", (t) => {
  const { dir } = small(t);
  const db = new DatabaseSync(fileIn(dir), { readOnly: true });
  t.after(() => db.close());
  assert.deepEqual(db.prepare("select name from sqlite_master where type = 'table' order by name").all().map((r) => r.name), ["album", "fan", "meta", "near"]);
  assert.equal(db.prepare("select v from fan where id = 42").get().v.byteLength, 64 * 4);
  assert.equal(db.prepare("select v from album where id = 1").get().v.byteLength, 64 * 4);
  assert.equal(db.prepare("select v from album where id = -4").get().v.byteLength, 64 * 4);   // a track sold on its own: minus its id
  assert.deepEqual(Object.fromEntries(db.prepare("select k, v from meta").all().map((r) => [r.k, r.v])), { built_at: B, cg_run: "t-20261122-0000000c", dim: 64 });
  assert.throws(() => db.exec("delete from fan"), /readonly/);
});

test("A2: tasteBody takes 1 to 2,000 keys of the one shape, drops repeats, and refuses anything else naming `keys` and no value", () => {
  assert.deepEqual(tasteBody({ keys: ["a123", "t456", "a123"] }), { keys: ["a123", "t456"] });
  assert.equal(tasteBody({ keys: Array.from({ length: 2_000 }, (_, i) => `a${i}`) }).keys.length, 2_000);
  const refused = (body) => assert.throws(() => tasteBody(body), (e) => e instanceof Refused && e.status === 400 && e.message === "keys", JSON.stringify(body)?.slice(0, 60));
  refused({ keys: [] }); refused({}); refused({ keys: "a1" }); refused({ keys: Array.from({ length: 2_001 }, (_, i) => `a${i}`) });
  for (const k of ["b1", "a", "a1x", "A1", " a1", "a-1", `a${"1".repeat(17)}`, 12, null, ["a1"], "https://x.bandcamp.com/album/y"]) refused({ keys: ["a1", k] });
  for (const body of [null, undefined, "a1", 7, ["a1"], [{ keys: ["a1"] }]]) refused(body);
});

test("A3: a fan against albums at cosine 1, 0 and -1 scores 1000, 500 and 0; a track sold on its own by its own key; a key with no row is left out; a fan with no row is null", async (t) => {
  const { taste } = small(t);
  assert.deepEqual(await taste.ask(42, ["a1", "a2", "a3", "t4", "a5", "a999", "t1", "a4"]), { built_at: B, scores: [["a1", 1000], ["a2", 500], ["a3", 0], ["t4", 1000], ["a5", 800]] });
  assert.deepEqual((await taste.ask(43, ["a1", "a2"])).scores, [["a1", 500], ["a2", 1000]]);
  assert.equal(await taste.ask(7, ["a1"]), null);
});

test("A3: a blob of the wrong length is no score, a fan's of the wrong length no fan; a vector at an odd byte offset reads the same numbers", async (t) => {
  const short = Buffer.from(new Float32Array(63).buffer);
  const { taste, dir } = small(t, { albums: [[1, unit(0)], [2, short], [3, "not a blob"]], fans: [[42, unit(0)], [43, short]] });
  assert.deepEqual((await taste.ask(42, ["a1", "a2", "a3"])).scores, [["a1", 1000]]);
  assert.equal(await taste.ask(43, ["a1"]), null);
  const v = unit(3, 0.25, 9, -0.5); const moved = new Uint8Array(v.byteLength + 1); moved.set(v, 1);
  assert.deepEqual([...floats(moved.subarray(1))], [...new Float32Array(v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength))]);
  assert.equal(moved.subarray(1).byteOffset % 4, 1);
  assert.equal(floats(short), null); assert.equal(floats("x"), null); assert.equal(floats(undefined), null);
  assert.ok(fs.existsSync(fileIn(dir)));
});

test("A3: a deadline already past or a caller gone stops the reads; a long ask gives the loop back and is checked again on the way", async (t) => {
  const { taste } = small(t);
  await assert.rejects(taste.ask(42, ["a1"], { deadline: Date.now() - 1 }), (e) => e instanceof Refused && e.status === 503);
  await assert.rejects(taste.ask(42, ["a1"], { closed: () => true }), (e) => e instanceof Refused && e.status === 400);
  const keys = Array.from({ length: 2_000 }, (_, i) => `a${i + 1}`);
  let checks = 0; let turns = 0; const tick = setImmediate(function again() { turns++; if (turns < 1_000) setImmediate(again); });
  const out = await taste.ask(42, keys, { closed: () => { checks++; return false; } });
  clearImmediate(tick);
  assert.equal(out.scores.length, 4);                       // a1, a2, a3, a5 of the 2,000 asked
  assert.equal(checks, 8);                                  // once every 250 keys
  assert.ok(turns >= 7, `${turns} turns of the loop while it read`);
  let n = 0;
  await assert.rejects(taste.ask(42, keys, { closed: () => ++n > 3 }), (e) => e instanceof Refused && e.status === 400);
});

test("A3: no file is 404; a file swapped under an open one is read from the new one on the next ask", async (t) => {
  const dir = folder(t); const taste = new Taste(fileIn(dir));
  await assert.rejects(taste.ask(42, ["a1"]), (e) => e instanceof Refused && e.status === 404 && e.message === "none");
  vectorsDb(fileIn(dir), { fans: [[42, unit(0)]], albums: [[1, unit(0)]], builtAt: B });
  assert.deepEqual(await taste.ask(42, ["a1"]), { built_at: B, scores: [["a1", 1000]] });
  vectorsDb(fileIn(dir), { fans: [[42, unit(0)]], albums: [[1, unit(1)]], builtAt: B + 86_400 });   // the next night: written beside it and renamed over
  assert.deepEqual(await taste.ask(42, ["a1"]), { built_at: B + 86_400, scores: [["a1", 500]] });
});

test("a file that is not the night's is no file: 404, each time, and no handle of it is left open", async (t) => {
  const open = () => fs.readdirSync("/dev/fd").length;
  for (const make of [(f) => fs.writeFileSync(f, "not a database, at some length ".repeat(200)), (f) => { const db = new DatabaseSync(f); db.exec("create table album(id integer primary key, v blob); create table fan(id integer primary key, v blob)"); db.close(); },
    (f) => { vectorsDb(f, { fans: [[42, unit(0)]], albums: [[1, unit(0)]] }); const db = new DatabaseSync(f); db.exec("delete from meta where k = 'built_at'"); db.close(); }]) {
    const dir = folder(t); fs.mkdirSync(path.dirname(fileIn(dir)), { recursive: true }); make(fileIn(dir)); const taste = new Taste(fileIn(dir)); const before = open();
    for (let i = 0; i < 40; i++) await assert.rejects(taste.ask(42, ["a1"]), (e) => e instanceof Refused && e.status === 404 && e.message === "none");
    assert.ok(open() <= before + 1, `${open() - before} handles left open`);
    // The night after puts a good one in its place: read at the next ask.
    vectorsDb(fileIn(dir), { fans: [[42, unit(0)]], albums: [[1, unit(0)]], builtAt: B });
    assert.deepEqual(await taste.ask(42, ["a1"]), { built_at: B, scores: [["a1", 1000]] });
  }
});

// ---- 027 slice C, C1: the neighbours ----
test("027 C1: a row's neighbours in order, stopped at the first zero; a track sold on its own is minus its id, as a row and as a neighbour; a key with no row is []", async (t) => {
  const dir = folder(t);
  vectorsDb(fileIn(dir), { albums: [[1, unit(0)]], near: [[10, [11, -12, 13]], [-20, [10, -21]], [30, []]], builtAt: B });
  const taste = new Taste(fileIn(dir));
  assert.deepEqual(await taste.near([10, -20, 30, 99]), { built_at: B, rows: [[11, -12, 13], [10, -21], [], []] });
  // A full row: the hundred, and nothing past them.
  const full = Array.from({ length: 100 }, (_, i) => 1_000 + i);
  vectorsDb(fileIn(dir), { albums: [[1, unit(0)]], near: [[10, full]], builtAt: B + 1 });
  assert.deepEqual((await taste.near([10])).rows[0], full);
});
test("027 C1: a row of another shape is no row: 7 bytes, 808, not a blob, an id past what JavaScript holds exactly; reading stops there and the rows around it stand", async (t) => {
  const dir = folder(t);
  const big = Buffer.alloc(24); big.writeBigInt64LE(11n, 0); big.writeBigInt64LE(2n ** 60n, 8); big.writeBigInt64LE(13n, 16);
  vectorsDb(fileIn(dir), { albums: [[1, unit(0)]], near: [[1, Buffer.alloc(7)], [2, Buffer.alloc(808)], [3, "a word"], [4, big], [5, [7, 8]]], builtAt: B });
  assert.deepEqual((await new Taste(fileIn(dir)).near([1, 2, 3, 4, 5])).rows, [[], [], [], [11], [7, 8]]);
});
test("027 C1: an empty near table is no index (null), as is no file (404); the file replaced under the reader is read anew", async (t) => {
  const dir = folder(t); const taste = new Taste(fileIn(dir));
  await assert.rejects(taste.near([10]), (e) => e instanceof Refused && e.status === 404 && e.message === "none");
  vectorsDb(fileIn(dir), { albums: [[1, unit(0)]], builtAt: B });
  assert.equal(await taste.near([10]), null);
  vectorsDb(fileIn(dir), { albums: [[1, unit(0)]], near: [[10, [11]]], builtAt: B + 86_400 });
  assert.deepEqual(await taste.near([10]), { built_at: B + 86_400, rows: [[11]] });
  // A file with no near table at all (written by hand, or older than the table): no index, and Your taste still reads it.
  fs.rmSync(fileIn(dir)); { const db = new DatabaseSync(fileIn(dir)); db.exec("create table album(id integer primary key, v blob); create table fan(id integer primary key, v blob); create table meta(k text primary key, v)"); db.prepare("insert into meta values ('built_at', ?)").run(B + 2); db.prepare("insert into fan values (42, ?)").run(unit(0)); db.prepare("insert into album values (1, ?)").run(unit(0)); db.close(); }
  assert.equal(await taste.near([10]), null);
  assert.deepEqual(await taste.ask(42, ["a1"]), { built_at: B + 2, scores: [["a1", 1000]] });
});
test("027 C1: a deadline already past or a caller gone stops the reads", async (t) => {
  const dir = folder(t);
  vectorsDb(fileIn(dir), { albums: [[1, unit(0)]], near: [[10, [11]]], builtAt: B });
  const taste = new Taste(fileIn(dir));
  await assert.rejects(taste.near([10], { deadline: Date.now() - 1 }), (e) => e.status === 503);
  await assert.rejects(taste.near([10], { closed: () => true }), (e) => e.status === 400);
  assert.ok(nearBlob([1]).byteLength === 800);
});

// ---- A4: the route ----
const KEY = "k".repeat(43);
async function serve(t, o = {}) {
  const lines = []; const clock = { now: Date.UTC(2026, 11, 3, 12) };
  const state = new State(new DatabaseSync(":memory:"), { now: () => clock.now });
  const server = http.createServer(createApp({ archive: new Archive(new DatabaseSync(":memory:")), state, uploadKey: KEY, log: (l) => lines.push(l), now: () => clock.now, dataDir: o.dataDir, ...(o.taste ? { taste: o.taste } : {}) }));
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => new Promise((r) => { server.closeAllConnections(); server.close(r); }));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = (method, route, body, key) => fetch(base + route, { method, headers: { ...(key ? { Authorization: `Bearer ${key}` } : {}), ...(body !== undefined ? { "Content-Type": "application/json" } : {}) }, body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body) });
  return { state, clock, lines, call, post: (body, key) => call("POST", "/taste", body, key) };
}

test("POST /taste scores the token's own fan and never one a body names; nobody else is answered; its log line holds counts and no key", async (t) => {
  const { dir } = small(t); const { post, call, state, lines } = await serve(t, { dataDir: dir }); const a = state.addFan("a", 42); const b = state.addFan("b", 43);
  assert.equal((await post({ keys: ["a1"] }, null)).status, 401);
  assert.equal((await post({ keys: ["a1"] }, KEY)).status, 401);
  assert.equal((await call("GET", "/taste", undefined, a)).status, 405);
  const mine = await post({ keys: ["a1", "a2", "t4", "a999"] }, a);
  assert.equal(mine.status, 200);
  assert.deepEqual(await mine.json(), { built_at: B, scores: [["a1", 1000], ["a2", 500], ["t4", 1000]] });
  // SEC-2: the fan is the token's. A body that names another fan, in any spelling, changes nothing.
  const theirs = await post({ keys: ["a1", "a2"], fan: 42, fan_id: 42, fanId: 42 }, b);
  assert.deepEqual((await theirs.json()).scores, [["a1", 500], ["a2", 1000]]);
  const line = lines.find((l) => l.includes("/taste") && l.includes(" 200 "));
  assert.match(line, /asked=4 scored=3/);
  for (const l of lines) assert.doesNotMatch(l, /a999|t4\b|"keys"|\ba1\b/, l);
});

test("a body outside the limits is refused whole, the field named and no value echoed", async (t) => {
  const { dir } = small(t); const { post, state, lines } = await serve(t, { dataDir: dir }); const a = state.addFan("a", 42);
  for (const body of [{ keys: [] }, { keys: ["a1", "https://x.bandcamp.com/album/secret"] }, { keys: Array.from({ length: 2_001 }, (_, i) => `a${i}`) }, ["a1"], {}]) {
    const r = await post(body, a); assert.equal(r.status, 400); assert.deepEqual(await r.json(), { error: "keys" });
  }
  assert.equal((await post(JSON.stringify({ keys: ["a1"], pad: "x".repeat(64 * 1024) }), a)).status, 413);
  for (const l of lines) assert.doesNotMatch(l, /secret|bandcamp/, l);
});

test("no file taken, or no vector for this fan, is 404 none: the night has built nothing to sort by yet", async (t) => {
  const none = await serve(t, { dataDir: folder(t) }); const a = none.state.addFan("a", 42);
  const r = await none.post({ keys: ["a1"] }, a);
  assert.equal(r.status, 404); assert.deepEqual(await r.json(), { error: "none" });
  const { dir } = small(t); const some = await serve(t, { dataDir: dir }); const c = some.state.addFan("c", 77);
  const r2 = await some.post({ keys: ["a1"] }, c);
  assert.equal(r2.status, 404); assert.deepEqual(await r2.json(), { error: "none" });
  const bare = await serve(t); const d = bare.state.addFan("d", 42);                 // a server started with no data folder
  assert.equal((await bare.post({ keys: ["a1"] }, d)).status, 404);
});

test("it counts against the fan's 60 writes a minute with the syncs, and a day's keys are capped at 200,000", async (t) => {
  const { dir } = small(t); const { post, call, state, clock } = await serve(t, { dataDir: dir }); const a = state.addFan("a", 42); const b = state.addFan("b", 43);
  for (let i = 0; i < 59; i++) assert.equal((await post({ keys: ["a1"] }, a)).status, 200);
  assert.equal((await call("POST", "/sync/heard", { since: 0, add: [] }, a)).status, 200);   // the sixtieth write of the minute is a sync's
  assert.equal((await post({ keys: ["a1"] }, a)).status, 429);
  assert.equal((await post({ keys: ["a1"] }, b)).status, 200);                             // another fan's minute is its own
  // The day: a hundred asks of 2,000 keys are the 200,000; the next key is refused until the day turns.
  const full = { keys: Array.from({ length: 2_000 }, (_, i) => `a${i + 1}`) };
  vectorsDb(fileIn(dir), { fans: [[42, unit(0)], [43, unit(1)], [44, unit(0)]], albums: [[1, unit(0)]], builtAt: B });
  const c = state.addFan("c", 44);
  for (let i = 0; i < 100; i++) { if (i % 50 === 0) clock.now += 61_000; assert.equal((await post(full, c)).status, 200, `ask ${i}`); }
  clock.now += 61_000;
  const over = await post({ keys: ["a1"] }, c);
  assert.equal(over.status, 429); assert.deepEqual(await over.json(), { error: "too many keys today" });
  assert.equal((await post({ keys: ["a1"] }, b)).status, 200);                             // the day's count is a fan's own
  // An ask that got no answer (no vector for the fan) spends its keys all the same: the day's cap is on what was sent, whatever came of it.
  const d = state.addFan("d", 77);
  for (let i = 0; i < 100; i++) { if (i % 50 === 0) clock.now += 61_000; assert.equal((await post(full, d)).status, 404, `ask ${i}`); }
  clock.now += 61_000;
  assert.equal((await post({ keys: ["a1"] }, d)).status, 429);
  clock.now += 86_400_000;
  assert.equal((await post({ keys: ["a1"] }, c)).status, 200);
});

test("past the deadline is 503; the route hands the reader a deadline inside the device's five seconds and the socket's own state", async (t) => {
  const seen = [];
  const taste = { ask: async (fanId, keys, o) => { seen.push([fanId, keys, o.deadline - Date.now(), o.closed()]); throw new Refused(503, "deadline"); } };
  const { post, state, lines } = await serve(t, { taste }); const a = state.addFan("a", 42);
  const r = await post({ keys: ["a1", "a1", "t2"] }, a);
  assert.equal(r.status, 503);
  assert.deepEqual(seen[0].slice(0, 2), [42, ["a1", "t2"]]);
  assert.ok(seen[0][2] > 3_000 && seen[0][2] <= 4_000, `${seen[0][2]} ms`); assert.equal(seen[0][3], false);
  assert.ok(lines.some((l) => l.includes("/taste") && l.includes(" 503 ")));
});

test("two asks at once a fan and no third: the reads are the server's one thread's", async (t) => {
  const waiting = []; const taste = { ask: () => new Promise((resolve, reject) => waiting.push({ resolve, reject })) };
  const { post, state } = await serve(t, { taste }); const a = state.addFan("a", 42), b = state.addFan("b", 43);
  const until = async (n) => { for (let i = 0; i < 400 && waiting.length < n; i++) await new Promise((r) => setTimeout(r, 5)); assert.equal(waiting.length, n); };
  const one = post({ keys: ["a1"] }, a), two = post({ keys: ["a2"] }, a); await until(2);
  const third = await Promise.race([post({ keys: ["a3"] }, a), new Promise((r) => setTimeout(() => r({ status: "still waiting after 3 s" }), 3_000))]); assert.equal(third.status, 409); assert.deepEqual(await third.json(), { error: "two requests are already running" });
  const other = post({ keys: ["a1"] }, b); await until(3);                                // another fan's are its own
  waiting[0].reject(new Error("boom")); assert.equal((await one).status, 500);          // an ask that fails gives its place back
  const again = post({ keys: ["a4"] }, a); await until(4);
  for (const w of waiting.slice(1)) w.resolve({ built_at: B, scores: [] });
  for (const r of [two, other, again]) assert.equal((await r).status, 200);
});

test("the server keeps no record of what was asked", async (t) => {
  const { dir } = small(t); const { post, state } = await serve(t, { dataDir: dir }); const a = state.addFan("a", 42);
  const before = fs.readdirSync(dir, { recursive: true }).sort(); const size = fs.statSync(fileIn(dir)).size; const mtime = fs.statSync(fileIn(dir)).mtimeMs;
  assert.equal((await post({ keys: ["a1", "a2", "a31337"] }, a)).status, 200);
  assert.deepEqual(fs.readdirSync(dir, { recursive: true }).sort(), before);
  assert.deepEqual([fs.statSync(fileIn(dir)).size, fs.statSync(fileIn(dir)).mtimeMs], [size, mtime]);
});
