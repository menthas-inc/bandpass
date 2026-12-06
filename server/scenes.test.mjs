// Scenes on the server (spec 031): the Atlas class — a fan's cut of the atlas, membership for list filters, search
// over names and aliases, and a scene's radio list, read live against like/index.db for its cards.
// Run: node --test "server/**/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Refused } from "./wire.mjs";
import { Atlas } from "./scenes.mjs";
import { likeIndex } from "./fixtures.mjs";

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

test("search(): a plain match ranks before a blob/catchall match sharing a word; a not-a-scene match never appears; an alias's words match in any order", (t) => {
  const dir = folder(t);
  atlasDb(fileIn(dir), {
    nodes: TREE,
    names: [
      [10, "Ambient Dreams", "", ["chill", "dreamy textures"], []],
      [11, "Dream Pop Blob", "", ["chill"], ["blob"]],
      [12, "Not A Real Scene", "", ["chill"], ["not-a-scene"]],
    ],
  });
  const atlas = new Atlas(fileIn(dir), likeIn(dir));
  assert.deepEqual(atlas.search(["chill"]).matches.map((m) => m.id), [10, 11], "plain before blob; not-a-scene excluded although it shares the word");
  assert.deepEqual(atlas.search(["textures", "dreamy"]).matches.map((m) => m.id), [10], "the alias's own two words, asked in reverse order, still match");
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
