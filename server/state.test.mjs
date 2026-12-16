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
  assert.equal(s.deleteFan(1).heard, 1);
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

// ---- slice D: Not for me, the listen log, playlists ----
test("Not for me: entries from two devices are both kept; a removal travels; a clear on one device clears what the other had", () => {
  const s = fresh(); s.addFan("a", 1); s.addFan("b", 2);
  assert.deepEqual(s.negativesSync(1, { add: [["item", "a10"], ["fan", "77"]], remove: [] }).set, [["item", "a10"], ["fan", "77"]]);   // the laptop
  assert.deepEqual(s.negativesSync(1, { add: [["item", "t11"]], remove: [] }).set, [["item", "a10"], ["fan", "77"], ["item", "t11"]]);   // the other laptop
  assert.deepEqual(s.negativesSync(1, { add: [], remove: [["item", "a10"]] }).set, [["fan", "77"], ["item", "t11"]]);
  // The first laptop clears: it removes everything it last saw. The other one hid a12 meanwhile: only that is left.
  s.negativesSync(1, { add: [["item", "a12"]], remove: [] });
  assert.deepEqual(s.negativesSync(1, { add: [], remove: [["fan", "77"], ["item", "t11"]] }).set, [["item", "a12"]]);
  assert.deepEqual(s.negativesSync(1, { add: [["item", "a10"]], remove: [] }).set, [["item", "a12"], ["item", "a10"]]);   // hidden again later: it is back
  assert.deepEqual(s.negativesSync(2, { add: [], remove: [] }).set, []);
});

test("Not for me: an unchanged set answers with its version alone; a bad entry refuses the body", () => {
  const s = fresh(); s.addFan("a", 1);
  const first = s.negativesSync(1, { add: [["item", "a10"]], remove: [] });
  assert.deepEqual(s.negativesSync(1, { add: [], remove: [], since: first.seq }), { seq: first.seq });
  assert.ok(s.negativesSync(1, { add: [], remove: [], since: 0 }).set);
  for (const bad of [{ add: [["item", "x1"]], remove: [] }, { add: [["fan", "abc"]], remove: [] }, { add: [["band", "5"]], remove: [] }, { add: "x", remove: [] }, { add: [], remove: [["item"]] }, { add: [] }, { add: Array.from({ length: 5_001 }, (_, i) => ["item", `a${i + 1}`]), remove: [] }])
    assert.throws(() => s.negativesSync(1, bad), (e) => e.status === 400, JSON.stringify(bad).slice(0, 60));
  assert.deepEqual(s.negativesSync(1, { add: [], remove: [] }).set, [["item", "a10"]]);
});

test("the listen log keeps every device's plays once each, and is never read back", () => {
  const s = fresh(() => 1_800_000_000_000); s.addFan("a", 1); s.addFan("b", 2);
  const rows = [["a10", 1_700_000_000_000, 212, "ended", "albums@014"], ["t11", 1_700_000_100_000, 4, "skipped", null]];
  assert.deepEqual(s.listensAdd(1, rows), { stored: 2 });
  assert.deepEqual(s.listensAdd(1, [...rows, ["a10", 1_700_000_200_000, 30, "ended", "feed"]]), { stored: 1 });   // the same play again is the same play
  assert.deepEqual(s.listensAdd(2, rows), { stored: 2 });
  assert.equal(s.deleteFan(1).listens, 3);
  for (const bad of [[["x1", 5, 1, "ended", null]], [["a1", 0, 1, "ended", null]], [["a1", 1_800_000_000_000 + 86_400_001, 1, "ended", null]], [["a1", 5, -1, "ended", null]], [["a1", 5, 1.5, "ended", null]], [["a1", 5, 1, "paused", null]], [["a1", 5, 1, "ended", "a title, by an artist"]], [["a1", 5, 1, "ended", "x".repeat(41)]], [["a1", 5, 1, "ended"]], "rows"])
    assert.throws(() => s.listensAdd(2, bad), (e) => e.status === 400, JSON.stringify(bad).slice(0, 60));
  assert.throws(() => s.listensAdd(2, Array.from({ length: 5_001 }, (_, i) => ["a1", i + 1, 1, "ended", null])), (e) => e.status === 400);
});

test("a play row carries its device, album and length; a resend fills what an older row lacked and adds no play", () => {
  const s = fresh(() => 1_800_000_000_000); s.addFan("a", 1);
  const read = () => s.db.prepare("select key, at, seconds, origin, device, album, duration from listen order by at").all().map((r) => ({ ...r }));
  assert.deepEqual(s.listensAdd(1, [["t11", 5, 40, "skipped", null], ["t12", 6, 200, "ended", "feed", "phone", "a90", 201]]), { stored: 2 });
  assert.deepEqual(s.listensAdd(1, [["t11", 5, 40, "skipped", "feed", "web", "a90", 180]]), { stored: 0 });   // the same play, now with its fields
  assert.deepEqual(s.listensAdd(1, [["t12", 6, 200, "ended", null, "web", null, null]]), { stored: 0 });      // nothing known is overwritten
  assert.deepEqual(read(), [
    { key: "t11", at: 5, seconds: 40, origin: "feed", device: "web", album: "a90", duration: 180 },
    { key: "t12", at: 6, seconds: 200, origin: "feed", device: "phone", album: "a90", duration: 201 }]);
  for (const bad of [["t1", 7, 1, "ended", null, "tablet", null, null], ["t1", 7, 1, "ended", null, "web", "t5", null], ["t1", 7, 1, "ended", null, "web", null, -1], ["t1", 7, 1, "ended", null, "web", null], ["t1", 7, 1, "ended", null, null, null, null]])
    assert.throws(() => s.listensAdd(1, [bad]), (e) => e.status === 400, JSON.stringify(bad));
});

test("036 A5: a nine-long listen row stores how its track was chosen; 5 and 8 still store; a word not in the list is refused; a resend fills it", () => {
  const s = fresh(() => 1_800_000_000_000); s.addFan("a", 1);
  const read = () => s.db.prepare("select key, how from listen order by at").all().map((r) => ({ ...r }));
  assert.deepEqual(s.listensAdd(1, [["a1", 1, 5, "ended", "feed"], ["a2", 2, 5, "ended", "feed", "phone", "a2", 90], ["a3", 3, 5, "ended", "like@027.1", "phone", "a3", 90, "fit"]]), { stored: 3 });
  for (const [i, how] of ["taste", "bought", "featured", "first", "close", null].entries()) assert.deepEqual(s.listensAdd(1, [[`a${10 + i}`, 10 + i, 5, "ended", null, "web", null, null, how]]), { stored: 1 }, String(how));
  assert.deepEqual(read().slice(0, 3), [{ key: "a1", how: null }, { key: "a2", how: null }, { key: "a3", how: "fit" }]);
  assert.deepEqual(s.listensAdd(1, [["a2", 2, 5, "ended", "feed", "phone", "a2", 90, "first"]]), { stored: 0 }); assert.equal(read()[1].how, "first");
  assert.deepEqual(s.listensAdd(1, [["a3", 3, 5, "ended", null, "phone", null, null, "taste"]]), { stored: 0 }); assert.equal(read()[2].how, "fit", "nothing known is overwritten");
  const ok = ["a1", 99, 5, "ended", null, "phone", null, null];
  for (const how of ["Fit", "best", "", "fit ", "a123", "Untrue", 7, undefined, ["fit"], "x".repeat(40)]) assert.throws(() => s.listensAdd(1, [[...ok, how]]), (e) => e.status === 400, String(how));
  assert.throws(() => s.listensAdd(1, [[...ok, "fit", "x"]]), (e) => e.status === 400, "ten long");
});

test("036 A5: a database made by the old schema (no `how`) opens, keeps its rows, and gains the column once", () => {
  const db = new DatabaseSync(":memory:");
  db.exec("create table listen(fan_id integer not null, key text not null, at integer not null, seconds integer not null, outcome text not null, origin text, device text, album text, duration integer, primary key(fan_id, key, at)) without rowid");
  db.exec("insert into listen values (1, 'a1', 5, 30, 'ended', 'feed', 'web', 'a1', 200), (1, 't2', 6, 4, 'skipped', null, null, null, null)");
  const s = new State(db, { now: () => 1_800_000_000_000 });
  assert.deepEqual(db.prepare("select key, device, duration, how from listen order by at").all().map((r) => ({ ...r })), [{ key: "a1", device: "web", duration: 200, how: null }, { key: "t2", device: null, duration: null, how: null }]);
  assert.deepEqual(s.listensAdd(1, [["a1", 5, 30, "ended", null, "web", null, null, "bought"]]), { stored: 0 });
  new State(db, { now: () => 1_800_000_000_000 });   // a second open leaves it as it is
  assert.deepEqual(db.prepare("select how from listen order by at").all().map((r) => r.how), ["bought", null]);
});

test("wishlist and cart adds are kept once each, per device, and leave with the fan", () => {
  const s = fresh(() => 1_800_000_000_000); s.addFan("a", 1);
  assert.deepEqual(s.actionsAdd(1, [["a10", "wishlist", 5, "web"], ["t11", "cart", 6, "web"]]), { stored: 2 });
  assert.deepEqual(s.actionsAdd(1, [["a10", "wishlist", 5, "web"], ["a10", "wishlist", 9, "phone"]]), { stored: 1 });
  for (const bad of [[["x1", "cart", 5, "web"]], [["a1", "buy", 5, "web"]], [["a1", "cart", 0, "web"]], [["a1", "cart", 5, "tv"]], [["a1", "cart", 5]], "rows"])
    assert.throws(() => s.actionsAdd(1, bad), (e) => e.status === 400, JSON.stringify(bad));
  assert.equal(s.deleteFan(1).actions, 3);
});

test("034 AC-7: what does not belong in a radio is kept once a radio and track, with the last reason given, and leaves with the fan", () => {
  const s = fresh(() => 1_800_000_000_000); s.addFan("a", 1); s.addFan("b", 2);
  assert.deepEqual(s.misfitsAdd(1, [[0, "UK bass", "a10", 7, 5, null], [3, "Dub techno", "a10", 7, 6, "a house track"]]), { stored: 2 });
  assert.deepEqual(s.misfitsAdd(1, [[0, "UK bass", "a10", 7, 5, null]]), { stored: 0 });          // sent again
  assert.deepEqual(s.misfitsAdd(1, [[0, "UK bass", "a10", 7, 9, "trance"]]), { stored: 0 });      // said again, now with a reason
  assert.deepEqual(s.misfitsAdd(1, [[0, "UK bass", "a10", 7, 5, null]]), { stored: 0 });          // the first one late: it takes nothing away
  s.misfitsAdd(2, [[0, "UK bass", "t11", 11, 8, null]]);
  assert.deepEqual(s.misfits(), [
    { fan: "a", scene: 3, name: "Dub techno", key: "a10", track: 7, at: 6, reason: "a house track" },
    { fan: "b", scene: 0, name: "UK bass", key: "t11", track: 11, at: 8, reason: null },
    { fan: "a", scene: 0, name: "UK bass", key: "a10", track: 7, at: 9, reason: "trance" }]);
  for (const bad of [[-1, "x", "a1", 1, 5, null], [1, "", "a1", 1, 5, null], [1, "x".repeat(201), "a1", 1, 5, null], [1, "x", "b1", 1, 5, null], [1, "x", "a1", 1.5, 5, null], [1, "x", "a1", 1, 0, null],
    [1, "x", "a1", 1, 1_900_000_000_000, null], [1, "x", "a1", 1, 5, ""], [1, "x", "a1", 1, 5, "y".repeat(301)], [1, "x", "a1", 1, 5, 4], [1, "x", "a1", 1, 5]])
    assert.throws(() => s.misfitsAdd(1, [bad]), (e) => e.status === 400, JSON.stringify(bad).slice(0, 60));
  assert.throws(() => s.misfitsAdd(1, "rows"), (e) => e.status === 400);
  assert.equal(s.deleteFan(1).misfits, 2); assert.equal(s.misfits().length, 1);
});

const list = (id, o = {}) => ({ id, name: `List ${id}`, createdAt: 100, lastAddedAt: 100, rank: null, deleted: false, ...o });
const track = (playlistId, trackId, o = {}) => ({ playlistId, trackId, bandId: 9, type: "t", tralbumId: trackId, title: `Song ${trackId}`, artist: "Artist", album: "Album", artId: 55, position: trackId, addedAt: 100, removed: false, ...o });

test("playlists: tracks added on two devices are all kept; the last name and positions received win", () => {
  const s = fresh(); s.addFan("a", 1);
  const phone = s.playlistsSync(1, { since: 0, playlists: [list("p1")], tracks: [track("p1", 1), track("p1", 2)] });
  assert.deepEqual([phone.playlists, phone.tracks], [[], []]);                      // nothing it did not send
  const laptop = s.playlistsSync(1, { since: 0, playlists: [list("p1", { name: "Road trip" })], tracks: [track("p1", 3), track("p1", 1, { position: 9 })] });
  assert.deepEqual(laptop.tracks.map((t) => t.trackId), [2]);                       // what the phone had and the laptop did not
  const all = s.playlistsSync(1, { since: 0, playlists: [], tracks: [] });
  assert.deepEqual(all.playlists.map((p) => [p.id, p.name]), [["p1", "Road trip"]]);
  assert.deepEqual(all.tracks.map((t) => [t.trackId, t.position]).sort(), [[1, 9], [2, 2], [3, 3]]);
  assert.deepEqual(s.playlistsSync(1, { since: all.seq, playlists: [], tracks: [] }), { seq: all.seq, playlists: [], tracks: [], more: false });
});

test("playlists: a removed track stays removed for a device that never touched it, and returns when added again later", () => {
  const s = fresh(); s.addFan("a", 1);
  s.playlistsSync(1, { since: 0, playlists: [list("p1")], tracks: [track("p1", 1), track("p1", 2)] });
  const stale = s.playlistsSync(1, { since: 0, playlists: [], tracks: [] }).seq;     // the laptop has both tracks
  s.playlistsSync(1, { since: stale, playlists: [], tracks: [track("p1", 2, { removed: true })] });   // the phone removes one
  const seen = s.playlistsSync(1, { since: stale, playlists: [], tracks: [] });      // the laptop sends nothing about it
  assert.deepEqual(seen.tracks.map((t) => [t.trackId, t.removed]), [[2, true]]);
  s.playlistsSync(1, { since: seen.seq, playlists: [], tracks: [track("p1", 2, { addedAt: 900 })] });   // added again
  assert.deepEqual(s.playlistsSync(1, { since: 0, playlists: [], tracks: [] }).tracks.filter((t) => !t.removed).map((t) => t.trackId).sort(), [1, 2]);
});

test("playlists: a deleted playlist stays deleted, whatever an older device still sends", () => {
  const s = fresh(); s.addFan("a", 1);
  s.playlistsSync(1, { since: 0, playlists: [list("p1")], tracks: [track("p1", 1)] });
  s.playlistsSync(1, { since: 0, playlists: [list("p1", { deleted: true })], tracks: [] });
  const stale = s.playlistsSync(1, { since: 0, playlists: [list("p1", { name: "Renamed on a stale phone" })], tracks: [track("p1", 5)] });
  assert.deepEqual(stale.playlists.map((p) => [p.id, p.deleted]), [["p1", true]]);     // what it sent was not taken, so it is told why
  const all = s.playlistsSync(1, { since: 0, playlists: [], tracks: [] });
  assert.deepEqual(all.playlists.map((p) => [p.id, p.deleted]), [["p1", true]]);
  assert.ok(!all.tracks.some((t) => t.trackId === 5));                              // a track for a deleted playlist is not taken
});

test("playlists: one fan's are never another's, and a bad body is refused whole", () => {
  const s = fresh(); s.addFan("a", 1); s.addFan("b", 2);
  s.playlistsSync(1, { since: 0, playlists: [list("p1")], tracks: [track("p1", 1)] });
  assert.deepEqual(s.playlistsSync(2, { since: 0, playlists: [], tracks: [] }).playlists, []);
  for (const bad of [{ since: 0, playlists: [list("")], tracks: [] }, { since: 0, playlists: [list("p1", { name: "x".repeat(201) })], tracks: [] }, { since: 0, playlists: [list("p1", { deleted: "no" })], tracks: [] },
    { since: 0, playlists: [], tracks: [track("p1", 0)] }, { since: 0, playlists: [], tracks: [track("p1", 1, { type: "x" })] }, { since: 0, playlists: [], tracks: [track("p1", 1, { title: 5 })] }, { since: -1, playlists: [], tracks: [] }, { since: 0, playlists: "x", tracks: [] },
    { since: 0, playlists: [list("p2"), list("p1", { name: 7 })], tracks: [] }])
    assert.throws(() => s.playlistsSync(1, bad), (e) => e.status === 400, JSON.stringify(bad).slice(0, 70));
  assert.deepEqual(s.playlistsSync(1, { since: 0, playlists: [], tracks: [] }).playlists.map((p) => p.id), ["p1"]);   // p2 of the last bad body was not stored
});

test("delete-fan removes the fan's hidden list, listens and playlists too", () => {
  const s = fresh(); s.addFan("a", 1);
  s.negativesSync(1, { add: [["item", "a10"]], remove: [] }); s.listensAdd(1, [["a10", 5, 1, "ended", null]]); s.playlistsSync(1, { since: 0, playlists: [list("p1")], tracks: [track("p1", 1)] });
  assert.deepEqual(s.deleteFan(1), { heard: 0, negatives: 1, listens: 1, actions: 0, misfits: 0, playlists: 1, tracks: 1 });
});

test("the ceilings count what is kept, not what was removed, so removing makes room again", () => {
  const s = new State(new DatabaseSync(":memory:"), { maxNegatives: 3, maxPlaylistRows: 3 }); s.addFan("a", 1);
  s.negativesSync(1, { add: [["item", "a1"], ["item", "a2"], ["item", "a3"]], remove: [] });
  assert.throws(() => s.negativesSync(1, { add: [["item", "a4"]], remove: [] }), (e) => e.status === 413);
  s.negativesSync(1, { add: [], remove: [["item", "a1"], ["item", "a2"], ["item", "a3"]] });
  assert.deepEqual(s.negativesSync(1, { add: [["item", "a4"], ["item", "a5"], ["item", "a6"]], remove: [] }).set.length, 3);
  s.playlistsSync(1, { since: 0, playlists: [list("p1")], tracks: [track("p1", 1), track("p1", 2)] });
  assert.throws(() => s.playlistsSync(1, { since: 0, playlists: [], tracks: [track("p1", 3)] }), (e) => e.status === 413);
  s.playlistsSync(1, { since: 0, playlists: [], tracks: [track("p1", 1, { removed: true })] });
  s.playlistsSync(1, { since: 0, playlists: [], tracks: [track("p1", 3)] });
});

test("a list's name is a short lowercase code, so a title cannot ride in as one; a body takes two thousand tracks at most", () => {
  const s = fresh(() => 1_800_000_000_000); s.addFan("a", 1);
  for (const origin of ["feed", "albums@014", "local@1", "newtome@014"]) assert.equal(s.listensAdd(1, [["a1", origin.length, 1, "ended", origin]]).stored, 1);
  // 027 AC-21: Like this's six codes, an engine and an order each, pass as any list's code does.
  for (const n of [1, 2, 3, 4, 5, 6]) assert.equal(s.listensAdd(1, [["a1", 100 + n, 1, "ended", `like@027.${n}`]]).stored, 1);
  for (const origin of ["Untrue", "two words", "albums@", "feed@abc", "x".repeat(17)]) assert.throws(() => s.listensAdd(1, [["a1", 5, 1, "ended", origin]]), (e) => e.status === 400, origin);
  assert.throws(() => s.playlistsSync(1, { since: 0, playlists: [list("p1")], tracks: Array.from({ length: 2_001 }, (_, i) => track("p1", i + 1)) }), (e) => e.status === 400);
});

test("the phone's bodies (tests/fixtures/phone-wire.json) are taken, and the answer is the one the phone reads", () => {
  const fx = JSON.parse(fs.readFileSync(new URL("../tests/fixtures/phone-wire.json", import.meta.url), "utf8"));
  const s = fresh(() => 1_800_000_000_000); s.addFan("a", 1);
  s.playlistsSync(1, fx.playlists.body);
  assert.deepEqual(s.playlistsSync(1, { since: 0, playlists: [], tracks: [] }), fx.playlists.answer);
  assert.deepEqual(s.misfitsAdd(1, fx.misfits.body.rows), { stored: fx.misfits.body.rows.length });
  assert.deepEqual(s.listensAdd(1, fx.listens.body.rows), { stored: fx.listens.body.rows.length });
});

test("021: the phone's Not for me body and a play with its list (phone-wire.json) are taken, and the answer is the one the phone reads", () => {
  const fx = JSON.parse(fs.readFileSync(new URL("../tests/fixtures/phone-wire.json", import.meta.url), "utf8"));
  const s = fresh(() => 1_800_000_000_000); s.addFan("a", 1);
  s.negativesSync(1, { add: [["item", "a200"]], remove: [] });   // another device hid it; the phone's body restores it
  assert.deepEqual(s.negativesSync(1, fx.negatives.body), fx.negatives.answer);
  assert.deepEqual(Object.keys(fx.negatives.body).sort(), ["add", "remove", "since"]);
  assert.deepEqual(s.listensAdd(1, fx.listensFromList.body.rows), { stored: 1 });
  assert.equal(fx.listensFromList.body.rows[0][4], "local@1");
});
