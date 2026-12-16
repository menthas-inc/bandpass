// Like this on the server (spec 020): the walk over the night's index, then the route, its limits and its no-record rule.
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
import { BUYERS, Like, likeBody } from "./like.mjs";
import { Taste } from "./taste.mjs";
import { Refused } from "./wire.mjs";
import { likeIndex, unit, vectorsDb } from "./fixtures.mjs";

const B = 20_000;                       // the night's day; a purchase's `at` is a day
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
function folder(t) { const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bandpass-like-")); t.after(() => fs.rmSync(dir, { recursive: true, force: true })); return dir; }
const fileIn = (dir) => path.join(dir, "like", "index.db");
const ids = (answer) => answer.items.map((i) => i.id);

/** The small world: an entity's Bandcamp id is ten times its own. Seed 1 has five buyers, fans 1 to 5. */
function small(t, o) {
  const dir = folder(t);
  likeIndex(fileIn(dir), {
    ents: [{ id: 1, band: 5, label: 3, art: 77, released: 1_790_000_000, artist: "Seed artist", track: 71 }, { id: 2 }, { id: 3 }, { id: 4 }, { id: 5 }, { id: 6, title: null }, { id: 7 }, { id: 8, type: "t", item: 77 }, { id: 9 }, { id: 10 },
      ...range(1000, 2999).map((id) => ({ id }))],
    buys: [
      ...range(1, 5).map((f) => [1, f, B - 9 - f]),
      [2, 1, B - 1], [2, 2, B - 1],                         // R: two of them, yesterday
      [3, 3, B - 1000], [3, 4, B - 1000],                   // O: two of them, years ago
      [4, 1, B - 1], [4, 2, B - 1],                         // N: a niche album
      [5, 1, B - 1], [5, 2, B - 1], ...range(101, 200).map((f) => [5, f, B - 5]),   // P: the same two, and a crowd
      [6, 1, B - 1], [6, 2, B - 1], [6, 3, B - 1],          // no title
      [7, 4, B - 2], [7, 5, B - 2],                         // a second album of the seed's band
      ...range(201, 205).flatMap((f) => [[8, f, B - 3], [2, f, B - 3]]),            // a track standing as itself
      ...range(301, 305).map((f) => [9, f, B]),             // seed 9: fan 301 has 2,000 other purchases, the oldest shared with fan 302
      ...range(1000, 2999).map((e) => [e, 301, B - 1 - (e - 1000)]), [2999, 302, B - 1],
      ...range(401, 404).map((f) => [10, f, B - 1]), ...range(401, 404).map((f) => [2, f, B - 1]),   // seed 10: four buyers
    ],
    tracks: [[7, 1]],
  });
  return { dir, like: new Like(fileIn(dir), o) };
}

test("a known seed returns what its buyers bought: a recent purchase above an old one, a niche album above a crowd's", async (t) => {
  const { like } = small(t, { oneStep: true });   // the walk's own arithmetic, which is engine 2's first step
  const a = await like.ask({ seeds: [["a", 10]] });
  assert.deepEqual({ built_at: a.built_at, version: a.version, known: a.known, looked: a.looked, thin: a.thin }, { built_at: B * 86_400, version: "like@020.1", known: 5, looked: 5, thin: true });
  const at = (id) => ids(a).indexOf(id);
  assert.ok(at(20) >= 0 && at(20) < at(30), `recent ${at(20)} old ${at(30)}`);
  assert.ok(at(40) >= 0 && at(40) < at(50), `niche ${at(40)} crowd ${at(50)}`);
  const r = a.items[at(20)];
  assert.deepEqual({ ...r, score: 0 }, { type: "a", id: 20, title: "T2", fans: 11, score: 0, k: 2 });
  // The arithmetic, pinned on the old album: each purchase weighs exp(-age / 365 days), a fan's weights over the root of their
  // sum, over the root of the fans walked, over the album's buyers to the power 0.2.
  const w = (age) => Math.exp(-age / 365);
  const want = (w(1000) / Math.sqrt(w(12) + w(1000) + w(1)) + w(1000) / Math.sqrt(w(13) + w(1000) + w(2))) / Math.sqrt(5) / 2 ** 0.2;
  assert.ok(Math.abs(a.items[at(30)].score - want) < 1e-12, `${a.items[at(30)].score} against ${want}`);
  assert.deepEqual(a.items.map((i) => i.score), a.items.map((i) => i.score).sort((x, y) => y - x));
});

test("027 A1: the answer names its seed in the index's own words: an album's title and artist, a folded track's album's, none for a set or an untitled seed; a word is 300 characters at most", async (t) => {
  const { like, dir } = small(t);
  assert.deepEqual((await like.ask({ seeds: [["a", 10]] })).seed, { type: "a", title: "T1", artist: "Seed artist" });
  assert.deepEqual((await like.ask({ seeds: [["t", 7]] })).seed, { type: "a", title: "T1", artist: "Seed artist" });       // track 7 is on album 1: the answer is the album's
  assert.deepEqual((await like.ask({ seeds: [["a", 20]] })).seed, { type: "a", title: "T2" });                               // the index has no artist for it
  assert.deepEqual((await like.ask({ seeds: [["t", 77]] })).seed, { type: "t", title: "T8" });                               // a track standing as itself
  assert.equal("seed" in (await like.ask({ seeds: [["a", 10], ["a", 20]] })), false);                            // a set: its name is the device's own lookup's
  assert.equal("seed" in (await like.ask({ seeds: [["a", 60]] })), false);                                       // untitled
  assert.equal("seed" in (await like.ask({ seeds: [["a", 999_999]] })), false);                                  // not in the index
  // Supplied buyers make the walk a set, not the seed: one seed still has its words.
  assert.deepEqual((await like.ask({ seeds: [["a", 100]], buyers: range(1, 5) })).seed, { type: "a", title: "T10" });
  const long = path.join(dir, "long", "index.db");
  likeIndex(long, { ents: [{ id: 1, title: "t".repeat(400), artist: "a".repeat(400) }], buys: range(1, 5).map((f) => [1, f, B - 1]) });
  const seed = (await new Like(long).ask({ seeds: [["a", 10]] })).seed;
  assert.deepEqual([seed.title.length, seed.artist.length], [300, 300]);
});

test("the seed's own entities are never in the list, an untitled one neither, and a card carries what the index has", async (t) => {
  const { like } = small(t);
  const one = await like.ask({ seeds: [["a", 10]] });
  assert.ok(!ids(one).includes(10) && ids(one).includes(70));
  assert.ok(!ids(one).includes(60), "an entity with no title is left out");
  const both = await like.ask({ seeds: [["a", 10], ["a", 70]] });
  assert.ok(!ids(both).includes(10) && !ids(both).includes(70));
  const back = await like.ask({ seeds: [["a", 20]] });      // album 2's buyers lead back to the first seed, with all its fields
  assert.deepEqual({ ...back.items.find((i) => i.id === 10), score: 0, k: 0 }, { type: "a", id: 10, title: "T1", artist: "Seed artist", band: 5, label: 3, art: 77, released: 1_790_000_000, track: 71, fans: 5, score: 0, k: 0 });
});

test("security review: more than one seed answers only as a set, so no fan can be read out by adding a seed: no count, no score, a floor of three", async (t) => {
  const { like } = small(t);
  const one = await like.ask({ seeds: [["a", 10]] });
  const two = await like.ask({ seeds: [["a", 10], ["a", 100]] });      // seed 10's five buyers and seed 100's four
  assert.deepEqual({ known: two.known, looked: two.looked, thin: two.thin }, { known: 9, looked: 0, thin: true });
  for (const i of two.items) { assert.ok(!("k" in i), "a count on a list of several seeds"); assert.ok(!("score" in i), "a score on a list of several seeds"); }
  assert.ok(ids(two).includes(20) && !ids(two).includes(30));         // six of the nine bought album 2; two bought album 3
  assert.ok(ids(one).includes(30) && "k" in one.items[0] && "score" in one.items[0]);
  // An album and its own track are one seed, and answer as one.
  assert.deepEqual(await like.ask({ seeds: [["a", 10], ["t", 7]] }), one);
});

test("a track seed counts as its album, and a track the index knows no album for walks as itself", async (t) => {
  const { like } = small(t);
  assert.deepEqual(await like.ask({ seeds: [["t", 7]] }), await like.ask({ seeds: [["a", 10]] }));
  const own = await like.ask({ seeds: [["t", 77]] });
  assert.equal(own.known, 5); assert.deepEqual(own.items.filter((i) => i.k).map((i) => i.id), [20]);   // what its own buyers bought
  assert.deepEqual(await like.ask({ seeds: [["a", 77]] }), { built_at: B * 86_400, version: "like@020.1", known: 0, thin: true, looked: 0, items: [] });   // no album of that number
});

test("five buyers give a list and four give none; under twenty the answer is flagged either way", async (t) => {
  const { like } = small(t);
  const four = await like.ask({ seeds: [["a", 100]] });
  assert.deepEqual(four, { built_at: B * 86_400, version: "like@020.1", known: 4, thin: true, seed: { type: "a", title: "T10" }, looked: 0, items: [] });
  const five = await like.ask({ seeds: [["a", 10]] });
  assert.ok(five.thin && five.items.length > 0);
});

test("a fan is walked from their newest 2,000 purchases", async (t) => {
  const { like } = small(t);
  const a = await like.ask({ seeds: [["a", 90]] });
  assert.equal(a.items.length, 500);                          // the top 500 of 2,000
  assert.equal(a.items.find((i) => i.id === 29_990).k, 1);    // fan 301's oldest purchase is past the 2,000; fan 302's is counted
});

/** Seed 1 has 2,050 buyers, fan 1 the newest. Album 2 belongs to the fifty oldest, album 3 to the ten newest. */
function big(t) {
  const dir = folder(t);
  likeIndex(fileIn(dir), { ents: [{ id: 1 }, { id: 2 }, { id: 3 }], buys: [...range(1, 2050).map((f) => [1, f, B - f]), ...range(2001, 2050).map((f) => [2, f, B - 1]), ...range(1, 10).map((f) => [3, f, B - 1])] });
  return { dir, like: new Like(fileIn(dir)) };
}

test("a popular seed is walked from its 2,000 newest buyers, the same list twice, and is not flagged", async (t) => {
  const { like } = big(t);
  const a = await like.ask({ seeds: [["a", 10]] });
  assert.deepEqual({ known: a.known, looked: a.looked, thin: a.thin }, { known: 2050, looked: 2000, thin: false });
  assert.deepEqual(ids(a), [30]); assert.equal(a.items[0].k, 10);
  assert.deepEqual(await like.ask({ seeds: [["a", 10]] }), a);
});

test("a walk gives the loop back every fifty fans; a deadline passed or a caller gone ends it with no list", async (t) => {
  const { like } = big(t);
  let turns = 0; let on = true; const spin = () => { if (on) { turns++; setImmediate(spin); } }; setImmediate(spin);
  await like.ask({ seeds: [["a", 10]] }); on = false;
  assert.ok(turns >= 39, `the loop turned ${turns} times during the walk`);
  await assert.rejects(like.ask({ seeds: [["a", 10]] }, { deadline: Date.now() - 1 }), (e) => e.status === 503);
  let asked = 0;   // gone after the walk began: the next slice stops
  await assert.rejects(like.ask({ seeds: [["a", 10]] }, { closed: () => asked++ > 2 }), (e) => e.status === 400);
});

test("a walk its caller's time ran out on goes on for the file's sake: 503 at the deadline, the rest read, its answer kept nowhere, two such at most", async (t) => {
  // Live pass, 2026-12-03: on a cold file a 2,000-buyer seed answered 503 three presses running, each walk dropped at four seconds and the next as cold.
  const { like } = big(t);
  await like.ask({ seeds: [["a", 10]] });
  const q0 = like.night.q, owns0 = q0.owns; let WALK = 0; q0.owns = { all: (...a) => { WALK++; return owns0.all(...a); } };
  await like.ask({ seeds: [["a", 10]] }); q0.owns = owns0;   // a whole walk's fan reads: 2,000, and engine 2's second step's
  // A cold file, in small: each fan's read takes a twentieth of a millisecond, so a walk is a tenth of a second and a deadline falls inside it.
  const q = like.night.q, owns = q.owns; let read = 0;
  q.owns = { all: (...a) => { read++; for (const end = performance.now() + 0.05; performance.now() < end;); return owns.all(...a); } };
  const idle = async () => { for (let i = 0; i < 600 && like.lates; i++) await new Promise((r) => setTimeout(r, 5)); assert.equal(like.lates, 0, "the walks nobody waits for have ended"); };
  let gone = false;
  await assert.rejects(like.ask({ seeds: [["a", 10]] }, { deadline: Date.now() + 40, closed: () => gone }), (e) => e.status === 503 && e.message === "deadline");
  gone = true; assert.ok(read > 0 && read < WALK, `the caller was answered while the walk was under way (${read} fans in)`); assert.equal(like.lates, 1);
  await idle(); assert.equal(read, WALK, "every fan of the walk was read, though nobody waited and the caller had gone");
  read = 0; const again = await like.ask({ seeds: [["a", 10]] }); assert.equal(read, WALK, "nothing of the late walk was kept: the next ask walks"); assert.deepEqual(ids(again), [30]);
  read = 0; const three = await Promise.all([1, 2, 3].map(() => like.ask({ seeds: [["a", 10]] }, { deadline: Date.now() + 40 }).then(() => 200, (e) => e.status)));
  assert.deepEqual(three, [503, 503, 503]); assert.equal(like.lates, 2, "two go on, the third does not");
  await idle(); assert.ok(read >= 2 * WALK && read < 3 * WALK, `two went on to their end and the third stopped where it was (${read} reads)`);
  // An ask with no deadline is as it was: nothing goes on after it.
  await like.ask({ seeds: [["a", 10]] }); assert.equal(like.lates, 0);
});

test("no index is 404; a new night's file is read by the next ask", async (t) => {
  const dir = folder(t); const like = new Like(fileIn(dir));
  await assert.rejects(like.ask({ seeds: [["a", 10]] }), (e) => e.status === 404 && e.message === "none");
  likeIndex(fileIn(dir), { ents: [{ id: 1 }], buys: [[1, 1, B]], builtAt: 111 });
  assert.equal((await like.ask({ seeds: [["a", 10]] })).built_at, 111);
  likeIndex(fileIn(dir), { ents: [{ id: 1 }], buys: [[1, 1, B]], builtAt: 222 });
  assert.equal((await like.ask({ seeds: [["a", 10]] })).built_at, 222);
});

test("warm reads a night's weights before anybody asks, costs nothing with no file, and reads a new night's when it is there", async (t) => {
  // Live pass, 2026-12-03: the first ask after a deploy paid for the weights and took a 503 at 4.4 s.
  const dir = folder(t); const like = new Like(fileIn(dir));
  like.warm(); assert.equal(like.night, null, "no file: nothing opened, nothing thrown");
  likeIndex(fileIn(dir), { ents: [{ id: 1 }], buys: [[1, 1, B]], builtAt: 111 });
  like.warm(); const first = like.night; assert.ok(first.loading, "the read has begun without an ask");
  const w = await first.loading; like.warm(); assert.equal(await like.night.weights(), w, "warm again is the same night and the same read");
  likeIndex(fileIn(dir), { ents: [{ id: 1 }, { id: 2 }], buys: [[1, 1, B]], builtAt: 222 });
  like.warm(); assert.notEqual(like.night, first); assert.ok(like.night.loading, "the next night's file is read when it is found");
  assert.equal((await like.ask({ seeds: [["a", 10]] })).built_at, 222);
});

test("warm reads a night's whole file through once, so the first walk after a deploy or a night finds its pages cached", async (t) => {
  // Live, 2026-12-14: the weights were read, but the first press after a deploy still walked a cold file and took a 503 at 4.0 s.
  const dir = folder(t); const like = new Like(fileIn(dir));
  likeIndex(fileIn(dir), { ents: [{ id: 1 }], buys: [[1, 1, B]], builtAt: 111 });
  like.warm(); const first = like.night;
  assert.equal(await first.paged, fs.statSync(fileIn(dir)).size, "every byte of the file read");
  like.warm(); assert.equal(like.night.paged, first.paged, "once a night");
  likeIndex(fileIn(dir), { ents: [{ id: 1 }, { id: 2 }], buys: [[1, 1, B]], builtAt: 222 });
  like.warm(); assert.notEqual(like.night.paged, first.paged, "the next night's file is read when it is found");
  assert.equal(await like.night.paged, fs.statSync(fileIn(dir)).size);
});

// ---- engine 2 (round 3, a-like): e_rrf = RRF(walk at penalty 0.1, the same cart, RRF(walk, a second step)), k = 60 ----
/** A world of `ents` entities (all titled), the given buys, and a Like over it; `o` goes to the Like. */
function world(t, ents, buys, o) {
  const dir = folder(t);
  likeIndex(fileIn(dir), { ents: range(1, ents).map((id) => ({ id })), buys });
  return new Like(fileIn(dir), o);
}

test("engine 2, the cart: what the seed's buyers bought within 72 hours of it outranks what they bought a month after", async (t) => {
  // Seed 1: fans 1 to 5. Fans 1 and 2 bought X (2) two days after the seed and Y (3) thirty days after: the walk alone puts Y first, being newer.
  const buys = [...range(1, 5).map((f) => [1, f, B - 100]), ...[1, 2].flatMap((f) => [[2, f, B - 98], [3, f, B - 70]])];
  const one = await world(t, 3, buys, { oneStep: true }).ask({ seeds: [["a", 10]] });
  assert.deepEqual(ids(one), [30, 20], "the one-step walk: the newer first");
  const a = await world(t, 3, buys).ask({ seeds: [["a", 10]] });
  assert.deepEqual(ids(a), [20, 30], "the cart lifts X over Y");
  // X: first in the cart, second in the walk and in the two-step list; Y: first in both, unlisted by the cart.
  assert.equal(a.items[0].score, 1 / 62 + 1 / 61 + 1 / 62);
  assert.equal(a.items[1].score, 1 / 61 + 1 / 61);
  assert.deepEqual(a.items.map((i) => i.k), [2, 2]);
});

test("engine 2, the second step: an album no buyer of the seed bought is reached through the walk's best album; a list that does not score it gives it nothing", async (t) => {
  // Seed 1: fans 1 to 5, all of whom bought A (2) long after. Fans 6 and 7 bought A too, and Q (3), which no buyer of the seed holds.
  const buys = [...range(1, 5).flatMap((f) => [[1, f, B - 400], [2, f, B - 10]]), ...[6, 7].flatMap((f) => [[2, f, B - 10], [3, f, B - 10]])];
  assert.deepEqual(ids(await world(t, 3, buys, { oneStep: true }).ask({ seeds: [["a", 10]] })), [20]);
  const a = await world(t, 3, buys).ask({ seeds: [["a", 10]] });
  assert.deepEqual(ids(a), [20, 30]);
  const q = a.items[1];
  // Q is listed by the two-step list alone, second there: its score is that place's share and nothing from the walk or the cart.
  assert.equal(q.score, 1 / 62);
  // No fan who bought the seed bought it: the answer says no count (the web and the phone take a count of one or more, or none).
  assert.equal("k" in q, false);
  assert.equal(a.items[0].k, 5);
});

test("engine 2: the seed, and on a set an album under three of its fans, score nothing in any list", async (t) => {
  // As above, with seed 4 bought by fans 1 to 5 too: two seeds are a set. Q (3) is reached by the second step alone (k 0), A (2) by all ten.
  const buys = [...range(1, 5).flatMap((f) => [[1, f, B - 400], [2, f, B - 10], [4, f, B - 401]]), ...[6, 7].flatMap((f) => [[2, f, B - 10], [3, f, B - 10]])];
  const like = world(t, 4, buys);
  const set = await like.ask({ seeds: [["a", 10], ["a", 40]] });
  assert.deepEqual(ids(set), [20]);
  for (const i of set.items) { assert.ok(!("k" in i)); assert.ok(!("score" in i)); }
  const one = await like.ask({ seeds: [["a", 10]] });
  assert.ok(!ids(one).includes(10) && ids(one).includes(30) && ids(one).includes(40));
});

/** server/like.parity.json: 30 fans, 40 albums, and e_rrf's first ten as likearms.py computes them (server/like.parity.py writes it). */
const PARITY = JSON.parse(fs.readFileSync(new URL("./like.parity.json", import.meta.url), "utf8"));
function parity(t, o) {
  const dir = folder(t);
  likeIndex(fileIn(dir), { ents: range(1, 40).map((id) => ({ id })), buys: PARITY.buys, builtAt: PARITY.built_day * 86_400 });
  return new Like(fileIn(dir), o);
}

test("engine 2 matches the research: e_rrf's first ten on the parity table, in order and in score", async (t) => {
  const a = await parity(t).ask({ seeds: [["a", PARITY.seed * 10]] });
  assert.deepEqual(ids(a).slice(0, 10), PARITY.e_rrf.map(([e]) => e * 10));
  a.items.slice(0, 10).forEach((i, n) => assert.ok(Math.abs(i.score - PARITY.e_rrf[n][1]) < 1e-12, `${i.id}: ${i.score} against ${PARITY.e_rrf[n][1]}`));
  // The client sorts by score: the fused score falls with the order.
  assert.deepEqual(a.items.map((i) => i.score), a.items.map((i) => i.score).sort((x, y) => y - x));
});

test("the way back: oneStep, or BANDPASS_LIKE_ENGINE=1 when the Like is made, answers today's walk exactly", async (t) => {
  const seed = [["a", PARITY.seed * 10]];
  const old = await parity(t, { oneStep: true }).ask({ seeds: seed });
  assert.deepEqual(ids(old).slice(0, 9), PARITY.walk.filter((e) => e !== PARITY.seed).slice(0, 9).map((e) => e * 10), "the one-step walk is the research's server_recent");
  assert.notDeepEqual(ids(await parity(t).ask({ seeds: seed })), ids(old), "the default is the new engine");
  process.env.BANDPASS_LIKE_ENGINE = "1";
  try { assert.deepEqual(await parity(t).ask({ seeds: seed }), old); } finally { delete process.env.BANDPASS_LIKE_ENGINE; }
  // Today's order on the small world, frozen before engine 2 was written.
  const { dir } = small(t); const back = new Like(fileIn(dir), { oneStep: true });
  assert.deepEqual((await back.ask({ seeds: [["a", 10]] })).items.map((i) => `${i.type}${i.id}`), ["a70", "a40", "a20", "a50", "a30"]);
  assert.deepEqual((await back.ask({ seeds: [["a", 20]] })).items.map((i) => `${i.type}${i.id}`), ["t77", "a100", "a40", "a10", "a50"]);
});

// ---- T5: supplied buyers answer only as a set ----
/** Seed 1: three known buyers. Seed 6: six. Seed 7: twenty. Fans 11 to 32 are buyers a device may supply; 900 and up are unknown here. */
function thin(t, owned = []) {
  const dir = folder(t);
  likeIndex(fileIn(dir), {
    ents: range(1, 9).map((id) => ({ id })), owned,
    buys: [
      ...range(1, 3).map((f) => [1, f, B - 1]),
      ...range(11, 13).map((f) => [2, f, B - 1]),             // X: three of the supplied
      ...range(14, 15).map((f) => [3, f, B - 1]),             // Y: two
      ...range(16, 25).map((f) => [4, f, B - 1]),             // Z: ten
      ...range(26, 32).map((f) => [5, f, B - 400 - f]),       // each of the rest, something of their own time
      ...range(41, 46).flatMap((f) => [[6, f, B - 1], [8, f, B - 2]]),
      ...range(51, 70).flatMap((f) => [[7, f, B - 1], [9, f, B - 2]]),
    ],
  });
  return new Like(fileIn(dir));
}
const SUPPLIED = [...range(11, 32), 900, 901, 902];

test("with twenty supplied fans known, the list is theirs as a set: no count, and nothing fewer than three of them bought", async (t) => {
  const like = thin(t);
  const a = await like.ask({ seeds: [["a", 10]], buyers: SUPPLIED });
  assert.deepEqual({ known: a.known, looked: a.looked, thin: a.thin }, { known: 3, looked: 0, thin: true });
  assert.deepEqual(ids(a).sort(), [20, 40, 50]);              // X, Z and the seven's; not Y, which two bought
  for (const i of a.items) { assert.ok(!("k" in i), "a supplied walk carries no per-album count"); assert.ok(!("score" in i), "nor a score: a fan's own share could be subtracted out of it"); }
  // One supplied fan more or less cannot be read out of any number in the answer: only the order may move.
  const less = await like.ask({ seeds: [["a", 10]], buyers: SUPPLIED.filter((f) => f !== 32 && f !== 900) });
  const byId = (x) => ({ ...x, items: [...x.items].sort((p, q) => p.id - q.id) });
  assert.deepEqual(byId(less), byId(a));
});

test("with fewer than twenty supplied fans known, the answer is exactly the one given without them", async (t) => {
  const like = thin(t); const few = range(11, 29);
  assert.deepEqual(await like.ask({ seeds: [["a", 10]], buyers: few }), await like.ask({ seeds: [["a", 10]] }));
  const six = await like.ask({ seeds: [["a", 60]] });
  assert.equal(six.items[0].k, 6); assert.ok(six.thin);
  assert.deepEqual(await like.ask({ seeds: [["a", 60]], buyers: few }), six);
  // Enough of them, and the six known buyers are left aside for the set.
  const set = await like.ask({ seeds: [["a", 60]], buyers: SUPPLIED });
  assert.ok(set.items.length > 0 && set.items.every((i) => !("k" in i)) && !ids(set).includes(80));
});

test("036: a fan in owns alone (the person) is not a known buyer: supplied, they neither make the twenty nor are walked", async (t) => {
  const person = 99, owned = range(1, 9).map((e) => [e, person, B - 1]); const like = thin(t, owned);
  const seeds = [["a", 10]];
  assert.deepEqual(await like.ask({ seeds, buyers: [...range(11, 29), person] }), await like.ask({ seeds }));     // nineteen and the person
  assert.deepEqual(await like.ask({ seeds, buyers: [...SUPPLIED, person] }), await like.ask({ seeds, buyers: SUPPLIED }));
});

test("supplied buyers are ignored when the index already knows twenty of the seed's own", async (t) => {
  const like = thin(t);
  const own = await like.ask({ seeds: [["a", 70]] });
  assert.deepEqual({ known: own.known, looked: own.looked, thin: own.thin, k: own.items[0].k }, { known: 20, looked: 20, thin: false, k: 20 });
  assert.deepEqual(await like.ask({ seeds: [["a", 70]], buyers: SUPPLIED }), own);
});

// ---- 027 slice C, C2: Nearby albums ----
const VB = 1_796_000_000;
/** The small world's index, and a vectors file beside it whose `near` rows are keyed as the catalogue keys them (an album's id, minus a stand-alone track's). */
function nearby(t, rows) {
  const { dir, like } = small(t);
  const vfile = path.join(dir, "vectors", "vectors.db");
  vectorsDb(vfile, { albums: [[1, unit(0)]], near: rows, builtAt: VB });
  return { dir, like, near: new Taste(vfile) };
}
test("027 C2: likeBody takes the walk, Nearby albums or no word, and nothing else; buyers belong to the walk alone", () => {
  assert.deepEqual(likeBody({ seeds: [["a", 10]] }), { seeds: [["a", 10]], buyers: undefined, engine: "walk" });
  assert.equal(likeBody({ seeds: [["a", 10]], engine: "walk" }).engine, "walk");
  assert.equal(likeBody({ seeds: [["a", 10]], engine: "near" }).engine, "near");
  for (const engine of ["Near", "nearby", "", 1, null, ["near"]]) assert.throws(() => likeBody({ seeds: [["a", 10]], engine }), (e) => e instanceof Refused && e.status === 400 && e.message === "engine", String(engine));
  assert.throws(() => likeBody({ seeds: [["a", 10]], engine: "near", buyers: [5] }), (e) => e instanceof Refused && e.message === "buyers");
});
test("027 C2: one seed answers its row in order, each named by the index's own card, an untitled or unknown one left out, with no score and no count; the same for whoever asks", async (t) => {
  // Seed a10 is entity 1; its row: entity 3 (a30), entity 6 (a60, untitled), a999 (not in the index), the stand-alone track t77 (entity 8), entity 2 (a20).
  const { like, near } = nearby(t, [[10, [30, 60, 999, -77, 20]]]);
  const a = await like.ask({ seeds: [["a", 10]], engine: "near" }, { near });
  assert.deepEqual(a.items.map((i) => `${i.type}${i.id}`), ["a30", "t77", "a20"]);
  assert.deepEqual({ built_at: a.built_at, version: a.version, known: a.known, looked: a.looked, thin: a.thin, engine: a.engine }, { built_at: VB, version: "like@020.1", known: 0, looked: 0, thin: false, engine: "near" });
  assert.deepEqual(a.seed, { type: "a", title: "T1", artist: "Seed artist" });
  for (const i of a.items) { assert.equal(i.score, undefined); assert.equal(i.k, undefined); assert.equal(typeof i.fans, "number"); }
  assert.deepEqual(a.items[0], { type: "a", id: 30, title: "T3", fans: 2 });
  assert.deepEqual(await like.ask({ seeds: [["a", 10]], engine: "near" }, { near }), a);   // no fan is read: the same list for anyone
});
test("027 C2: a track seed is asked by its album where the index folds it, and by minus its own id where it stands alone; a seed with no row is an empty list", async (t) => {
  const { like, near } = nearby(t, [[10, [20]], [-77, [30, 20]]]);
  assert.deepEqual(ids(await like.ask({ seeds: [["t", 7]], engine: "near" }, { near })), [20]);        // track 7 folds into entity 1, album a10
  assert.deepEqual(ids(await like.ask({ seeds: [["t", 77]], engine: "near" }, { near })), [30, 20]);    // t77 is entity 8, a track standing as itself
  const none = await like.ask({ seeds: [["a", 20]], engine: "near" }, { near });
  assert.deepEqual(none.items, []); assert.equal(none.engine, "near");
});
test("027 C2: several seeds (an artist's, a label's) fuse their rows by rank, 1 / (60 + place), ties by the smaller key, the seeds themselves left out", async (t) => {
  // a10's row: 30, 20, 40; a20's row: 40, 10, 50. 40: 1/63 + 1/61; 30: 1/61; 50: 1/63. 20 and 10 are seeds.
  const { like, near } = nearby(t, [[10, [30, 20, 40]], [20, [40, 10, 50]]]);
  const a = await like.ask({ seeds: [["a", 10], ["a", 20]], engine: "near" }, { near });
  assert.deepEqual(ids(a), [40, 30, 50]);
  assert.equal(a.seed, undefined);                                          // a set's name is the device's own lookup's
  // Ties: two rows that each put a different album first give them equal sums; the smaller key leads.
  const tie = nearby(t, [[10, [40, 30]], [20, [30, 40]]]);
  assert.deepEqual(ids(await tie.like.ask({ seeds: [["a", 10], ["a", 20]], engine: "near" }, { near: tie.near })), [30, 40]);
});
test("027 C2: no vectors file, or no near rows this night, is 404 none; a deadline passed or a caller gone ends it", async (t) => {
  const { like, dir } = small(t);
  const vfile = path.join(dir, "vectors", "vectors.db");
  await assert.rejects(like.ask({ seeds: [["a", 10]], engine: "near" }, { near: new Taste(vfile) }), (e) => e instanceof Refused && e.status === 404 && e.message === "none");
  await assert.rejects(like.ask({ seeds: [["a", 10]], engine: "near" }, {}), (e) => e instanceof Refused && e.status === 404);
  vectorsDb(vfile, { albums: [[1, unit(0)]], builtAt: VB });
  await assert.rejects(like.ask({ seeds: [["a", 10]], engine: "near" }, { near: new Taste(vfile) }), (e) => e.status === 404 && e.message === "none");
  vectorsDb(vfile, { albums: [[1, unit(0)]], near: [[10, [20]]], builtAt: VB });
  await assert.rejects(like.ask({ seeds: [["a", 10]], engine: "near" }, { near: new Taste(vfile), deadline: Date.now() - 1 }), (e) => e.status === 503);
  await assert.rejects(like.ask({ seeds: [["a", 10]], engine: "near" }, { near: new Taste(vfile), closed: () => true }), (e) => e.status === 400);
});

// ---- T6, T7: the route ----
const KEY = "k".repeat(43);
async function serve(t, o = {}) {
  const lines = []; const clock = { now: Date.UTC(2026, 10, 19, 12) };
  const state = new State(new DatabaseSync(":memory:"), { now: () => clock.now });
  const server = http.createServer(createApp({ archive: new Archive(new DatabaseSync(":memory:")), state, uploadKey: KEY, log: (l) => lines.push(l), now: () => clock.now, dataDir: o.dataDir, like: o.like, ...(o.taste ? { taste: o.taste } : {}) }));
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => new Promise((r) => { server.closeAllConnections(); server.close(r); }));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = (method, route, body, key) => fetch(base + route, { method, headers: { ...(key ? { Authorization: `Bearer ${key}` } : {}), ...(body !== undefined ? { "Content-Type": "application/json" } : {}) }, body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body) });
  return { state, clock, lines, call, post: (body, key) => call("POST", "/like", body, key) };
}

test("POST /like answers a fan's token and nobody else; its log line holds counts", async (t) => {
  const { dir } = small(t); const { post, call, state, lines } = await serve(t, { dataDir: dir }); const a = state.addFan("a", 42);
  assert.equal((await post({ seeds: [["a", 10]] }, null)).status, 401);
  assert.equal((await post({ seeds: [["a", 10]] }, KEY)).status, 401);
  assert.equal((await call("GET", "/like", undefined, a)).status, 405);
  const r = await post({ seeds: [["a", 10]] }, a);
  assert.equal(r.status, 200);
  const body = await r.json();
  assert.deepEqual(Object.keys(body).sort(), ["built_at", "items", "known", "looked", "seed", "thin", "version"]);
  assert.deepEqual(body.seed, { type: "a", title: "T1", artist: "Seed artist" });   // 027 A1: the answer's own words for what was answered
  // Not how many buyers the seed has: with the index beside it, that number names the album (security review).
  assert.match(lines.at(-1), /^POST \/like 200 \d+ms fan=42 list=1 thin=1$/);
});

test("a body outside the limits is refused whole, the field named and no value echoed", async (t) => {
  const { dir } = small(t); const { post, state } = await serve(t, { dataDir: dir }); const a = state.addFan("a", 42);
  const refused = async (body, field, status = 400) => { const r = await post(body, a); assert.equal(r.status, status, JSON.stringify(body).slice(0, 80)); const text = await r.text(); assert.deepEqual(JSON.parse(text), { error: field }); assert.ok(!/7654321/.test(text)); };
  await refused({}, "seeds"); await refused({ seeds: [] }, "seeds"); await refused([], "seeds");
  await refused({ seeds: range(1, 21).map((i) => ["a", i]) }, "seeds");
  await refused({ seeds: [["a", "7654321"]] }, "seeds"); await refused({ seeds: [["a", 7654321.5]] }, "seeds"); await refused({ seeds: [["x", 7654321]] }, "seeds"); await refused({ seeds: [["a", -7654321]] }, "seeds"); await refused({ seeds: [["a", 7654321, 1]] }, "seeds");
  await refused({ seeds: [["a", 10]], buyers: range(1, 201) }, "buyers"); await refused({ seeds: [["a", 10]], buyers: [] }, "buyers");
  await refused({ seeds: [["a", 10]], buyers: [7654321, "7654321"] }, "buyers"); await refused({ seeds: [["a", 10]], buyers: [0] }, "buyers"); await refused({ seeds: [["a", 10]], buyers: "7654321" }, "buyers");
  assert.equal((await post(JSON.stringify({ seeds: [["a", 10]], pad: "x".repeat(64 * 1024) }), a)).status, 413);
  assert.equal((await post({ seeds: range(1, 20).map((i) => ["a", i]), buyers: range(1, 200) }, a)).status, 200);
});

test("027 A2: three asks in flight a fan and the fourth is 409; four walks in all, whoever asks, and the fifth is 503; a count falls when its ask ends or fails; other routes answer meanwhile", async (t) => {
  const waiting = []; let hold = true; const none = { known: 0, looked: 0, thin: true, items: [] };
  const like = { ask: () => (hold ? new Promise((resolve, reject) => waiting.push({ resolve, reject })) : Promise.resolve(none)) };
  const { post, call, state } = await serve(t, { like }); const a = state.addFan("a", 42); const b = state.addFan("b", 43);
  const inFlight = async (n) => { for (let i = 0; waiting.length < n; i++) { assert.ok(i < 400, `${waiting.length} walks in flight, ${n} expected`); await new Promise((r) => setTimeout(r, 5)); } };
  const ask = (fan) => post({ seeds: [["a", 10]] }, fan);
  // A fan's second and third run beside the first (the web and the phone, or two tabs restored together); the fourth is refused.
  const mine = [ask(a), ask(a), ask(a)];
  await inFlight(3);
  assert.equal((await ask(a)).status, 409);
  assert.equal((await call("GET", "/health")).status, 200);
  assert.equal((await call("GET", "/me", undefined, a)).status, 200);
  // The total counts walks, not fans: three of one fan's and one of another's are the four, and the fifth is turned away as busy.
  const other = ask(b);
  await inFlight(4);
  assert.equal((await ask(b)).status, 503);
  assert.equal((await ask(a)).status, 409);                                    // a fan's own limit is said first
  // One of the three ends: that fan may ask again, and the total has room for exactly it.
  waiting.shift().resolve(none);
  assert.equal((await mine[0]).status, 200);
  const again = ask(a);
  await inFlight(4);
  assert.equal((await ask(b)).status, 503);
  // A walk that fails gives its place back as one that ends does.
  waiting.shift().reject(new Error("boom"));
  assert.equal((await mine[1]).status, 500);
  const afterFailure = ask(b);
  await inFlight(4);
  hold = false; for (const w of waiting) w.resolve(none);
  for (const r of [mine[2], other, again, afterFailure]) assert.equal((await r).status, 200);
  // Nothing is left counted: three more of one fan's run at once.
  hold = true; waiting.length = 0;
  const three = [ask(a), ask(a), ask(a)];
  await inFlight(3);
  hold = false; for (const w of waiting) w.resolve(none);
  for (const r of three) assert.equal((await r).status, 200);
});

test("thirty a minute per fan, and a hundred a day with supplied buyers", async (t) => {
  const { dir } = small(t); const { post, state, clock } = await serve(t, { dataDir: dir }); const a = state.addFan("a", 42); const b = state.addFan("b", 43);
  for (let i = 0; i < 30; i++) assert.equal((await post({ seeds: [["a", 100]] }, a)).status, 200);
  assert.equal((await post({ seeds: [["a", 100]] }, a)).status, 429);
  assert.equal((await post({ seeds: [["a", 100]] }, b)).status, 200);
  for (let n = 0; n < 100; n++) { if (n % 25 === 0) clock.now += 61_000; assert.equal((await post({ seeds: [["a", 100]], buyers: [5] }, b)).status, 200, `supplied ${n}`); }
  clock.now += 61_000;
  assert.equal((await post({ seeds: [["a", 100]], buyers: [5] }, b)).status, 429);
  assert.equal((await post({ seeds: [["a", 100]] }, b)).status, 200);          // without buyers it still answers
  clock.now += 86_400_000;
  assert.equal((await post({ seeds: [["a", 100]], buyers: [5] }, b)).status, 200);
});

test("027 C3: Nearby albums by the route: 404 none with no vectors file, the list once there is one; counted in the minute, the three in flight and the four in all as a walk; the note holds the word and no id", async (t) => {
  const { dir } = small(t); const { post, state, lines } = await serve(t, { dataDir: dir }); const a = state.addFan("a", 42);
  const r0 = await post({ seeds: [["a", 10]], engine: "near" }, a);
  assert.equal(r0.status, 404); assert.deepEqual(await r0.json(), { error: "none" });
  vectorsDb(path.join(dir, "vectors", "vectors.db"), { albums: [[1, unit(0)]], near: [[10, [30, 20]]], builtAt: VB });
  const r = await post({ seeds: [["a", 10]], engine: "near" }, a);
  assert.equal(r.status, 200);
  const body = await r.json();
  assert.deepEqual(body.items.map((i) => i.id), [30, 20]); assert.equal(body.engine, "near");
  assert.match(lines.at(-1), /^POST \/like 200 \d+ms fan=42 engine=near list=1$/);
  assert.ok(!/\b10\b|\b30\b/.test(lines.at(-1).replace(/^POST \/like 200 \d+ms fan=42/, "")));
  assert.equal((await post({ seeds: [["a", 10]], engine: "Near" }, a)).status, 400);
  // The minute's thirty are one count for both engines (three spent above, the 404 and the refusal among them).
  for (let i = 0; i < 27; i++) assert.equal((await post({ seeds: [["a", 10]], engine: i % 2 ? "near" : "walk" }, a)).status, 200);
  assert.equal((await post({ seeds: [["a", 10]], engine: "near" }, a)).status, 429);
  assert.equal((await post({ seeds: [["a", 10]] }, a)).status, 429);
});
test("027 C3: the three in flight a fan and the four in all count a Nearby ask as a walk", async (t) => {
  const waiting = []; const none = { known: 0, looked: 0, thin: false, items: [] };
  const like = { ask: (_ask, o) => { assert.ok(o.near !== undefined); return new Promise((resolve) => waiting.push(resolve)); } };
  const { post, state } = await serve(t, { like, taste: {} }); const a = state.addFan("a", 42); const b = state.addFan("b", 43);
  const inFlight = async (n) => { for (let i = 0; waiting.length < n; i++) { assert.ok(i < 400); await new Promise((r) => setTimeout(r, 5)); } };
  const mine = [post({ seeds: [["a", 10]], engine: "near" }, a), post({ seeds: [["a", 10]] }, a), post({ seeds: [["a", 10]], engine: "near" }, a)];
  await inFlight(3);
  assert.equal((await post({ seeds: [["a", 10]], engine: "near" }, a)).status, 409);
  const other = post({ seeds: [["a", 10]], engine: "near" }, b);
  await inFlight(4);
  assert.equal((await post({ seeds: [["a", 10]], engine: "near" }, b)).status, 503);
  for (const w of waiting) w(none);
  for (const r of [...mine, other]) assert.equal((await r).status, 200);
});

test("a server with no index says so: 404, none", async (t) => {
  const { post, state } = await serve(t, { dataDir: folder(t) }); const a = state.addFan("a", 42);
  const r = await post({ seeds: [["a", 10]] }, a);
  assert.equal(r.status, 404); assert.deepEqual(await r.json(), { error: "none" });
  const bare = await serve(t); const c = bare.state.addFan("c", 44);
  assert.equal((await bare.post({ seeds: [["a", 10]] }, c)).status, 404);
});

test("the server keeps no record of what was asked", async (t) => {
  const { dir } = small(t); const { post, state, lines } = await serve(t, { dataDir: dir }); const a = state.addFan("a", 42);
  const files = () => fs.readdirSync(dir, { recursive: true }).map((f) => { const s = fs.statSync(path.join(dir, f)); return [f, s.size, s.mtimeMs, s.isFile() ? fs.readFileSync(path.join(dir, f)).toString("latin1") : ""]; });
  const before = files();
  const SEED = 987_654_321; const BUYERS = [876_543_219, 765_432_198];
  const r = await post({ seeds: [["a", SEED], ["a", 10]], buyers: BUYERS }, a);
  assert.equal(r.status, 200); const text = await r.text();
  assert.ok(JSON.parse(text).items.length > 0);
  for (const id of [SEED, ...BUYERS]) {
    assert.ok(!text.includes(String(id)), "an asked id is in the answer");
    for (const l of lines) assert.ok(!l.includes(String(id)), l);
    for (const [name, , , bytes] of files()) assert.ok(!bytes.includes(String(id)), `an asked id is in ${name}`);
  }
  assert.deepEqual(files().map((f) => f.slice(0, 3)), before.map((f) => f.slice(0, 3)));   // nothing written, nothing touched
  for (const h of ["etag", "location", "link"]) assert.equal(r.headers.get(h), null);
});

test("an unexpected failure is logged as a code, with nothing of the body", async (t) => {
  const like = { ask: () => { throw Object.assign(new Error("failed on seed 987654321"), { code: "ERR_SQLITE_ERROR" }); } };
  const { post, state, lines } = await serve(t, { like }); const a = state.addFan("a", 42);
  const r = await post({ seeds: [["a", 987_654_321]] }, a);
  assert.equal(r.status, 500); assert.deepEqual(await r.json(), { error: "server" });
  assert.match(lines.at(-1), /^POST \/like 500 \d+ms fan=42 err=ERR_SQLITE_ERROR$/);
  assert.equal((await post({ seeds: [["a", 10]] }, a)).status, 500);          // and the fan is not left marked as in flight
});

test("an index file is opened as data: nothing in its schema is trusted, ids past any catalogue are refused, and a walk reads a bounded number of buyers (022)", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "like-")); t.after(() => fs.rmSync(dir, { recursive: true, force: true })); const file = path.join(dir, "index.db");
  likeIndex(file, { ents: [{ id: 1 }], buys: [[1, 5, 1]] }); const like = new Like(file); const n = like.open(); t.after(() => n.db.close());
  assert.equal(n.db.prepare("pragma trusted_schema").get().trusted_schema, 0); assert.match(BUYERS, / limit \d+$/);
  const big = path.join(dir, "big.db"); likeIndex(big, { ents: [{ id: 1 }], buys: [] }); const d = new DatabaseSync(big); d.exec("insert into ent(id, type, item, fans) values (4000000000, 'a', 9, 0)"); d.close();
  assert.throws(() => new Like(big).open(), /too many/);
});
