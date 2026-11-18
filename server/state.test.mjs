// The fans, their tokens and their heard record (spec 006 slice B), and the operator's commands.
// Run: node --test "server/**/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { State } from "./state.mjs";
import { Archive } from "./archive.mjs";
import { run } from "./admin.mjs";
import { row } from "./fixtures.mjs";
import { batchSha } from "./wire.mjs";

const fresh = (now = () => 1_000_000) => new State(new DatabaseSync(":memory:"), { now });

test("a token is given once and only its hash is kept", () => {
  const db = new DatabaseSync(":memory:"); const s = new State(db);
  const token = s.addFan("test-fan", 42);
  assert.match(token, /^bp_[A-Za-z0-9_-]{43}$/);
  assert.equal(s.fanOf(token), 42);
  assert.equal(s.fanOf(token + "x"), null); assert.equal(s.fanOf(""), null); assert.equal(s.fanOf(undefined), null);
  const stored = JSON.stringify(db.prepare("select * from fan").all());
  assert.ok(!stored.includes(token) && !stored.includes(token.slice(3)));
  assert.notEqual(s.addFan("other-fan", 43), token);
  assert.deepEqual(s.fans().map((f) => [f.fanId, f.username]), [[42, "test-fan"], [43, "other-fan"]]);
});

test("refuses a second token for a fan already listed, a bad id and a bad username", () => {
  const s = fresh(); s.addFan("test-fan", 42);
  assert.throws(() => s.addFan("again", 42), /already listed/);
  for (const [u, id] of [["ok", 0], ["ok", 1.5], ["ok", "42"], ["", 7], ["has space", 7], ["x".repeat(101), 7]]) assert.throws(() => s.addFan(u, id), /username|fan id/);
});

test("a replaced token stops working and the new one works", () => {
  const s = fresh(); const old = s.addFan("test-fan", 42);
  const next = s.replaceToken(42);
  assert.notEqual(next, old); assert.equal(s.fanOf(old), null); assert.equal(s.fanOf(next), 42);
  assert.throws(() => s.replaceToken(99), /not listed/);
});

test("heard marks are kept once, with the first time, and only their own fan reads them", () => {
  const s = fresh(); s.addFan("a", 1); s.addFan("b", 2);
  assert.deepEqual(s.heardSync(1, 0, [["a10", 500], ["t11", 600]]), { seq: 2, add: [], more: false });
  s.heardSync(1, 2, [["a10", 999]]);                                   // again, later: the first time stays
  s.heardSync(2, 0, [["a77", 700]]);
  assert.deepEqual(s.heardSync(1, 0, []), { seq: 2, add: [["a10", 500], ["t11", 600]], more: false });
  const other = s.heardSync(2, 0, []);                                 // a repeat may use up a number: only the order matters
  assert.deepEqual(other.add, [["a77", 700]]); assert.ok(other.seq > 2);
  assert.deepEqual(s.heardSync(1, 2, []), { seq: 2, add: [], more: false });   // nothing new: the cursor stays
});

test("a device gets what the others marked and not what it just sent", () => {
  const s = fresh(); s.addFan("a", 1);
  s.heardSync(1, 0, [["a1", 100]]);                                    // the laptop
  assert.deepEqual(s.heardSync(1, 0, [["a2", 200]]), { seq: 2, add: [["a1", 100]], more: false });   // the phone's first sync
  assert.deepEqual(s.heardSync(1, 1, []), { seq: 2, add: [["a2", 200]], more: false });               // the laptop's next
});

test("a pull is paged", () => {
  const s = new State(new DatabaseSync(":memory:"), { page: 3 }); s.addFan("a", 1);
  s.heardSync(1, 0, [1, 2, 3, 4, 5, 6, 7].map((n) => [`a${n}`, n]));
  const p1 = s.heardSync(1, 0, []); assert.equal(p1.add.length, 3); assert.equal(p1.more, true); assert.equal(p1.seq, 3);
  const p2 = s.heardSync(1, p1.seq, []); assert.equal(p2.more, true);
  const p3 = s.heardSync(1, p2.seq, []); assert.deepEqual(p3, { seq: 7, add: [["a7", 7]], more: false });
});

test("a bad key, a bad time or too many marks refuses the whole body", () => {
  const s = fresh(() => 1_000_000); s.addFan("a", 1);
  for (const add of [[["x10", 5]], [["a", 5]], [["a1", 0]], [["a1", 1.5]], [["a1", "5"]], [["a1"]], ["a1"], [["a1", 5], ["t" + "9".repeat(17), 5]], [["a1", 1_000_000 + 86_400_001]]])
    assert.throws(() => s.heardSync(1, 0, add), (e) => e.status === 400, JSON.stringify(add));
  assert.throws(() => s.heardSync(1, 0, Array.from({ length: 5_001 }, (_, i) => [`a${i + 1}`, 5])), (e) => e.status === 400);
  for (const since of [-1, 1.5, "0", null]) assert.throws(() => s.heardSync(1, since, []), (e) => e.status === 400);
  assert.throws(() => s.heardSync(1, 0, "x"), (e) => e.status === 400);
  assert.deepEqual(s.heardSync(1, 0, []), { seq: 0, add: [], more: false });
});

test("deleting a fan removes their marks and their token and nobody else's", () => {
  const s = fresh(); const a = s.addFan("a", 1); const b = s.addFan("b", 2);
  s.heardSync(1, 0, [["a1", 5]]); s.heardSync(2, 0, [["a2", 5]]);
  assert.deepEqual(s.deleteFan(1), { heard: 1 });
  assert.equal(s.fanOf(a), null); assert.equal(s.fanOf(b), 2);
  assert.deepEqual(s.heardSync(2, 0, []).add, [["a2", 5]]);
  assert.throws(() => s.deleteFan(1), /not listed/);
});

// ---- the operator's commands ----
function operator() {
  const state = fresh(); const archive = new Archive(new DatabaseSync(":memory:")); const out = [];
  return { state, archive, out, cmd: (...argv) => run(argv, { state, archive, out: (l) => out.push(l) }) };
}

test("add-fan prints the token once; list never shows it", () => {
  const o = operator();
  assert.equal(o.cmd("add-fan", "test-fan", "42"), 0);
  const token = o.out.join("\n").match(/bp_[A-Za-z0-9_-]{43}/)?.[0];
  assert.equal(o.state.fanOf(token), 42);
  o.out.length = 0; assert.equal(o.cmd("list"), 0);
  assert.match(o.out.join("\n"), /42\s+test-fan/); assert.ok(!o.out.join("\n").includes("bp_"));
});

test("replace-token and delete-fan do what they say and leave the archive alone", () => {
  const o = operator(); o.archive.store([row(1), row(2)]);
  o.cmd("add-fan", "test-fan", "42"); const first = o.out.join("\n").match(/bp_[A-Za-z0-9_-]{43}/)[0];
  o.out.length = 0; assert.equal(o.cmd("replace-token", "42"), 0);
  const second = o.out.join("\n").match(/bp_[A-Za-z0-9_-]{43}/)[0];
  assert.equal(o.state.fanOf(first), null); assert.equal(o.state.fanOf(second), 42);
  o.state.heardSync(42, 0, [["a1", 5]]);
  assert.equal(o.cmd("delete-fan", "42"), 0);
  assert.equal(o.state.fanOf(second), null);
  assert.deepEqual(o.archive.status(), { maxId: 2, count: 2 });
});

test("delete-fan removes the fan's list and scene scores too", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bandpass-admin-"));
  try {
    fs.mkdirSync(path.join(dir, "recs")); fs.mkdirSync(path.join(dir, "scenes"));
    for (const f of ["recs/42.json", "scenes/42.json", "recs/43.json"]) fs.writeFileSync(path.join(dir, f), "{}");
    const state = fresh(); state.addFan("a", 42); state.addFan("b", 43); const out = [];
    assert.equal(run(["delete-fan", "42"], { state, archive: new Archive(new DatabaseSync(":memory:")), out: (l) => out.push(l), dataDir: dir }), 0);
    assert.deepEqual(fs.readdirSync(path.join(dir, "recs")), ["43.json"]); assert.deepEqual(fs.readdirSync(path.join(dir, "scenes")), []);
    assert.match(out.join(" "), /list/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("check prints the archive's count and checksum over a range, for the restore drill", () => {
  const o = operator(); const rows = [row(1), row(2), row(5)]; o.archive.store(rows);
  assert.equal(o.cmd("check"), 0);
  assert.match(o.out.at(-1), new RegExp(`3 answers, ids 1 to 5, checksum ${batchSha(rows)}`));
  o.out.length = 0; o.cmd("check", "2", "5");
  assert.match(o.out.at(-1), new RegExp(`2 answers, ids 2 to 5, checksum ${batchSha(rows.slice(1))}`));
});

test("fans prints the listed ids on one line for the nightly, the first one listed first", () => {
  let t = 1_000; const state = new State(new DatabaseSync(":memory:"), { now: () => t }); const out = [];
  const cmd = (...argv) => run(argv, { state, archive: new Archive(new DatabaseSync(":memory:")), out: (l) => out.push(l) });
  assert.equal(cmd("fans"), 0); assert.deepEqual(out, [""]);
  state.addFan("operator", 900); t += 5; state.addFan("friend", 7); out.length = 0;
  assert.equal(cmd("fans"), 0); assert.deepEqual(out, ["900,7"]);
});

test("a bad command or a bad argument says how and changes nothing", () => {
  const o = operator();
  assert.equal(o.cmd("drop-everything"), 2); assert.equal(o.cmd("add-fan", "only-a-name"), 2); assert.equal(o.cmd("add-fan", "name", "not-a-number"), 2); assert.equal(o.cmd("delete-fan", "42"), 2);
  assert.deepEqual(o.state.fans(), []);
});

test("a fan's heard record has a ceiling; past it a body is refused whole, and what is already there can be sent again", () => {
  const s = new State(new DatabaseSync(":memory:"), { maxMarks: 3 }); s.addFan("a", 1); s.addFan("b", 2);
  s.heardSync(1, 0, [["a1", 5], ["a2", 5], ["a3", 5]]);
  assert.throws(() => s.heardSync(1, 0, [["a3", 5], ["a4", 5]]), (e) => e.status === 413 && /full/.test(e.message));
  assert.equal(s.heardSync(1, 0, []).add.length, 3);
  assert.equal(s.heardSync(1, 0, [["a1", 9], ["a2", 9]]).add.length, 1);   // known marks again: nothing new, nothing refused
  assert.equal(s.heardSync(2, 0, [["a9", 5]]).seq > 0, true);              // another fan's ceiling is their own
});

test("the shared fixture: every valid mark is taken and every invalid one refuses the body", () => {
  const fx = JSON.parse(fs.readFileSync(new URL("../tests/fixtures/heard-pairs.json", import.meta.url), "utf8"));
  const s = new State(new DatabaseSync(":memory:"), { now: () => 1_800_000_000_000 }); s.addFan("a", 1);
  s.heardSync(1, 0, fx.valid);
  assert.deepEqual(s.heardSync(1, 0, []).add, fx.valid);
  for (const bad of fx.invalid) assert.throws(() => s.heardSync(1, 0, [bad]), (e) => e.status === 400, JSON.stringify(bad));
});
