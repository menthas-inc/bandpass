// Scenes on the server (spec 031): the Atlas class — a fan's cut of the atlas, membership for list filters, search
// over names and aliases, and a scene's radio list, read live against like/index.db for its cards.
// Run: node --test "server/**/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { DatabaseSync } from "node:sqlite";
import { Refused } from "./wire.mjs";
import { Atlas } from "./scenes.mjs";
import { likeIndex } from "./fixtures.mjs";
import { Archive } from "./archive.mjs";
import { State } from "./state.mjs";
import { createApp } from "./main.mjs";

function folder(t) { const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bandpass-scenes-")); t.after(() => fs.rmSync(dir, { recursive: true, force: true })); return dir; }
const fileIn = (dir) => path.join(dir, "scenes2", "atlas.db");
const likeIn = (dir) => path.join(dir, "like", "index.db");
const B = 1_796_000_000;

/**
 * The atlas as ml/jobs/scenes2.py writes it (impl-spec's schema), hand-built: `node(id, parent, level, size)`,
 * `album(id, node, buyers, frozen)` (no row: "unknown"; node -1: "unplaced"), `name(node, name, sentence, aliases,
 * flags)` (aliases/flags JSON arrays), `radio(node, rank, album, buyers)`.
 */
function atlasDb(file, { nodes = [], albums = [], names = [], radio = [], builtAt = B, arm = "ee592b54f0f0" } = {}) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`; fs.rmSync(tmp, { force: true });
  const d = new DatabaseSync(tmp);
  d.exec("create table meta(k text primary key, v); create table node(id integer primary key, parent integer, level integer, size integer); create table album(id integer primary key, node integer, buyers integer, frozen integer); create table name(node integer primary key, name text, sentence text, aliases text, flags text); create table radio(node integer, rank integer, album integer, buyers integer, primary key (node, rank))");
  const m = d.prepare("insert into meta values (?, ?)"); m.run("built_at", builtAt); m.run("release", "v23"); m.run("arm", arm);
  const n = d.prepare("insert into node values (?, ?, ?, ?)"); for (const [id, parent, level, size] of nodes) n.run(id, parent, level, size ?? 0);
  const a = d.prepare("insert into album values (?, ?, ?, ?)"); for (const [id, node, buyers, frozen] of albums) a.run(id, node, buyers ?? 1, frozen ?? 0);
  const nm = d.prepare("insert into name values (?, ?, ?, ?, ?)"); for (const [node, name, sentence, aliases, flags] of names) nm.run(node, name, sentence ?? "", JSON.stringify(aliases ?? []), JSON.stringify(flags ?? []));
  const r = d.prepare("insert into radio values (?, ?, ?, ?)"); for (const [node, rank, album, buyers] of radio) r.run(node, rank, album, buyers ?? 1);
  d.close(); fs.renameSync(tmp, file);
}

// 0 (root) -> 1 -> {2 (leaf), 3 (leaf)}; 10/11/12 are named search fixtures off the root, by size.
const TREE = [[0, -1, 0, 1], [1, 0, 1, 2], [2, 1, 2, 1], [3, 1, 2, 1], [10, 0, 1, 100], [11, 0, 1, 50], [12, 0, 1, 10]];

test("membership(): assign()'s three paths — the leaf itself in the cut, its nearest ancestor, and none in it", async (t) => {
  const dir = folder(t);
  atlasDb(fileIn(dir), { nodes: TREE, albums: [[1, 2, 5, 1]] });
  const atlas = new Atlas(fileIn(dir), likeIn(dir));
  assert.deepEqual((await atlas.membership(["a1"], new Set([2]))).keys, [{ key: "a1", status: "placed", leaf: 2, cut: 2 }], "the leaf itself is in the cut");
  assert.deepEqual((await atlas.membership(["a1"], new Set([1]))).keys, [{ key: "a1", status: "placed", leaf: 2, cut: 1 }], "its nearest ancestor is in the cut");
  assert.deepEqual((await atlas.membership(["a1"], new Set([99]))).keys, [{ key: "a1", status: "placed", leaf: 2 }], "no ancestor in the cut: no cut field at all");
  assert.deepEqual((await atlas.membership(["a1"], new Set())).keys, [{ key: "a1", status: "placed", leaf: 2 }], "a fan with no cut yet: still placed, no cut");
});

test("membership(): status is placed, unplaced (node -1) or unknown (no album row), a track included by its negative id", async (t) => {
  const dir = folder(t);
  atlasDb(fileIn(dir), { nodes: TREE, albums: [[1, 2, 5, 1], [2, -1, 0, 0], [-7, 3, 2, 1]] });
  const atlas = new Atlas(fileIn(dir), likeIn(dir));
  const { built_at, keys } = await atlas.membership(["a1", "a2", "a999", "t7"], new Set([1]));
  assert.equal(built_at, B);
  assert.deepEqual(keys, [{ key: "a1", status: "placed", leaf: 2, cut: 1 }, { key: "a2", status: "unplaced" }, { key: "a999", status: "unknown" }, { key: "t7", status: "placed", leaf: 3, cut: 1 }]);
});

test("membership(): no atlas file is 404; a deadline already past or a caller gone stops the walk; a long ask yields the loop and is checked again on the way", async (t) => {
  const dir = folder(t);
  await assert.rejects(new Atlas(fileIn(dir), likeIn(dir)).membership(["a1"], new Set()), (e) => e instanceof Refused && e.status === 404 && e.message === "none");
  const keys = Array.from({ length: 600 }, (_, i) => `a${i + 1}`);
  atlasDb(fileIn(dir), { nodes: TREE, albums: keys.map((_, i) => [i + 1, 2, 1, 1]) });
  const atlas = new Atlas(fileIn(dir), likeIn(dir));
  await assert.rejects(atlas.membership(["a1"], new Set(), { deadline: Date.now() - 1 }), (e) => e instanceof Refused && e.status === 503);
  await assert.rejects(atlas.membership(["a1"], new Set(), { closed: () => true }), (e) => e instanceof Refused && e.status === 400);
  let checks = 0;
  const out = await atlas.membership(keys, new Set(), { closed: () => { checks++; return false; } });
  assert.equal(out.keys.length, 600);
  assert.equal(checks, 3, "once before the first key, then every 250 after (at 250 and 500)");
});

test("radio(): each album's card is looked up live against like/index.db, not cached from the atlas; a row with no card is dropped and counted; an unknown node answers empty", (t) => {
  const dir = folder(t);
  atlasDb(fileIn(dir), { nodes: TREE, names: [[2, "Leaf Scene", "a sentence", [], []]], radio: [[2, 0, 1, 50], [2, 1, 2, 30], [2, 2, 3, 10]] });
  likeIndex(likeIn(dir), { ents: [{ id: 1, item: 1, title: "First" }, { id: 2, item: 2, title: "Second" }], buys: [[1, 5, 1], [2, 5, 1]] });
  const atlas = new Atlas(fileIn(dir), likeIn(dir));
  let out = atlas.radio(2);
  assert.equal(out.built_at, B); assert.equal(out.name, "Leaf Scene"); assert.equal(out.dropped, 1, "album 3 has no ent row");
  assert.deepEqual(out.albums.map((a) => [a.key, a.title]), [["a1", "First"], ["a2", "Second"]]);

  likeIndex(likeIn(dir), { ents: [{ id: 1, item: 1, title: "First Changed" }, { id: 2, item: 2, title: "Second" }], buys: [[1, 5, 1], [2, 5, 1]] });
  out = atlas.radio(2);
  assert.equal(out.albums[0].title, "First Changed", "the second call reads the night's swapped index, not a cached card");

  assert.deepEqual(atlas.radio(999), { built_at: B, id: 999, name: null, dropped: 0, albums: [] });
});

test("the atlas file is read fresh after a swap: a walk begun before keeps the old one, the next ask gets the new", async (t) => {
  const dir = folder(t);
  atlasDb(fileIn(dir), { nodes: TREE, albums: [[1, 2, 5, 1]] });
  const atlas = new Atlas(fileIn(dir), likeIn(dir));
  assert.equal((await atlas.membership(["a1"], new Set())).keys[0].leaf, 2);
  atlasDb(fileIn(dir), { nodes: TREE, albums: [[1, 3, 5, 1]], builtAt: B + 86_400 });   // the next night: written beside it and renamed over
  const out = await atlas.membership(["a1"], new Set());
  assert.equal(out.built_at, B + 86_400); assert.equal(out.keys[0].leaf, 3);
});

// ---- server/main.mjs: the three routes (task 14). The /taste and /like route tests live beside their own reader classes
// (taste.test.mjs, like.test.mjs), not in main.test.mjs — this follows that same shape for /scenes/*.
const KEY = "k".repeat(43);
async function serve(t, o = {}) {
  const lines = [];
  const state = new State(new DatabaseSync(":memory:"));
  const server = http.createServer(createApp({ archive: new Archive(new DatabaseSync(":memory:")), state, uploadKey: KEY, log: (l) => lines.push(l), dataDir: o.dataDir, ...(o.now ? { now: o.now } : {}) }));
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => new Promise((r) => { server.closeAllConnections(); server.close(r); }));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = (method, route, body, key, more = {}) => fetch(base + route, { method, headers: { ...more, ...(key ? { Authorization: `Bearer ${key}` } : {}), ...(body !== undefined ? { "Content-Type": "application/json" } : {}) }, body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body) });
  return { state, lines, call };
}
function cutFile(dir, fanId, nodes) { fs.mkdirSync(path.join(dir, "scenes"), { recursive: true }); fs.writeFileSync(path.join(dir, "scenes", `${fanId}.json`), JSON.stringify({ v: 2, built_at: B, nodes: nodes.map((id) => ({ id, name: "x", sentence: "", level: 0, count: 1 })) })); }

test("POST /scenes/album: a happy path, the fan's own cut from their scenes file, >2,000 keys refused 400, 404 before any atlas is taken", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bandpass-scenes-route-")); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const { state, call } = await serve(t, { dataDir: dir }); const a = state.addFan("a", 42);
  assert.equal((await call("GET", "/scenes/album", undefined, a)).status, 405, "a GET of a POST-only route");
  const none = await call("POST", "/scenes/album", { keys: ["a1"] }, a);
  assert.equal(none.status, 404); assert.deepEqual(await none.json(), { error: "none" });
  atlasDb(fileIn(dir), { nodes: TREE, albums: [[1, 2, 5, 1]] }); cutFile(dir, 42, [1]);
  const r = await call("POST", "/scenes/album", { keys: ["a1"] }, a);
  assert.equal(r.status, 200); assert.deepEqual(await r.json(), { built_at: B, keys: [{ key: "a1", status: "placed", leaf: 2, cut: 1 }] }, "the fan's own cut file names the ancestor");
  const over = await call("POST", "/scenes/album", { keys: Array.from({ length: 2_001 }, (_, i) => `a${i}`) }, a);
  assert.equal(over.status, 400); assert.deepEqual(await over.json(), { error: "keys" });
});

test("POST /scenes/radio: a happy path, a non-integer id refused 400 'id', 404 before any atlas is taken", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bandpass-scenes-route-")); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const { state, call } = await serve(t, { dataDir: dir }); const a = state.addFan("a", 42);
  assert.equal((await call("POST", "/scenes/radio", { id: 2 }, a)).status, 404);
  atlasDb(fileIn(dir), { nodes: TREE, names: [[2, "Leaf Scene", "", [], []]], radio: [[2, 0, 1, 5]] });
  likeIndex(likeIn(dir), { ents: [{ id: 1, item: 1, title: "First", band: 77, released: 1_700_000_000 }], buys: [[1, 5, 1]] });
  const r = await call("POST", "/scenes/radio", { id: 2 }, a);
  assert.equal(r.status, 200); assert.deepEqual(await r.json(), { built_at: B, id: 2, name: "Leaf Scene", dropped: 0, albums: [{ key: "a1", title: "First", band: 77, released: 1_700_000_000 }] }, "spec 032: a row carries its band, which the phone needs to play it, and its release date, which the phone sorts by");
  for (const id of ["2", 2.5, null, undefined, {}]) { const bad = await call("POST", "/scenes/radio", { id }, a); assert.equal(bad.status, 400, JSON.stringify(id)); assert.deepEqual(await bad.json(), { error: "id" }); }
});

test("GET /scenes/names (spec 032): the search index whole, aliases and tier kept, not-a-scene out; an ETag and a 304 on it; 401 without a token, 404 before any atlas", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bandpass-scenes-route-")); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const { state, call } = await serve(t, { dataDir: dir }); const a = state.addFan("a", 42);
  assert.equal((await call("GET", "/scenes/names", undefined, a)).status, 404);
  atlasDb(fileIn(dir), { nodes: TREE, names: [[10, "Ambient Dreams", "slow and wide", ["dreamy textures"], []], [11, "One Label", "", [], ["blob"]], [12, "Not One", "", [], ["not-a-scene"]]] });
  assert.equal((await call("GET", "/scenes/names")).status, 401);
  const r = await call("GET", "/scenes/names", undefined, a);
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { built_at: B, scenes: [
    { id: 10, name: "Ambient Dreams", sentence: "slow and wide", aliases: ["dreamy textures"], tier: 0, size: 100 },
    { id: 11, name: "One Label", sentence: "", aliases: [], tier: 1, size: 50 },
  ] });
  const tag = r.headers.get("etag"); assert.ok(tag);
  const again = await fetch(r.url, { headers: { Authorization: `Bearer ${a}`, "If-None-Match": tag } });
  assert.equal(again.status, 304);
  // Gzipped for a client that takes it (the lead review: 378 KB to 112 KB on the real index); fetch unzips it itself.
  const zipped = await fetch(r.url, { headers: { Authorization: `Bearer ${a}`, "Accept-Encoding": "gzip" } });
  assert.equal(zipped.headers.get("content-encoding"), "gzip"); assert.equal((await zipped.json()).scenes.length, 2);
  // The same night written again (a rerun, a rollback) is another file: another tag, so a phone holding the old copy takes the new (the security review).
  atlasDb(fileIn(dir), { nodes: TREE, names: [[10, "Ambient Dreams Renamed", "", [], []]] });
  const swapped = await fetch(r.url, { headers: { Authorization: `Bearer ${a}`, "If-None-Match": tag } });
  assert.equal(swapped.status, 200); assert.notEqual(swapped.headers.get("etag"), tag); assert.equal((await swapped.json()).scenes[0].name, "Ambient Dreams Renamed");
});

test("nothing of a key, a search word or a scene name ever reaches the log line (AC-11, BP-6)", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bandpass-scenes-route-")); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  atlasDb(fileIn(dir), { nodes: TREE, names: [[10, "A Secret Name", "", ["topword"], []]], radio: [[2, 0, 1, 5]] });
  likeIndex(likeIn(dir), { ents: [{ id: 1, item: 1, title: "A Secret Title" }], buys: [[1, 5, 1]] });
  const { state, call, lines } = await serve(t, { dataDir: dir }); const a = state.addFan("a", 42);
  await call("POST", "/scenes/album", { keys: ["a1"] }, a);
  await call("POST", "/scenes/radio", { id: 2 }, a);
  await call("GET", "/scenes/names", undefined, a);
  const own = lines.filter((l) => l.includes("/scenes/"));
  assert.equal(own.length, 3, own.join("\n"));
  for (const l of own) assert.doesNotMatch(l, /a1|topword|A Secret Name|A Secret Title/, l);
  assert.ok(own.some((l) => /keys=1 placed=0/.test(l))); assert.ok(own.some((l) => /scenes=1$/.test(l))); assert.ok(own.some((l) => /albums=1 dropped=0/.test(l)));
});

test("WRITES_A_MINUTE alone refuses a fan's 61st write in a minute, counted across /scenes/*, /like and /taste together", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bandpass-scenes-route-")); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  atlasDb(fileIn(dir), { nodes: TREE, albums: [[1, 2, 5, 1]] });
  const { state, call } = await serve(t, { dataDir: dir }); const a = state.addFan("a", 42);
  const asks = [["/scenes/album", { keys: ["a1"] }], ["/scenes/radio", { id: 2 }], ["/like", { seeds: [["a", 1]] }], ["/taste", { keys: ["a1"] }]];
  for (let i = 0; i < 60; i++) { const [p, body] = asks[i % asks.length]; assert.notEqual((await call("POST", p, body, a)).status, 429, `write ${i}`); }
  const [p, body] = asks[60 % asks.length]; assert.equal((await call("POST", p, body, a)).status, 429);
});

// Spec 037: Radio without a login.
test("the open routes (spec 037): the list and one radio with no token, the fan routes' own answers, and every fan route still shut", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bandpass-scenes-route-")); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const { state, call, lines } = await serve(t, { dataDir: dir }); const a = state.addFan("a", 42);
  assert.equal((await call("GET", "/open/scenes/names")).status, 404); assert.equal((await call("POST", "/open/scenes/radio", { id: 2 })).status, 404);
  atlasDb(fileIn(dir), { nodes: TREE, names: [[2, "Leaf Scene", "", [], []]], radio: [[2, 0, 1, 5]] });
  likeIndex(likeIn(dir), { ents: [{ id: 1, item: 1, title: "First", band: 77, released: 1_700_000_000 }], buys: [[1, 5, 1]] });
  const names = await call("GET", "/open/scenes/names"), mine = await call("GET", "/scenes/names", undefined, a);
  assert.equal(names.status, 200); assert.equal(await names.text(), await mine.text()); assert.equal(names.headers.get("etag"), mine.headers.get("etag"));
  assert.equal((await fetch(names.url, { headers: { "If-None-Match": names.headers.get("etag") } })).status, 304);
  const radio = await call("POST", "/open/scenes/radio", { id: 2 });
  assert.equal(radio.status, 200); assert.deepEqual(await radio.json(), await (await call("POST", "/scenes/radio", { id: 2 }, a)).json());
  for (const id of ["2", 2.5, null, undefined, {}]) assert.equal((await call("POST", "/open/scenes/radio", { id })).status, 400, JSON.stringify(id));
  // A part of the atlas the list leaves out is no radio: the open route does not hand out the rest of the atlas.
  for (const id of [3, 999]) assert.equal((await call("POST", "/open/scenes/radio", { id })).status, 404, `${id}`);
  assert.equal((await call("POST", "/scenes/radio", { id: 3 }, a)).status, 200, "the fan route as it was");
  assert.equal((await call("POST", "/open/scenes/radio", { id: 2, pad: "x".repeat(2_000) })).status, 413, "a body from anyone is small");
  for (const [m, p, body] of [["GET", "/me"], ["GET", "/recs"], ["GET", "/scenes"], ["GET", "/scenes/names"], ["POST", "/scenes/radio", { id: 2 }], ["POST", "/scenes/album", { keys: ["a1"] }]]) assert.equal((await call(m, p, body)).status, 401, p);
  const own = lines.filter((l) => l.includes("/open/")); assert.ok(own.length > 5);
  for (const l of own) assert.doesNotMatch(l, /127\.0\.0\.1|::1|fan=|Leaf Scene|First/, l);
});

test("the open routes are metered (spec 037 AC-9): 60 a minute an address, 600 for everyone, and a refused ask spends nothing of everyone's", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bandpass-scenes-route-")); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  atlasDb(fileIn(dir), { nodes: TREE, names: [[2, "Leaf Scene", "", [], []]] });
  let clock = 1_000_000; const { call, lines } = await serve(t, { dataDir: dir, now: () => clock });
  const ask = async (ip) => { const r = await call("GET", "/open/scenes/names", undefined, undefined, { "X-Real-IP": ip }); await r.arrayBuffer(); return r.status; };
  for (let i = 0; i < 60; i++) assert.equal(await ask("203.0.113.1"), 200, `ask ${i}`);
  for (let i = 0; i < 100; i++) assert.equal(await ask("203.0.113.1"), 429);
  for (let n = 2; n <= 10; n++) for (let i = 0; i < 60; i++) assert.equal(await ask(`203.0.113.${n}`), 200, `address ${n} ask ${i}`);
  assert.equal(await ask("203.0.113.11"), 429, "the 601st for everyone");
  for (const l of lines) assert.doesNotMatch(l, /203\.0\.113/);
  clock += 60_000; assert.equal(await ask("203.0.113.1"), 200, "a minute on");
});

// Spec 034: each radio's kind and subgroup, and which are catch-alls, beside the fields an older phone already reads.
test("GET /scenes/names (spec 034): a sorted scene carries its kind and subgroup, one whose name is not the sorted one's carries none, a catch-all says so; the tag follows the sort", async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bandpass-scenes-route-")); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const { state, call } = await serve(t, { dataDir: dir }); const a = state.addFan("a", 42);
  atlasDb(fileIn(dir), { nodes: TREE, names: [[10, "Dub House", "", [], []], [11, "Renamed Since", "", [], ["catchall"]], [2, "Nobody Sorted", "", [], ["blob"]]] });
  const kinds = { "House/Deep house": { 10: "Dub House" }, "Chill/Lo-fi": { 11: "An Older Name" } };
  const of = (k) => new Atlas(fileIn(dir), likeIn(dir), k).names(), rows = (n) => new Map(JSON.parse(n.body).scenes.map((s) => [s.id, s]));
  const got = rows(of(kinds));
  assert.deepEqual(got.get(10), { id: 10, name: "Dub House", sentence: "", aliases: [], tier: 0, size: 100, kind: "House", sub: "Deep house" });
  assert.deepEqual(got.get(11), { id: 11, name: "Renamed Since", sentence: "", aliases: [], tier: 1, size: 50, mixed: true }, "a name that is not the sorted one's is another scene under an old id");
  assert.equal(got.get(2).mixed, undefined); assert.equal(got.get(2).kind, undefined);
  assert.equal(of(kinds).etag, of(kinds).etag); assert.notEqual(of(kinds).etag, of({}).etag, "a phone holding the copy from before the sort changed takes the new one");
  assert.equal((await call("GET", "/scenes/names", undefined, a)).status, 200);
});

test("scene-kinds.json (spec 034): every scene once, in one of the sixteen kinds", () => {
  const kinds = JSON.parse(fs.readFileSync(new URL("./scene-kinds.json", import.meta.url)));
  const ids = Object.values(kinds).flatMap((o) => Object.keys(o));
  assert.equal(new Set(ids).size, ids.length); assert.equal(ids.length, 1324);
  assert.equal(new Set(Object.keys(kinds).map((k) => k.split("/")[0])).size, 16);
  for (const k of Object.keys(kinds)) assert.equal(k.split("/").length, 2, k);
});
