// The folders the devices read, in serve (spec 022 C1): today's real folders become `.own`, and `recs`, `scenes` and `like` are
// links to whichever is in service. A swap is one rename; nothing that reads those paths changes. Run: node --test "server/**/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Links } from "./serve.mjs";
import { Like } from "./like.mjs";
import { likeIndex } from "./fixtures.mjs";

function data(t, { old = true } = {}) {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "serve-")); t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  if (old) { fs.mkdirSync(path.join(d, "recs/model"), { recursive: true }); fs.writeFileSync(path.join(d, "recs/5.json"), "own list"); fs.writeFileSync(path.join(d, "recs/model/ranker.txt"), "tree"); fs.mkdirSync(path.join(d, "scenes")); fs.writeFileSync(path.join(d, "scenes/5.json"), "own scenes"); likeIndex(path.join(d, "like/index.db"), { ents: [{ id: 1 }], buys: [[1, 5, 1]] }); }
  return d;
}
const taken = (d, kind, run, files) => { const p = path.join(d, "taken", kind, run); fs.mkdirSync(p, { recursive: true }); for (const [n, v] of Object.entries(files)) fs.writeFileSync(path.join(p, n), v); };
const read = (d, rel) => fs.readFileSync(path.join(d, rel), "utf8");
const R1 = "n-20261125-00000001", R2 = "n-20261126-00000002";

test("today's folders move to .own once, behind links, and a second run changes nothing", (t) => {
  const d = data(t); const l = new Links(d, () => {}); l.migrate();
  for (const k of ["recs", "scenes", "like", "vectors", "scenes2", "picks"]) { assert.ok(fs.lstatSync(path.join(d, k)).isSymbolicLink(), k); assert.equal(fs.readlinkSync(path.join(d, k)), `${k}.own`); }
  assert.equal(read(d, "recs/5.json"), "own list"); assert.equal(read(d, "recs/model/ranker.txt"), "tree"); assert.equal(read(d, "recs.own/5.json"), "own list");
  l.migrate(); assert.equal(fs.readlinkSync(path.join(d, "recs")), "recs.own"); assert.deepEqual(fs.readdirSync(d).sort(), ["like", "like.own", "picks", "picks.own", "recs", "recs.own", "scenes", "scenes.own", "scenes2", "scenes2.own", "vectors", "vectors.own"]);   // 031: the atlas is a kind too
  const both = data(t); fs.mkdirSync(path.join(both, "recs.own")); assert.throws(() => new Links(both, () => {}).migrate(), /both folders/);
  const e = data(t, { old: false }); new Links(e, () => {}).migrate(); assert.deepEqual(fs.readdirSync(path.join(e, "recs")), [], "a new volume starts with empty .own folders");
});

test("the server's own night writes through the link as it always did", (t) => {
  const d = data(t); new Links(d, () => {}).migrate();
  fs.writeFileSync(path.join(d, "recs/9.json.tmp"), "new"); fs.renameSync(path.join(d, "recs/9.json.tmp"), path.join(d, "recs/9.json")); assert.equal(read(d, "recs.own/9.json"), "new");
});

test("the mode picks the folder at start: the newest taken in serve, the server's own otherwise", (t) => {
  const d = data(t); const l = new Links(d, () => {}); l.migrate(); taken(d, "lists", R1, { "5.json": "one" }); taken(d, "lists", R2, { "5.json": "two" });
  const order = (kind) => [R2, R1].filter((r) => fs.existsSync(path.join(d, "taken", kind, r)));
  l.start("serve", order); assert.equal(read(d, "recs/5.json"), "two"); assert.equal(fs.readlinkSync(path.join(d, "scenes")), "scenes.own", "none taken of that kind: its own");
  l.start("off", order); assert.equal(read(d, "recs/5.json"), "own list"); l.start("off", order); assert.equal(fs.readlinkSync(path.join(d, "recs")), "recs.own");
});

test("a swap is one rename, and going back is another", (t) => {
  const d = data(t); const l = new Links(d, () => {}); l.migrate(); taken(d, "lists", R1, { "5.json": "one" }); taken(d, "lists", R2, { "5.json": "two" });
  const renames = []; const real = fs.renameSync; fs.renameSync = (a, b) => { renames.push(path.basename(b)); return real(a, b); }; t.after(() => { fs.renameSync = real; });
  l.swap("lists", R2); assert.deepEqual(renames, ["recs"]); assert.equal(read(d, "recs/5.json"), "two"); assert.equal(l.current("lists"), R2);
  assert.equal(l.back("lists", [R2, R1]), R1); assert.equal(read(d, "recs/5.json"), "one"); assert.throws(() => l.back("lists", [R2, R1]), /nothing before/);
  assert.throws(() => l.swap("lists", "../../etc"), /not a run/); assert.throws(() => l.swap("lists", "n-20261127-00000003"), /not taken/);
});

test("a link that leads out of its own places is put back to the server's own, and said", (t) => {
  const d = data(t); const said = []; const l = new Links(d, (x) => said.push(x)); l.migrate();
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "out-")); t.after(() => fs.rmSync(out, { recursive: true, force: true })); fs.writeFileSync(path.join(out, "5.json"), "elsewhere");
  for (const target of [out, "../x", "taken/scenes/" + R1, "recs.own/../.."]) { fs.rmSync(path.join(d, "recs")); fs.symlinkSync(target, path.join(d, "recs")); l.migrate(); assert.equal(fs.readlinkSync(path.join(d, "recs")), "recs.own", target); }
  assert.equal(said.length, 4); assert.match(said[0], /^links: recs led elsewhere/); assert.ok(!said.join().includes(out), "not where");
});

test("the week's picks are a kind too: a folder named picks, swapped by one link (036)", (t) => {
  const d = data(t); const l = new Links(d, () => {}); l.migrate();
  taken(d, "picks", R1, { "picks.db": "one" }); l.swap("picks", R1); assert.equal(l.current("picks"), R1); assert.equal(read(d, "picks/picks.db"), "one");
});

test("the atlas is a kind like vectors: migrate makes scenes2.own, and a swap round-trips (031)", (t) => {
  const d = data(t); const l = new Links(d, () => {}); l.migrate();
  assert.equal(fs.readlinkSync(path.join(d, "scenes2")), "scenes2.own"); assert.deepEqual(fs.readdirSync(path.join(d, "scenes2")), []);
  taken(d, "atlas", R1, { "atlas.db": "one" });
  l.swap("atlas", R1); assert.equal(l.current("atlas"), R1); assert.equal(read(d, "scenes2/atlas.db"), "one");
  l.start("off", () => []); assert.equal(fs.readlinkSync(path.join(d, "scenes2")), "scenes2.own");
});

test("Like opens the new index after a swap, and a walk under way keeps the old", async (t) => {
  const d = data(t); const l = new Links(d, () => {}); l.migrate(); const like = new Like(path.join(d, "like/index.db"));
  const one = like.open(); likeIndex(path.join(d, "taken/like", R1, "index.db"), { ents: [{ id: 1 }, { id: 2 }], buys: [[1, 5, 1]] });
  l.swap("like", R1); const two = like.open(); assert.notEqual(one, two); assert.equal(two.size, 3); t.after(() => two.db.close());
});
