// The track an album plays (spec 036 slice A, A4): the reader over the week's picks file, then the route. Run: node --test "server/*.test.mjs"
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
import { Picks, picksBody } from "./picks.mjs";
import { likeIndex, picksDb, pickRec, q8 } from "./fixtures.mjs";

function folder(t) { const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bandpass-picks-")); t.after(() => fs.rmSync(dir, { recursive: true, force: true })); return dir; }
const fileIn = (dir) => path.join(dir, "picks", "picks.db"), indexIn = (dir) => path.join(dir, "like", "index.db");
const B = 1_796_000_000;
const D = 0.2 / 127;                                   // a track's int8 times this is a vector 0.2 long
const rec = (track, n, axis) => [track, n, D, q8(axis)];
/**
 * Album 100: track 1001 (5 buyers, along axis 0), 1002 (3, axis 1), 1003 (2, axis 2). Album 200: 2001 and 2002, both 4, on axes 0 and 1 (a tie in n).
 * Context vectors: album 10 and track -11 on axis 0, album 20 on axis 1. Scores for a fan (b 2, k 3, sd .1): along axis 1, 1002 wins (3.10 against 1.61);
 * along axis 0, 1001 (4.11 against 1.10). For a seed (b 4, k 10): the same two ways.
 */
const SMALL = { vecs: [[10, q8(0)], [-11, q8(0)], [20, q8(1)]], picks: [[100, [rec(1001, 5, 0), rec(1002, 3, 1), rec(1003, 2, 2)]], [200, [rec(2001, 4, 0), rec(2002, 4, 1)]]] };
function small(t, o = {}) {
  const dir = folder(t); picksDb(fileIn(dir), { ...SMALL, ...o });
  return { dir, picks: new Picks(fileIn(dir), indexIn(dir)) };
}
const ask = (picks, o) => picks.ask({ keys: ["a100", "a200"], by: "popular", ...o }, 42);
const refused = (status, message) => (e) => e instanceof Refused && e.status === status && e.message === message;

test("A1: the fixture is the contract's file: the four tables and no other, records of 80 bytes, pairs of 16, the meta keys", (t) => {
  const { dir } = small(t, { second: [[7, [[100, 1002]]]] });
  const db = new DatabaseSync(fileIn(dir), { readOnly: true }); t.after(() => db.close());
  assert.deepEqual(db.prepare("select name from sqlite_master where type = 'table' order by name").all().map((r) => r.name), ["meta", "pick", "second", "vec"]);
  assert.equal(db.prepare("select length(v) n from pick where album = 100").get().n, 240);
  assert.equal(db.prepare("select length(v) n from vec where id = 10").get().n, 64);
  assert.equal(db.prepare("select length(v) n from second where node = 7").get().n, 16);
  const rec0 = db.prepare("select v from pick where album = 100").get().v; const view = new DataView(rec0.buffer, rec0.byteOffset, 80);
  assert.deepEqual([view.getBigInt64(0, true), view.getInt32(8, true), view.getInt8(16)], [1001n, 5, 127]);
  assert.deepEqual(db.prepare("select k from meta order by k").all().map((r) => r.k), ["built_at", "cg_run", "dim", "fan_b", "fan_k", "fan_sd", "floor", "release", "seed_b", "seed_k", "seed_sd"]);
});

test("A2: picksBody takes keys as /taste does, one of four words, 1 to 10 seeds for like, an integer radio for second; a refusal names the field and no value", () => {
  assert.deepEqual(picksBody({ keys: ["a1", "t2", "a1"], by: "popular" }), { keys: ["a1", "t2"], by: "popular", seeds: undefined, radio: undefined });
  assert.deepEqual(picksBody({ keys: ["a1"], by: "taste", radio: "x", seeds: 7 }), { keys: ["a1"], by: "taste", seeds: undefined, radio: undefined });
  assert.deepEqual(picksBody({ keys: ["a1"], by: "like", seeds: ["a5", "t6"] }).seeds, ["a5", "t6"]);
  assert.equal(picksBody({ keys: ["a1"], by: "second", radio: 12 }).radio, 12);
  assert.deepEqual(picksBody({ keys: ["a1"], by: "like", seeds: ["a5", "a6", "a6", "a5"] }).seeds, ["a5", "a6"], "a repeat is one seed, not a weight");
  assert.equal(picksBody({ keys: ["a1"], by: "like", seeds: Array.from({ length: 10 }, (_, i) => `a${i}`) }).seeds.length, 10);
  const bad = (field, body) => assert.throws(() => picksBody(body), refused(400, field), JSON.stringify(body)?.slice(0, 70));
  for (const by of [undefined, "fit", "Popular", 1, null]) bad("by", { keys: ["a1"], by });
  bad("keys", { by: "popular" }); bad("keys", { keys: [], by: "popular" }); bad("keys", { keys: ["x1"], by: "popular" }); bad("keys", { keys: Array.from({ length: 2_001 }, (_, i) => `a${i}`), by: "popular" });
  for (const seeds of [undefined, [], "a1", Array.from({ length: 11 }, (_, i) => `a${i}`), ["b1"], [1], ["a1", null]]) bad("seeds", { keys: ["a1"], by: "like", seeds });
  for (const radio of [undefined, "12", 1.5, -1, NaN, null, 2 ** 60]) bad("radio", { keys: ["a1"], by: "second", radio });
  assert.equal(picksBody({ keys: ["a1"], by: "second", radio: 0 }).radio, 0);
  for (const body of [null, undefined, "a1", 7, [{ keys: ["a1"], by: "popular" }]]) bad("keys", body);
});

test("A3: a pick row under a track's own key is never answered, whatever is asked", async (t) => {
  const { picks } = small(t, { picks: [...SMALL.picks, [-5, [rec(55, 3, 0)]]] });
  assert.deepEqual((await picks.ask({ keys: ["t5", "a5", "a100"], by: "popular" }, 42)).picks, [["a100", 1001]]);
});

test("A3: popular is the first record; an album with no pick row is left out; a track's key is never answered; the answer is in the order asked", async (t) => {
  const { picks } = small(t);
  assert.deepEqual(await picks.ask({ keys: ["a200", "t5", "a999", "a100"], by: "popular" }, 42), { built_at: B, picks: [["a200", 2001], ["a100", 1001]] });
});

test("A4 (AC-1): two seeds start one album on two tracks; several seeds are one mean", async (t) => {
  const { picks } = small(t);
  assert.deepEqual((await ask(picks, { by: "like", seeds: ["a10"] })).picks, [["a100", 1001], ["a200", 2001]]);
  assert.deepEqual((await ask(picks, { by: "like", seeds: ["a20"] })).picks, [["a100", 1002], ["a200", 2002]]);
  assert.deepEqual((await ask(picks, { by: "like", seeds: ["t11"] })).picks, [["a100", 1001], ["a200", 2001]], "a track sold on its own is minus its id");
  // 10 + 20 on axes 0 and 1 is a context at 45 degrees: both d . c are equal, so n decides, and in 200 the tie in n goes to the first record.
  assert.deepEqual((await ask(picks, { by: "like", seeds: ["a10", "a20"] })).picks, [["a100", 1001], ["a200", 2001]]);
  assert.equal(await ask(picks, { by: "like", seeds: ["a777"] }), null, "seeds with no vector are no context: none");
  assert.deepEqual((await ask(picks, { by: "like", seeds: ["a777", "a20"] })).picks, [["a100", 1002], ["a200", 2002]], "a seed with no vector is left out");
});

test("A4: several seeds are a mean made unit again: two at right angles give a context of length 1, not 1.41", async (t) => {
  // Track 1: 6 buyers, no pull (ln 6 = 1.79). Track 2: 3 buyers, a pull of 0.1 on axis 1: with a unit context at 45 degrees ln 3 + 4 * 3/13 * 0.0707 / .1 = 1.75, with the sum 2.02.
  const { picks } = small(t, { picks: [[100, [[1, 6, D, q8(2)], [2, 3, D / 2, q8(1)]]]] });
  assert.deepEqual((await picks.ask({ keys: ["a100"], by: "like", seeds: ["a10", "a20"] }, 42)).picks, [["a100", 1]]);
});

test("A4: the first highest wins: a tie in score is the first record", async (t) => {
  const { picks } = small(t, { picks: [[100, [rec(1, 3, 0), rec(2, 3, 0)]]] });
  assert.deepEqual((await picks.ask({ keys: ["a100"], by: "like", seeds: ["a10"] }, 42)).picks, [["a100", 1]]);
});

test("A4 (AC-6 of the contract): the score is ln n + b * n/(n+k) * (d . c) / sd, with the file's own b, k and sd", async (t) => {
  // Track 1 has 20 buyers and no pull; track 2 has 3 and a pull of 1 sd on axis 1. ln 20 = 3.00, ln 3 + 4 * 3/13 * 2 = 2.94 (a seed): 1 wins; with seed_b 6, 2 wins.
  const recs = [[1, 20, D, q8(2)], [2, 3, D, q8(1)]];
  const a = small(t, { picks: [[100, recs]] }); assert.deepEqual((await a.picks.ask({ keys: ["a100"], by: "like", seeds: ["a20"] }, 42)).picks, [["a100", 1]]);
  const b = small(t, { picks: [[100, recs]], meta: { seed_b: 6 } }); assert.deepEqual((await b.picks.ask({ keys: ["a100"], by: "like", seeds: ["a20"] }, 42)).picks, [["a100", 2]]);
  const c = small(t, { picks: [[100, recs]], meta: { seed_sd: 0.2 } }); assert.deepEqual((await c.picks.ask({ keys: ["a100"], by: "like", seeds: ["a20"] }, 42)).picks, [["a100", 1]], "a larger sd, a smaller pull");
});

/** Fan 42 owns 52 albums: the 30 oldest on axis 0, the 20 before the newest on axis 1, and the newest two with no vector. */
function owner(t) {
  const dir = folder(t); const ents = [], buys = [], vecs = [];
  for (let i = 1; i <= 52; i++) { ents.push({ id: i, item: 1_000 + i }); buys.push([i, 42, 100 + i]); if (i <= 50) vecs.push([1_000 + i, q8(i <= 30 ? 0 : 1)]); }
  ents.push({ id: 60, item: 2_000 }, { id: 61, type: "t", item: 2_001 }); buys.push([60, 43, 5], [61, 44, 5]); vecs.push([2_000, q8(0)], [-2_001, q8(1)]);
  likeIndex(indexIn(dir), { ents, buys, owned: [[61, 45, 5]] }); picksDb(fileIn(dir), { ...SMALL, vecs: [...SMALL.vecs, ...vecs] });
  return { dir, picks: new Picks(fileIn(dir), indexIn(dir)) };
}
test("A5: taste is the token's fan's 20 newest known albums, averaged: the ones with no vector skipped, the older ones left out", async (t) => {
  const { picks } = owner(t);
  assert.deepEqual((await ask(picks, { by: "taste" }))?.picks, [["a100", 1002], ["a200", 2002]]);   // 30 old albums on axis 0 would have said 1001
  assert.deepEqual((await picks.ask({ keys: ["a100"], by: "taste" }, 43)).picks, [["a100", 1001]], "another fan's own");
  assert.deepEqual((await picks.ask({ keys: ["a100"], by: "taste" }, 44)).picks, [["a100", 1002]], "a track they own, by its minus id");
  assert.deepEqual((await picks.ask({ keys: ["a100"], by: "taste" }, 45)).picks, [["a100", 1002]], "the person, whom no entity counts as a buyer");
  assert.equal(await picks.ask({ keys: ["a100"], by: "taste" }, 77), null, "a fan the index does not know");
});
test("A5: taste with no album known (no index, none with a vector) is null", async (t) => {
  const { picks } = small(t);
  assert.equal(await ask(picks, { by: "taste" }), null);
  const dir = folder(t); likeIndex(indexIn(dir), { ents: [{ id: 1, item: 5 }], buys: [[1, 42, 9]] }); picksDb(fileIn(dir), SMALL);
  assert.equal(await ask(new Picks(fileIn(dir), indexIn(dir)), { by: "taste" }), null);
});

test("A6: second is the radio's pairs where the radio has one and most bought elsewhere; a radio the file has not is most bought; pairs for albums not asked are dropped", async (t) => {
  const { picks } = small(t, { second: [[7, [[100, 1002], [300, 3001], [200, 2001]]], [8, [[100, 0]]]] });
  assert.deepEqual((await ask(picks, { by: "second", radio: 7 })).picks, [["a100", 1002], ["a200", 2001]]);
  assert.deepEqual((await ask(picks, { by: "second", radio: 99 })).picks, [["a100", 1001], ["a200", 2001]]);
  assert.deepEqual((await ask(picks, { by: "second", radio: 8 })).picks, [["a100", 1001], ["a200", 2001]], "a pair with a track that is no id is most bought");
});

test("A7: a blob of another shape is no answer for its album, and the albums around it stand: 79 bytes, 81, none, text; a track that is not a positive safe id anywhere in it; n of 0; a scale that is not a number", async (t) => {
  const pr = (track, n = 2, scale = D) => [track, n, scale, q8(0)];
  const whole1 = pickRec(5, 2, D, q8(0)); const bads = { 300: whole1.subarray(0, 79), 301: Buffer.concat([whole1, Buffer.alloc(1)]), 302: Buffer.alloc(0), 303: "not a blob", 304: [pr(5), pr(0)], 305: [pr(-5)], 306: [pr(2 ** 60)], 307: [pr(5, 0)], 308: [pr(5, 2, NaN)], 309: [pr(5, 2, Infinity)], 310: [pr(5, -1)] };
  const { picks } = small(t, { picks: [...SMALL.picks, ...Object.entries(bads).map(([a, v]) => [Number(a), v]), [399, [pr(5)]]] });
  const keys = ["a100", ...Object.keys(bads).map((a) => `a${a}`), "a399"];
  for (const by of ["popular", "like", "second"]) assert.deepEqual((await picks.ask({ keys, by, seeds: ["a10"], radio: 1 }, 42)).picks, [["a100", 1001], ["a399", 5]], by);
  // A vector that is not 64 bytes is no context; a pair of another shape is no pair.
  const odd = small(t, { vecs: [[10, Buffer.alloc(63)], [20, q8(1)]], second: [[7, Buffer.alloc(15)], [8, [[100, 1002]]]] });
  assert.equal(await odd.picks.ask({ keys: ["a100"], by: "like", seeds: ["a10"] }, 42), null);
  assert.deepEqual((await odd.picks.ask({ keys: ["a100"], by: "like", seeds: ["a10", "a20"] }, 42)).picks, [["a100", 1002]]);
  assert.deepEqual((await odd.picks.ask({ keys: ["a100"], by: "second", radio: 7 }, 42)).picks, [["a100", 1001]]);
});

test("A8: no file is 404 none; a file swapped under an open one is read from the new one at the next ask; a file that is not the week's is no file", async (t) => {
  const dir = folder(t); const picks = new Picks(fileIn(dir), indexIn(dir));
  await assert.rejects(ask(picks, {}), refused(404, "none"));
  picksDb(fileIn(dir), SMALL); assert.equal((await ask(picks, {})).picks.length, 2);
  picksDb(fileIn(dir), { ...SMALL, picks: [[100, [rec(5, 2, 0)]]], meta: { built_at: B + 7 } });
  assert.deepEqual(await ask(picks, {}), { built_at: B + 7, picks: [["a100", 5]] });
  const open = () => fs.readdirSync("/dev/fd").length;
  for (const meta of [{ fan_sd: 0 }, { seed_sd: -1 }, { fan_b: undefined }, { built_at: undefined }, { dim: 32 }, { seed_k: "x" }]) {
    picksDb(fileIn(dir), { ...SMALL, meta }); const before = open();
    for (let i = 0; i < 20; i++) await assert.rejects(ask(picks, {}), refused(404, "none"), JSON.stringify(meta));
    assert.ok(open() <= before + 1, `${open() - before} handles left open`);
  }
  fs.writeFileSync(fileIn(dir), "not a database, at some length ".repeat(200)); await assert.rejects(ask(picks, {}), refused(404, "none"));
  picksDb(fileIn(dir), SMALL); assert.equal((await ask(picks, {})).picks.length, 2);
});

test("A9: a deadline past or a caller gone stops the reads, and a long ask gives the loop back", async (t) => {
  const { picks } = owner(t);
  await assert.rejects(picks.ask({ keys: ["a100"], by: "popular" }, 42, { deadline: Date.now() - 1 }), refused(503, "deadline"));
  await assert.rejects(picks.ask({ keys: ["a100"], by: "popular" }, 42, { closed: () => true }), refused(400, "cut off"));
  const keys = Array.from({ length: 2_000 }, (_, i) => `a${i + 1}`); let checks = 0;
  assert.equal((await picks.ask({ keys, by: "popular" }, 42, { closed: () => { checks++; return false; } })).picks.length, 2);
  assert.equal(checks, 8);
});

// ---- the route ----
const KEY = "k".repeat(43);
async function serve(t, o = {}) {
  const lines = []; const clock = { now: Date.UTC(2026, 11, 3, 12) };
  const state = new State(new DatabaseSync(":memory:"), { now: () => clock.now });
  const server = http.createServer(createApp({ archive: new Archive(new DatabaseSync(":memory:")), state, uploadKey: KEY, log: (l) => lines.push(l), now: () => clock.now, dataDir: o.dataDir, ...(o.taste ? { taste: o.taste } : {}), ...(o.picks ? { picks: o.picks } : {}) }));
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => new Promise((r) => { server.closeAllConnections(); server.close(r); }));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = (method, route, body, key) => fetch(base + route, { method, headers: { ...(key ? { Authorization: `Bearer ${key}` } : {}), ...(body !== undefined ? { "Content-Type": "application/json" } : {}) }, body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body) });
  return { state, clock, lines, call, post: (body, key) => call("POST", "/picks", body, key) };
}

test("A10: POST /picks answers the token's own fan and never one a body names; a body naming a fan is not read; the log holds counts and a word, and no key", async (t) => {
  const { dir } = owner(t); const { post, call, state, lines } = await serve(t, { dataDir: dir }); const a = state.addFan("a", 42); const b = state.addFan("b", 43);
  assert.equal((await post({ keys: ["a100"], by: "popular" }, null)).status, 401);
  assert.equal((await post({ keys: ["a100"], by: "popular" }, KEY)).status, 401);
  assert.equal((await call("GET", "/picks", undefined, a)).status, 405);
  const mine = await post({ keys: ["a100", "a200", "a999", "t5"], by: "taste" }, a);
  assert.equal(mine.status, 200); assert.deepEqual(await mine.json(), { built_at: B, picks: [["a100", 1002], ["a200", 2002]] });
  const theirs = await post({ keys: ["a100"], by: "taste", fan: 42, fan_id: 42, fanId: 42 }, b);
  assert.deepEqual((await theirs.json()).picks, [["a100", 1001]]);
  assert.equal((await (await post({ keys: ["a100"], by: "like", seeds: ["a10"] }, a)).json()).picks[0][1], 1001);
  assert.equal((await (await post({ keys: ["a100"], by: "second", radio: 7 }, a)).json()).picks[0][1], 1001);
  const line = lines.find((l) => l.includes("/picks") && l.includes(" 200 "));
  assert.match(line, /asked=4 answered=2 by=taste/);
  for (const l of lines) assert.doesNotMatch(l, /a999|t5\b|"keys"|\ba100\b|\b1002\b/, l);
});

test("A10: a body outside the limits is refused whole, the field named and no value echoed; no file, or taste with no album known, is 404 none", async (t) => {
  const { dir } = small(t); const { post, state, lines } = await serve(t, { dataDir: dir }); const a = state.addFan("a", 42);
  for (const [body, field] of [[{ keys: [], by: "popular" }, "keys"], [{ keys: ["a1", "https://x.bandcamp.com/album/secret"], by: "popular" }, "keys"], [{ keys: ["a1"], by: "secret" }, "by"], [{ keys: ["a1"], by: "like" }, "seeds"], [{ keys: ["a1"], by: "second", radio: "x" }, "radio"], [{}, "keys"]]) {
    const r = await post(body, a); assert.equal(r.status, 400); assert.deepEqual(await r.json(), { error: field });
  }
  assert.equal((await post(JSON.stringify({ keys: ["a1"], by: "popular", pad: "x".repeat(64 * 1024) }), a)).status, 413);
  for (const l of lines) assert.doesNotMatch(l, /secret|bandcamp/, l);
  assert.deepEqual(await (await post({ keys: ["a1"], by: "taste" }, a)).json(), { error: "none" });
  assert.deepEqual(await (await post({ keys: ["a1"], by: "like", seeds: ["a777"] }, a)).json(), { error: "none" });
  const none = await serve(t, { dataDir: folder(t) }); const b = none.state.addFan("b", 42);
  const r = await none.post({ keys: ["a1"], by: "popular" }, b); assert.equal(r.status, 404); assert.deepEqual(await r.json(), { error: "none" });
  const bare = await serve(t); assert.equal((await bare.post({ keys: ["a1"], by: "popular" }, bare.state.addFan("c", 42))).status, 404);
});

test("A10: /picks counts its own two in flight a fan and its own 200,000 keys a day: a list may ask /taste and /picks for the same keys", async (t) => {
  const waiting = []; const taste = { ask: () => new Promise((resolve, reject) => waiting.push({ resolve, reject })) };
  const picks = { ask: () => new Promise((resolve, reject) => waiting.push({ resolve, reject })) };
  const { post, call, state, clock } = await serve(t, { taste, picks }); const a = state.addFan("a", 42);
  const until = async (n) => { for (let i = 0; i < 400 && waiting.length < n; i++) await new Promise((r) => setTimeout(r, 5)); assert.equal(waiting.length, n); };
  const t1 = call("POST", "/taste", { keys: ["a1"] }, a), t2 = call("POST", "/taste", { keys: ["a2"] }, a); await until(2);
  const p1 = post({ keys: ["a1"], by: "popular" }, a), p2 = post({ keys: ["a2"], by: "popular" }, a); await until(4);     // two taste asks in flight leave /picks its own two
  const third = await post({ keys: ["a3"], by: "popular" }, a); assert.equal(third.status, 409); assert.deepEqual(await third.json(), { error: "two requests are already running" });
  for (const w of waiting) w.resolve({ built_at: B, scores: [], picks: [] }); for (const r of [t1, t2, p1, p2]) assert.equal((await r).status, 200);
  picks.ask = async () => ({ built_at: B, picks: [] }); taste.ask = async () => ({ built_at: B, scores: [] });
  const full = { keys: Array.from({ length: 2_000 }, (_, i) => `a${i + 1}`), by: "popular" };
  for (let i = 0; i < 99; i++) { if (i % 50 === 0) clock.now += 61_000; assert.equal((await post(full, a)).status, 200, `picks ${i}`); }
  clock.now += 61_000; assert.equal((await post({ keys: full.keys.slice(0, 1_998), by: "popular" }, a)).status, 200);   // 2 + 99 x 2,000 + 1,998 = 200,000
  clock.now += 61_000;
  const over = await post({ keys: ["a1"], by: "popular" }, a); assert.equal(over.status, 429); assert.deepEqual(await over.json(), { error: "too many keys today" });
  assert.equal((await call("POST", "/taste", { keys: ["a1"] }, a)).status, 200, "/taste's day is its own");
  clock.now += 86_400_000; assert.equal((await post({ keys: ["a1"], by: "popular" }, a)).status, 200);
});

test("A10: past the deadline is 503; the route hands the reader a deadline inside the device's five seconds and the socket's state, and the token's fan", async (t) => {
  const seen = [];
  const picks = { ask: async (body, fanId, o) => { seen.push([fanId, body.keys, body.by, o.deadline - Date.now(), o.closed()]); throw new Refused(503, "deadline"); } };
  const { post, state, lines } = await serve(t, { picks }); const a = state.addFan("a", 42);
  assert.equal((await post({ keys: ["a1", "a1", "t2"], by: "popular", fan: 7 }, a)).status, 503);
  assert.deepEqual(seen[0].slice(0, 3), [42, ["a1", "t2"], "popular"]);
  assert.ok(seen[0][3] > 3_000 && seen[0][3] <= 4_000, `${seen[0][3]} ms`); assert.equal(seen[0][4], false);
  assert.ok(lines.some((l) => l.includes("/picks") && l.includes(" 503 ")));
});

test("A10: the server keeps no record of what was asked", async (t) => {
  const { dir } = owner(t); const { post, state } = await serve(t, { dataDir: dir }); const a = state.addFan("a", 42);
  const before = fs.readdirSync(dir, { recursive: true }).sort(); const f = fs.statSync(fileIn(dir));
  assert.equal((await post({ keys: ["a100", "a31337"], by: "taste" }, a)).status, 200);
  assert.deepEqual(fs.readdirSync(dir, { recursive: true }).sort(), before);
  assert.deepEqual([fs.statSync(fileIn(dir)).size, fs.statSync(fileIn(dir)).mtimeMs], [f.size, f.mtimeMs]);
});
