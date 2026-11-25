// The comparison of two nights by their digests (spec 022 B7, AC-12, AC-13): a line for each, counts and ids only.
// Run: node --test "server/**/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";
import { compare } from "./compare.mjs";

const TOL = { scores: 0.001, scenes: 0.01, recall: 0.15 };
const night = () => ({
  release: { collection: { rows: 10, hash: "a", columns: "x" }, tags: { rows: 2, hash: "b", columns: "y" } }, lists_from: "recs",
  lists: { 5: { albums: [1, 2, 3, 4], scores: [0.9, 0.8, 0.7, 0.6995], words: "w", rest: "r", served: "model", as_of: 9 } },
  scenes: { 5: { n: 3, ids: "i", values: "v", sample: [0.1, 0.5, 0.9] } }, index: { ent: { rows: 1, hash: "e" }, buys: { rows: 1, hash: "b" }, owns: { rows: 1, hash: "o" }, track: { rows: 1, hash: "t" } },
});
const run = (change = () => {}, o = {}) => { const a = night(), b = night(); change(b, a); return compare(a, b, o.tolerance ?? TOL); };
const bad = (lines) => Object.fromEntries(lines.filter((l) => !l.equal).map((l) => [l.line, l.note]));

test("the same night is equal, line by line", () => {
  assert.deepEqual(run(), ["release", "lists", "scenes", "index"].map((line) => ({ line, equal: true, note: "" })));
});

test("each kind of difference is said on its own line", () => {
  assert.deepEqual(bad(run((b) => { b.release.collection.hash = "z"; })), { release: "collection: values differ (10 rows)" });
  assert.deepEqual(bad(run((b) => { b.release.collection.rows = 11; b.release.tags.columns = "q"; })), { release: "collection: 10 rows, 11 in the run's; tags: columns differ" });
  assert.deepEqual(bad(run((b) => { delete b.release.tags; b.release.more = { rows: 1 }; })), { release: "tags: only the server's; more: only the run's" });
  assert.deepEqual(bad(run((b) => { b.index.owns.hash = "z"; b.index.ent.rows = 2; })), { index: "ent: 1 rows, 2 in the run's; owns: values differ (1 rows)" });
  assert.deepEqual(bad(run((b) => { b.lists[5].words = "z"; })), { lists: "fan 5: words differ" });
  assert.deepEqual(bad(run((b) => { b.lists[5].rest = "z"; b.lists[5].served = "blend"; })), { lists: "fan 5: other fields differ, served blend" });
  assert.deepEqual(bad(run((b) => { b.lists[5].albums = [1, 2, 3, 99]; })), { lists: "fan 5: 1 albums are not the same" });
  assert.deepEqual(bad(run((b) => { b.lists[5].albums = [1, 2, 3]; b.lists[5].scores.pop(); })), { lists: "fan 5: 1 albums are not the same" });
  assert.deepEqual(bad(run((b) => { b.lists[5].albums.push(9); b.lists[5].scores.push(0.1); })), { lists: "fan 5: 1 albums are not the same" });
  assert.deepEqual(bad(run((b) => { b.lists[5].as_of = 10; })), { lists: "fan 5: as of another time" });
  assert.deepEqual(bad(run((b) => { b.lists[7] = b.lists[5]; delete b.lists[5]; })), { lists: "fan 5: only the server's; fan 7: only the run's" });
  assert.deepEqual(bad(run((b) => { b.scenes[5].ids = "z"; })), { scenes: "fan 5: not the same albums (3 and 3)" });
});

test("scores and scenes are equal within the tolerance and not past it", () => {
  assert.deepEqual(bad(run((b) => { b.lists[5].scores[1] += 0.0009; })), {});
  assert.deepEqual(bad(run((b) => { b.lists[5].scores[1] += 0.0011; b.lists[5].scores[0] -= 0.02; })), { lists: "fan 5: 2 scores past the tolerance, the largest 0.02" });
  assert.deepEqual(bad(run((b) => { b.scenes[5].values = "z"; b.scenes[5].sample = [0.1, 0.505, 0.9]; })), {});
  assert.deepEqual(bad(run((b) => { b.scenes[5].values = "z"; b.scenes[5].sample = [0.1, 0.52, 0.9]; })), { scenes: "fan 5: past the tolerance by up to 0.02 in 1 of 3 looked at" });
  assert.deepEqual(bad(run((b) => { b.scenes[5].values = "z"; b.scenes[5].sample = [0.1]; })), { scenes: "fan 5: not the same albums (3 and 3)" });
  assert.deepEqual(bad(run((b) => { b.lists[5].scores[1] += 1e-9; }, { tolerance: {} })), { lists: "fan 5: 1 scores past the tolerance, the largest 1e-9" }, "with none measured, equal means equal");
});

test("two albums may swap when their scores are within the tolerance, and no others", () => {
  assert.deepEqual(bad(run((b) => { b.lists[5].albums = [1, 2, 4, 3]; b.lists[5].scores = [0.9, 0.8, 0.7, 0.6995]; })), {});
  assert.deepEqual(bad(run((b, a) => { b.lists[5].albums = [2, 1, 3, 4]; b.lists[5].scores = [0.9, 0.8, 0.7, 0.6995]; a.lists[5].scores = [0.9, 0.8, 0.7, 0.6995]; })), { lists: "fan 5: 2 scores past the tolerance, the largest 0.1; 1 pairs out of order" });
  assert.deepEqual(bad(run((b) => { b.lists[5].albums = [1, 3, 2, 4]; b.lists[5].scores = [0.9, 0.7, 0.8, 0.6995]; })), { lists: "fan 5: 1 pairs out of order" });
});

test("a side that is missing is a difference, and a shape that is not a digest is one too", () => {
  for (const [a, b, note] of [[null, night(), "no digest of the server's"], [night(), null, "no digest of the run's"], [undefined, undefined, "no digest of the server's"]]) {
    const r = compare(a, b, TOL); assert.ok(r.length === 4 && r.every((l) => !l.equal && l.note === note), note);
  }
  assert.deepEqual(bad(run((b) => { delete b.scenes; })), { scenes: "only the server's" });
  assert.deepEqual(bad(run((b) => { b.lists[5] = { albums: "x" }; })), { lists: "could not be compared (TypeError)" });
});

test("on a Sunday the lists are those of before the training, and the two trainings are a line", () => {
  const training = { release: "v12", cutoff: "2026-10-26", val_fans: 3000, fans_sha: "ab", recall: 10.9 };
  const sun = (change = () => {}, t = TOL) => { const a = night(), b = night(); a.training = { ...training }; a.lists_from = "before"; b.training = { ...training }; change(a, b); return compare(a, b, t); };
  assert.deepEqual(bad(sun((a, b) => { b.training.recall = 11.06; }, null)), { training: "recall 10.9 and 11.06" }); assert.deepEqual(bad(sun((a, b) => { b.training.recall = 11.04; }, null)), {});
  assert.deepEqual(sun().map((l) => [l.line, l.equal]), [["release", true], ["lists", true], ["scenes", true], ["index", true], ["training", true]]);
  assert.deepEqual(bad(sun((a) => { a.lists_from = "recs"; })), { lists: "the server's are of after its training" });
  assert.deepEqual(bad(sun((a, b) => { b.training.recall = 11.0; })), {});
  assert.deepEqual(bad(sun((a, b) => { b.training.recall = 11.06; })), { training: "recall 10.9 and 11.06" });
  assert.deepEqual(bad(sun((a, b) => { b.training.cutoff = "2026-10-25"; b.training.fans_sha = "cd"; })), { training: "cutoff 2026-10-26 and 2026-10-25; fans_sha ab and cd" });
  assert.deepEqual(bad(sun((a, b) => { delete b.training; })), { training: "not trained by the run yet" });
  assert.deepEqual(bad(sun((a, b) => { b.training.recall = null; })), { training: "recall 10.9 and null" });
});
