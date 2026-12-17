// Spec 038 slice A: the server's switchboard for remote control. Run: node --test server/remote.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { Archive } from "./archive.mjs";
import { State } from "./state.mjs";
import { createApp } from "./main.mjs";
import { Remote } from "./remote.mjs";

const MIN = 60_000;
const T0 = Date.UTC(2026, 11, 16, 12);
const KEY = "k".repeat(43);

// ---- the switchboard alone, on a fake clock ----
function rig() {
  const clock = { t: T0 }; const valid = { ok: true };
  const r = new Remote({ now: () => clock.t, valid: () => valid.ok });
  const conn = (fan, name) => { const c = { fan, device: name, name, token: "x", got: [], closed: false, send: (e) => c.got.push(e), close: () => { c.closed = true; } }; r.live(c); return c; };
  const post = (fan, name, body) => r.state(fan, name, name, body);
  const press = (fan, name, body) => r.press(fan, name, name, body);
  const adv = (ms) => { clock.t += ms; r.tick(clock.t); };
  return { r, clock, valid, conn, post, press, adv };
}
const ref = (n) => ({ bandId: 1, type: "a", tralbumId: n, trackId: n, title: `Song ${n}` });
const play = (o = {}) => ({ claim: true, v: 1, queue: [ref(1), ref(2)], index: 0, positionMs: 0, sounding: true, starting: false, durationMs: 1000, note: "", ...o });
const status = (f) => { try { f(); } catch (e) { return e.status; } return 200; };
const last = (c) => c.got.findLast((e) => e.event === "state");

test("A1: the second claim takes the role and the first device gets lost", () => {
  const { conn, post } = rig(); const a = conn(1, "Pixel"), b = conn(1, "Mac");
  post(1, "Pixel", play());
  assert.equal(last(b).player.name, "Pixel");
  assert.equal(a.got.some((e) => e.event === "state" && e.player?.name === "Pixel"), false, "the player is not sent its own state");
  post(1, "Mac", play({ v: 5 }));
  assert.deepEqual(a.got.filter((e) => e.event === "lost").map((e) => e.to), ["Mac"]);
  assert.equal(last(a).player.name, "Mac");
  assert.equal(b.got.some((e) => e.event === "lost"), false);
});

test("A1: a pause of ten minutes ends the role, nine minutes fifty-nine does not", () => {
  const { conn, post, adv } = rig(); conn(1, "Pixel"); const b = conn(1, "Mac");
  post(1, "Pixel", play());
  post(1, "Pixel", play({ claim: false, sounding: false }));
  adv(9 * MIN + 59_000);
  assert.equal(last(b).player.name, "Pixel"); assert.notEqual(last(b).quiet, true);
  adv(1000);
  assert.equal(last(b).player, null); assert.equal(last(b).was, "Pixel");
});

test("A1: a post from a device that is not the player is 409, and with no player it takes the role only when it sounds", () => {
  const { conn, post, r } = rig(); const a = conn(1, "A"); const b = conn(1, "B");
  assert.equal(post(1, "B", play({ claim: false, sounding: false })).ok, true);
  assert.equal(r.fans.get(1)?.player ?? null, null, "paused and unasked: ignored");
  assert.equal(a.got.some((e) => e.player), false);
  assert.equal(post(1, "B", play({ claim: false })).ok, true);
  assert.equal(last(a).player.name, "B");
  assert.equal(post(1, "A", play({ claim: false })).conflict.player, "B");
  assert.equal(last(b).event === "state" && last(b).player?.name, undefined, "the player hears nothing of the refused post");
});

test("A1: state goes to every device but the player, its queue once a v, and a late device gets it first", () => {
  const { conn, post } = rig(); conn(1, "P"); const b = conn(1, "B");
  post(1, "P", play());
  assert.equal(last(b).queue.length, 2);
  post(1, "P", play({ claim: false, positionMs: 500, queue: undefined }));
  assert.equal(last(b).queue, undefined); assert.equal(last(b).positionMs, 500);
  post(1, "P", play({ claim: false, v: 2, queue: [ref(3)] }));
  assert.equal(last(b).queue.length, 1); assert.equal(last(b).v, 2);
  const c = conn(1, "C");
  assert.equal(c.got[0].event, "state"); assert.equal(c.got[0].queue.length, 1);
  assert.equal(c.got[0].ageMs, 0);
});

test("A1: another fan's devices hear nothing", () => {
  const { conn, post, press } = rig(); conn(1, "P"); const x = conn(2, "X"); const y = conn(2, "Y");
  post(1, "P", play());
  assert.deepEqual(x.got.map((e) => e.event), ["state"]); assert.equal(x.got[0].player, null);
  assert.equal(status(() => press(2, "X", { id: "i", press: "pause" })), 409, "no player of its own");
  post(2, "X", play({ queue: [ref(8)] }));
  assert.equal(last(y).queue[0].trackId, 8); assert.equal(last(y).player.name, "X");
});

test("A1: fresh while the process is under a minute old and there is no player; the record goes with the last connection", () => {
  const { conn, adv, r } = rig(); const a = conn(1, "A");
  assert.deepEqual([a.got[0].player, a.got[0].fresh], [null, true]);
  adv(60_000); const b = conn(1, "B");
  assert.equal(b.got[0].fresh, undefined);
  r.drop(a); assert.equal(r.fans.size, 1); r.drop(b); assert.equal(r.fans.size, 0);
});

test("A4: a player that sounds and is watched is quiet at fifteen seconds, back at its next post, over after a quiet minute", () => {
  const { conn, post, adv } = rig(); conn(1, "A"); const b = conn(1, "B");
  post(1, "A", play());
  adv(14_999); assert.notEqual(last(b).quiet, true);
  adv(1); assert.equal(last(b).quiet, true); assert.equal(last(b).player.name, "A");
  post(1, "A", play({ claim: false })); assert.notEqual(last(b).quiet, true);
  adv(15_000); assert.equal(last(b).quiet, true);
  adv(59_999); assert.equal(last(b).player.name, "A");
  adv(1); assert.equal(last(b).player, null); assert.equal(last(b).was, "A");
  assert.equal(post(1, "A", play({ claim: false })).ok, true); assert.equal(last(b).player.name, "A", "a sounding player that comes back claims by its next post");
});

test("A4: a sounding player nobody watches is not quiet, and a remote that arrives later does not find it so", () => {
  const { conn, post, adv } = rig(); const a = conn(1, "A");
  post(1, "A", play()); adv(5 * MIN);
  assert.equal(a.got.filter((e) => e.quiet).length, 0);
  const b = conn(1, "B"); adv(14_000); assert.notEqual(last(b).quiet, true);
});

test("A4: a paused player with its connection open is never quiet by time alone; without the connection it is at fifteen seconds", () => {
  const { conn, post, adv, r } = rig(); const a = conn(1, "A"); const b = conn(1, "B");
  post(1, "A", play({ sounding: false }));
  adv(9 * MIN); assert.notEqual(last(b).quiet, true);
  r.drop(a); adv(14_999); assert.notEqual(last(b).quiet, true);
  adv(1); assert.equal(last(b).quiet, true);
});

test("A4: a press not answered in five seconds makes even a paused player quiet; a did answers it", () => {
  const { conn, post, press, adv } = rig(); conn(1, "A"); const b = conn(1, "B");
  post(1, "A", play({ sounding: false }));
  press(1, "B", { id: "p1", press: "pause" }); adv(4_999); assert.notEqual(last(b).quiet, true);
  adv(1); assert.equal(last(b).quiet, true);
  post(1, "A", play({ claim: false, sounding: false })); assert.notEqual(last(b).quiet, true);
  press(1, "B", { id: "p2", press: "pause" });
  post(1, "A", play({ claim: false, sounding: false, did: "p2" })); assert.equal(last(b).did, "p2");
  adv(10_000); assert.notEqual(last(b).quiet, true);
});

test("A4: end ends the role, from the player only", () => {
  const { conn, post, r } = rig(); conn(1, "A"); const b = conn(1, "B");
  post(1, "A", play());
  post(1, "B", { end: true }); assert.equal(last(b).player.name, "A");
  post(1, "A", { end: true }); assert.equal(last(b).player, null); assert.equal(last(b).was, "A");
  assert.equal(r.fans.get(1).player, null);
});

test("A4: one yield a fan at a time; over at a claim, at a refused did, or after six seconds; its extras go to the one that pressed", () => {
  const { conn, post, press } = rig(); conn(1, "P"); const m = conn(1, "Mac"); const t = conn(1, "Tab");
  post(1, "P", play());
  assert.deepEqual(press(1, "Mac", { id: "y1", press: "yield" }), { ok: true });
  assert.equal(status(() => press(1, "Tab", { id: "y2", press: "yield" })), 409);
  post(1, "P", play({ claim: false, sounding: false, did: "y1", plays: 1, playedS: 42, heard: true }));
  assert.deepEqual([last(m).plays, last(m).playedS, last(m).heard, last(m).did], [1, 42, true, "y1"]);
  assert.deepEqual([last(t).plays, last(t).playedS, last(t).heard, last(t).did], [undefined, undefined, undefined, "y1"]);
  assert.equal(status(() => press(1, "Tab", { id: "y3", press: "yield" })), 409, "a did that took it does not end it: the claim does");
  post(1, "Mac", play({ v: 7 }));
  assert.equal(status(() => press(1, "Tab", { id: "y4", press: "yield" })), 200, "the claim ended it");
  // refused
  const q = rig(); q.conn(1, "P"); q.conn(1, "R");
  q.post(1, "P", play()); q.press(1, "R", { id: "a", press: "yield" });
  q.post(1, "P", play({ claim: false, did: "a", no: true })); assert.equal(last(q.r.fans.get(1).conns.get("R")).no, true);
  assert.equal(status(() => q.press(1, "R", { id: "b", press: "yield" })), 200);
  // time
  const s = rig(); s.conn(1, "P"); s.conn(1, "R");
  s.post(1, "P", play()); s.press(1, "R", { id: "a", press: "yield" }); s.adv(5_999);
  assert.equal(status(() => s.press(1, "R", { id: "b", press: "yield" })), 409);
  s.adv(1); assert.equal(status(() => s.press(1, "R", { id: "c", press: "yield" })), 200);
});

test("A2: a device that connects again over its old connection stays on the fan's record, alone and with no player", () => {
  const { r, conn, post } = rig(); const old = conn(1, "Mac"); const again = conn(1, "Mac");
  assert.equal(old.closed, true); assert.equal(r.total, 1);
  conn(1, "Pixel"); post(1, "Pixel", play());
  assert.equal(last(again).player?.name, "Pixel", "the new connection hears the player");
  r.drop(again); assert.equal(r.total, 1);
});

test("A1: a pause after an hour of one long mix still has its ten minutes", () => {
  const { conn, post, adv } = rig(); conn(1, "Pixel");
  post(1, "Pixel", play()); adv(60 * MIN); post(1, "Pixel", play({ claim: false, sounding: false }));
  const b = conn(1, "Mac"); adv(9 * MIN);
  assert.equal(last(b).player?.name, "Pixel");
  adv(MIN); assert.equal(last(b).player, null);
});

test("A2: the seventh device closes the oldest that is not the player", () => {
  const { conn, post } = rig(); const p = conn(1, "P"); post(1, "P", play());
  const b = conn(1, "B"); for (const n of ["C", "D", "E", "F", "G"]) conn(1, n);
  assert.equal(p.closed, false); assert.equal(b.closed, true);
});

test("A4: a player whose stream dropped but that still posts is there", () => {
  const { r, conn, post, adv } = rig(); const p = conn(1, "P"); const b = conn(1, "B"); post(1, "P", play()); r.drop(p);
  for (let i = 0; i < 3; i++) { adv(10_000); post(1, "P", play({ claim: false, queue: undefined })); r.tick(); }
  assert.equal(b.got.some((e) => e.quiet), false);
});

test("A1: the player's own device is told it is the one, since two devices may share a name", () => {
  const { conn, post } = rig(); conn(1, "P"); post(1, "P", play());
  assert.equal(last(conn(1, "P")).you, true); assert.equal(last(conn(1, "B")).you, undefined);
});

test("A3: a move's own from does not take the place of the sender's name", () => {
  const { conn, post, press } = rig(); const p = conn(1, "P"); conn(1, "Mac"); post(1, "P", play());
  press(1, "Mac", { id: "m", press: "move", v: 1, from: 0, to: 1 });
  const e = p.got.find((x) => x.event === "press");
  assert.equal(e.who, "Mac"); assert.equal(e.from, 0); assert.equal(e.to, 1);
});

test("A1: the source line goes with the queue, and an answer carries the server's clock", () => {
  const { conn, post, clock } = rig(); conn(1, "P"); const b = conn(1, "B");
  assert.deepEqual(post(1, "P", play({ source: "Playing from Dub techno" })), { ok: true, now: clock.t });
  assert.equal(last(b).source, "Playing from Dub techno");
  post(1, "P", play({ claim: false, queue: undefined })); assert.equal(last(b).source, undefined);
  assert.equal(last(conn(1, "C")).source, "Playing from Dub techno");
  post(1, "P", play({ v: 2, queue: [{ ...ref(1), title: "x".repeat(299) + "\u{1F3B5}" }], source: "y".repeat(400) }));
  assert.equal(last(b).source.length, 300); assert.ok(last(b).queue[0].title.isWellFormed(), "words are cut, never in the middle of a character");
});

test("A1: a device told it is not the player gets the player's state whole", () => {
  const { conn, post, clock } = rig(); conn(1, "P"); const b = conn(1, "B"); post(1, "P", play()); const n = b.got.length;
  assert.deepEqual(post(1, "B", play({ claim: false })), { conflict: { player: "P", now: clock.t } });
  assert.equal(b.got.length, n + 1); assert.equal(last(b).queue.length, 2);
});

test("A2: a token lookup that fails keeps the connection, tries again a second later, and stops no other fan's clock", () => {
  const { r, conn, adv, clock } = rig(); const a = conn(1, "A"); conn(2, "B"); const c = conn(2, "C");
  let fail = true; let asked = 0; r.valid = (x) => { if (x === a) { asked++; if (fail) throw new Error("busy"); return false; } return true; };
  adv(30_000); assert.equal(a.closed, false); assert.equal(asked, 1);
  assert.equal(c.got.at(-1).event, "beat"); assert.equal(c.got.at(-1).now, clock.t, "the other fan's beat still went");
  fail = false; adv(1000); assert.equal(asked, 2); assert.equal(a.closed, true);
});

test("A1: beats come every 25 s with two devices on, every 4 minutes with one", () => {
  const { conn, adv } = rig(); const a = conn(1, "A");
  adv(25_000); assert.equal(a.got.filter((e) => e.event === "beat").length, 0);
  adv(4 * MIN - 25_000); assert.equal(a.got.filter((e) => e.event === "beat").length, 1);
  const b = conn(1, "B"); adv(24_999); assert.equal(b.got.filter((e) => e.event === "beat").length, 0);
  adv(1); assert.equal(b.got.filter((e) => e.event === "beat").length, 1);
});

test("A2: connections: six a fan with the oldest going, one device one connection, 200 in all", () => {
  const { conn, r } = rig(); const cs = ["a", "b", "c", "d", "e", "f"].map((n) => conn(1, n));
  conn(1, "g"); assert.deepEqual(cs.map((c) => c.closed), [true, false, false, false, false, false]);
  const dup = conn(1, "b"); assert.equal(cs[1].closed, true); assert.equal(dup.closed, false);
  for (let f = 10; f < 45; f++) for (const n of "abcdef") r.live({ fan: f, device: n, name: n, token: "x", send() {}, close() {} });
  assert.equal(r.canOpen(99, "z"), false); assert.equal(r.canOpen(10, "a"), true);
});

test("A2: a connection that no longer opens its fan is closed at the next check, thirty seconds on; and at fourteen minutes", () => {
  const { conn, adv, valid } = rig(); const a = conn(1, "A");
  valid.ok = false; adv(29_999); assert.equal(a.closed, false);
  adv(1); assert.equal(a.closed, true);
  valid.ok = true; const b = conn(1, "B"); adv(14 * MIN - 1); assert.equal(b.closed, false);
  adv(1); assert.equal(b.closed, true);
});

const BAD_PRESSES = {
  "an unknown press": { id: "i", press: "explode" }, "no id": { press: "pause" }, "a float id of a seek": { id: "i", press: "seek", ms: 1.5 },
  "a negative seek": { id: "i", press: "seek", ms: -1 }, "a step of two": { id: "i", press: "albumStep", by: 2 },
  "a jump with no v": { id: "i", press: "jump", at: 1 }, "a move with no to": { id: "i", press: "move", v: 1, from: 0 },
  "no refs": { id: "i", press: "album", refs: [], source: "x" }, "a ref of type x": { id: "i", press: "add", refs: [{ ...ref(1), type: "x" }], next: true },
  "a string band": { id: "i", press: "add", refs: [{ ...ref(1), bandId: "1" }] }, "an unsafe id": { id: "i", press: "add", refs: [{ ...ref(1), trackId: 2 ** 60 }] },
  "a scene of -2": { id: "i", press: "add", refs: [{ ...ref(1), scene: -2 }] },
  "a pick of -2": { id: "i", press: "add", refs: [{ ...ref(1), pick: -2 }] }, "lead as text": { id: "i", press: "add", refs: [{ ...ref(1), lead: "yes" }] },
  "a start with no items": { id: "i", press: "start", queue: { source: "s", items: [], index: 0, positionMs: 0 } },
  "a start index outside": { id: "i", press: "start", queue: { source: "s", items: [ref(1)], index: 1, positionMs: 0 } },
};
test("A3: every wrong press is refused whole with 400", () => {
  const { conn, post, press } = rig(); conn(1, "P"); const p = conn(1, "R");
  post(1, "P", play());
  for (const [what, body] of Object.entries(BAD_PRESSES)) assert.equal(status(() => press(1, "R", body)), 400, what);
  assert.equal(p.got.filter((e) => e.event === "press").length, 0);
});

const BAD_STATES = {
  "an index outside the queue": play({ claim: false, index: 2 }), "sounding as text": play({ claim: false, sounding: "yes" }), "a negative position": play({ claim: false, positionMs: -1 }),
  "a bad ref": play({ claim: false, queue: [{ ...ref(1), type: "z" }] }), "no v": play({ claim: false, v: undefined }),
  "a fractional duration": play({ claim: false, durationMs: 0.5 }),
};
test("A3: every wrong state post is refused whole with 400, and changes nothing", () => {
  const { conn, post } = rig(); conn(1, "P"); const b = conn(1, "B");
  post(1, "P", play()); const before = b.got.length;
  for (const [what, body] of Object.entries(BAD_STATES)) assert.equal(status(() => post(1, "P", body)), 400, what);
  assert.equal(b.got.length, before);
});

// ---- the real server, real sockets ----
const dev = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const parse = (raw) => raw.split("\n\n").slice(0, -1).filter((x) => x.startsWith("data: ")).map((x) => JSON.parse(x.slice(6)));
async function until(f, what, ms = 3000) { const end = Date.now() + ms; while (!f()) { if (Date.now() > end) assert.fail(`timed out: ${what}`); await new Promise((r) => setTimeout(r, 5)); } }

async function serve(t) {
  const clock = { t: T0 }; const lines = [];
  const state = new State(new DatabaseSync(":memory:"), { now: () => clock.t });
  const remote = new Remote({ now: () => clock.t, valid: (c) => state.fanOf(c.token) === c.fan });
  const server = http.createServer(createApp({ archive: new Archive(new DatabaseSync(":memory:")), state, uploadKey: KEY, log: (l) => lines.push(l), now: () => clock.t, remote }));
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const open = []; t.after(() => new Promise((r) => { for (const c of open) c.res.destroy(); server.closeAllConnections(); server.close(r); }));
  const port = server.address().port; const tokens = { 1: state.addFan("one", 1), 2: state.addFan("two", 2) };
  /** A held connection, read as a stream. */
  const live = (fan, n, { name = "Pixel 9", pause = false, token = tokens[fan], device = dev(n) } = {}) => new Promise((resolve, reject) => {
    const r = http.request({ port, host: "127.0.0.1", path: "/remote/live", agent: false, headers: { Authorization: `Bearer ${token}`, "X-Device": device, "X-Device-Name": name } }, (res) => {
      const c = { res, raw: "", status: res.statusCode, headers: res.headers, ended: false, get events() { return parse(this.raw); } };
      res.setEncoding("utf8"); if (pause) res.pause(); else res.on("data", (d) => { c.raw += d; });
      res.on("close", () => { c.ended = true; }); res.on("end", () => { c.ended = true; }); res.on("error", () => { c.ended = true; });
      open.push(c); resolve(c);
    }); r.on("error", reject); r.end();
  });
  const call = (path, fan, n, body, { name = "Pixel 9", device = dev(n) } = {}) => fetch(`http://127.0.0.1:${port}${path}`, { method: "POST", headers: { Authorization: `Bearer ${tokens[fan]}`, "X-Device": device, "X-Device-Name": name, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return { clock, lines, state, remote, tokens, live, call, port };
}

test("A2: two devices of one fan and one of another: a post reaches the second and never the other fan's; the head is an event stream", async (t) => {
  const s = await serve(t);
  const a = await s.live(1, 1, { name: "Pixel 9" }), b = await s.live(1, 2, { name: "Mac" }), x = await s.live(2, 3, { name: "iPhone" });
  assert.equal(a.status, 200); assert.equal(a.headers["content-type"], "text/event-stream"); assert.equal(a.headers["cache-control"], "no-store");
  assert.equal(a.headers["x-content-type-options"], "nosniff"); assert.equal(a.headers["x-accel-buffering"], "no");
  await until(() => [a, b, x].every((c) => c.events.length >= 1), "the first state on each");
  assert.deepEqual(b.events[0], { event: "state", now: T0, player: null, fresh: true });
  assert.equal((await s.call("/remote/state", 1, 1, play())).status, 200);
  await until(() => b.events.length >= 2, "state to the second device");
  assert.equal(b.events[1].player.name, "Pixel 9"); assert.equal(b.events[1].queue.length, 2);
  assert.equal((await s.call("/remote/state", 2, 3, play({ queue: [ref(9)] }))).status, 200);   // the other fan's own post: by the time it shows, ours would have
  await until(() => x.events.length >= 2, "the other fan's own state");
  assert.deepEqual(x.events.map((e) => e.event), ["state", "watched"], "its own claim and nothing of fan one's");
  assert.equal(x.events[0].player, null); assert.equal(x.raw.includes("Pixel 9"), false);
});

test("A2: a seventh connection closes the first", async (t) => {
  const s = await serve(t); const cs = [];
  for (let n = 1; n <= 7; n++) cs.push(await s.live(1, n));
  await until(() => cs[0].ended, "the first closed");
  assert.deepEqual(cs.slice(1).map((c) => c.ended), [false, false, false, false, false, false]);
  const bad = await s.live(1, 9, { device: "nope" }); assert.equal(bad.status, 400);
  const nameless = await s.live(1, 9, { name: "" }); assert.equal(nameless.status, 400);
  const wrong = await s.live(1, 9, { name: "Pié" }).catch(() => ({ status: 400 })); assert.equal(wrong.status, 400);
});

test("A2: a replaced token's connection is closed at the next check, and every one at fourteen minutes", async (t) => {
  const s = await serve(t);
  const a = await s.live(1, 1), b = await s.live(2, 2);
  await until(() => a.events.length && b.events.length, "open");
  s.state.replaceToken(1); s.clock.t += 30_000; s.remote.tick(s.clock.t);
  await until(() => a.ended, "the replaced token's connection closed"); assert.equal(b.ended, false);
  s.clock.t += 14 * MIN; s.remote.tick(s.clock.t);
  await until(() => b.ended, "the fourteen minutes' end");
});

test("A2: a client that does not read is closed once four megabytes are waiting", async (t) => {
  const s = await serve(t);
  const p = await s.live(1, 1), slow = await s.live(1, 2, { pause: true }); const big = (n) => Array.from({ length: 5000 }, (_, i) => ({ ...ref(n * 10_000 + i), title: "t".repeat(280) }));
  await s.call("/remote/state", 1, 1, play({ queue: big(0) }));
  for (let n = 1; n < 40 && !slow.ended; n++) { await s.call("/remote/state", 1, 1, play({ claim: false, v: n + 1, queue: big(n) })); await new Promise((r) => setTimeout(r, 20)); }
  slow.res.resume(); await until(() => slow.ended, "the reader that did not read is closed");
  assert.equal(p.ended, false);
});

test("A3: a ref with a url arrives without it, an unknown press is 400, no player is 409 and nothing is kept for later", async (t) => {
  const s = await serve(t);
  const p = await s.live(1, 1), r = await s.live(1, 2, { name: "Mac" });
  const item = { ...ref(9), url: "https://stream.example/x.mp3", cookie: "secret", artist: "Band", lead: true, scene: 4, pick: -1, how: "fit" };
  const start = { id: "s1", press: "start", queue: { source: "Radio", items: [item], index: 0, positionMs: 12 } };
  assert.equal((await s.call("/remote/press", 1, 2, start, { name: "Mac" })).status, 409, "no player");
  assert.equal((await s.call("/remote/state", 1, 1, play())).status, 200);
  assert.equal((await s.call("/remote/press", 1, 2, { id: "x", press: "explode" })).status, 400);
  await until(() => p.events.length >= 2, "watched");
  assert.equal(p.events.some((e) => e.event === "press"), false, "the first press was not kept");
  assert.equal((await s.call("/remote/press", 1, 2, start, { name: "Mac" })).status, 200);
  await until(() => p.events.some((e) => e.event === "press"), "the press");
  const got = p.events.filter((e) => e.event === "press");
  assert.equal(got.length, 1);
  assert.deepEqual(got[0], { event: "press", now: T0, id: "s1", who: "Mac", press: "start", queue: { source: "Radio", index: 0, positionMs: 12, items: [
    { bandId: 1, type: "a", tralbumId: 9, trackId: 9, title: "Song 9", artist: "Band", artId: 0, album: "", lead: true, albumId: 0, queued: false, origin: "", scene: 4, sceneName: "", pick: -1, how: "fit", guest: false }] } });
  assert.equal(r.events.some((e) => e.event === "press"), false);
});

test("A3: a state post carries the queue's refs rebuilt, and did and no pass on", async (t) => {
  const s = await serve(t);
  const p = await s.live(1, 1), r = await s.live(1, 2, { name: "Mac" });
  await s.call("/remote/state", 1, 1, play({ queue: [{ ...ref(1), url: "https://x" , token: "t" }] }));
  await until(() => r.events.length >= 2, "state");
  assert.equal("url" in r.events[1].queue[0], false); assert.equal("token" in r.events[1].queue[0], false);
  await s.call("/remote/press", 1, 2, { id: "n1", press: "remove", v: 1, at: 0 }, { name: "Mac" });
  await until(() => p.events.some((e) => e.press === "remove"), "the press");
  await s.call("/remote/state", 1, 1, play({ claim: false, did: "n1", no: true }));
  await until(() => r.events.length >= 3, "the refusal");
  assert.equal(r.events[2].did, "n1"); assert.equal(r.events[2].no, true);
});

test("A5: sixty presses leave the syncs' sixty whole; the 121st press and the 241st state are 429", async (t) => {
  const s = await serve(t);
  await s.live(1, 1); await s.live(1, 2, { name: "Mac" });
  await s.call("/remote/state", 1, 1, play());
  for (let i = 0; i < 60; i++) assert.equal((await s.call("/remote/press", 1, 2, { id: `p${i}`, press: "pause" }, { name: "Mac" })).status, 200);
  for (let i = 0; i < 60; i++) assert.equal((await fetch(`http://127.0.0.1:${s.port}/sync/listens`, { method: "POST", headers: { Authorization: `Bearer ${s.tokens[1]}`, "Content-Type": "application/json" }, body: JSON.stringify({ rows: [] }) })).status, 200, `sync ${i}`);
  for (let i = 60; i < 120; i++) await s.call("/remote/press", 1, 2, { id: `p${i}`, press: "pause" }, { name: "Mac" });
  assert.equal((await s.call("/remote/press", 1, 2, { id: "last", press: "pause" }, { name: "Mac" })).status, 429);
  const cut = await fetch(`http://127.0.0.1:${s.port}/remote/press`, { method: "POST", headers: { Authorization: `Bearer ${s.tokens[1]}`, "Content-Type": "application/json" }, body: "{" });
  assert.equal(cut.status, 429, "refused before its body is read");
  for (let n = 1; n < 239; n++) await s.call("/remote/state", 1, 1, play({ claim: false }));
  assert.equal((await s.call("/remote/state", 1, 1, play({ claim: false }))).status, 200);
  assert.equal((await s.call("/remote/state", 1, 1, play({ claim: false }))).status, 429);
});

test("A5: no log line holds a title, a name, a device id or a track id; a state without a queue writes none", async (t) => {
  const s = await serve(t);
  const NAME = "Zebulon Phone Nine"; const TITLE = "Secret Song Title"; const ID = 7771234;
  const a = await s.live(1, 1, { name: NAME }), b = await s.live(1, 2, { name: "Other Machine" });
  const q = [{ bandId: 55501, type: "t", tralbumId: ID, trackId: ID + 1, title: TITLE, artist: "Hidden Artist", album: "Hidden Album", sceneName: "Hidden Radio" }];
  assert.equal((await s.call("/remote/state", 1, 1, play({ queue: q }), { name: NAME })).status, 200);
  const mark = s.lines.length;
  assert.equal((await s.call("/remote/state", 1, 1, play({ claim: false, queue: undefined, note: TITLE }), { name: NAME })).status, 200);
  assert.equal(s.lines.length, mark, "a state post that carried no queue and succeeded writes no line");
  await until(() => b.events.length >= 3, "events");
  assert.equal((await s.call("/remote/press", 1, 2, { id: "p", press: "start", queue: { source: "Hidden Radio", items: q, index: 0, positionMs: 0 } }, { name: "Other Machine" })).status, 200);
  assert.equal((await s.call("/remote/press", 1, 2, { id: "q", press: "pause" }, { name: "Other Machine" })).status, 200);
  assert.equal((await s.call("/remote/state", 2, 5, play({ claim: false }), { name: NAME })).status, 200);   // fan two, not claimed: ignored? sounding with no player claims
  assert.equal((await s.call("/remote/state", 1, 3, play({ claim: false }), { name: "Third" })).status, 409);
  a.res.destroy(); await until(() => s.lines.some((l) => l.startsWith("GET /remote/live")), "the live line at its close");
  const all = s.lines.join("\n");
  for (const secret of [NAME, "Other Machine", "Third", TITLE, "Hidden", String(ID), "55501", dev(1), dev(2), dev(3)]) assert.equal(all.includes(secret), false, secret);
  assert.ok(s.lines.includes("POST /remote/state 200 " + "fan=1 rows=1") || s.lines.some((l) => /^POST \/remote\/state 200 \d+ms fan=1 rows=1$/.test(l)), s.lines.join("|"));
  assert.ok(s.lines.some((l) => /^POST \/remote\/press 200 \d+ms fan=1 press=start rows=1$/.test(l)), s.lines.join("|"));
  assert.ok(s.lines.some((l) => /^POST \/remote\/press 200 \d+ms fan=1 press=pause$/.test(l)));
  assert.ok(s.lines.some((l) => /^GET \/remote\/live 200 \d+ms fan=1 devices=1$/.test(l)));
});

// ---- the captured sequence the phones parse ----
const FIXTURES = new URL("./__fixtures__/", import.meta.url);
async function scenario(t) {
  const s = await serve(t); const name = { p: "Pixel 9", r: "Mac" };
  const q = [{ bandId: 1111, type: "a", tralbumId: 2222, trackId: 3333, title: "Lantern Hours", artist: "The Quiet Ferry", artId: 4444, album: "Salt Marsh", lead: true, origin: "fy", scene: 12, sceneName: "Dub techno", pick: 3333, how: "fit" },
    { bandId: 1111, type: "a", tralbumId: 2222, trackId: 3334, title: "Tide Table", artist: "The Quiet Ferry", artId: 4444, album: "Salt Marsh", albumId: 2222 }];
  const p = await s.live(1, 1, { name: name.p });
  await until(() => p.events.length >= 1, "player's first state");
  await s.call("/remote/state", 1, 1, { claim: true, v: 1, queue: q, index: 0, positionMs: 41_000, sounding: true, starting: false, durationMs: 215_000, note: "" }, { name: name.p });
  await until(() => p.events.length >= 2, "watched false");
  const r = await s.live(1, 2, { name: name.r });
  await until(() => r.events.length >= 1 && p.events.length >= 3, "the remote's first state and watched true");
  await s.call("/remote/press", 1, 2, { id: "7f3a0b1c-0000-4000-8000-000000000001", press: "pause" }, { name: name.r });
  await until(() => p.events.length >= 4, "the press");
  await s.call("/remote/state", 1, 1, { v: 1, index: 0, positionMs: 41_500, sounding: false, starting: false, durationMs: 215_000, note: "", did: "7f3a0b1c-0000-4000-8000-000000000001" }, { name: name.p });
  await until(() => r.events.length >= 2, "the paused state");
  return { remote: r.raw, player: p.raw };
}
const shape = (v) => Array.isArray(v) ? v.length ? [shape(v[0])] : [] : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, shape(v[k])])) : v === null ? "null" : typeof v;
test("A2: the server still produces events of the captured shapes (server/__fixtures__/remote-live.txt, remote-player.txt)", async (t) => {
  const got = await scenario(t);
  if (process.env.BP_REGEN_REMOTE) { fs.writeFileSync(new URL("remote-live.txt", FIXTURES), got.remote); fs.writeFileSync(new URL("remote-player.txt", FIXTURES), got.player); }
  for (const [side, file] of [["remote", "remote-live.txt"], ["player", "remote-player.txt"]]) {
    const want = parse(fs.readFileSync(new URL(file, FIXTURES), "utf8")), have = parse(got[side]);
    assert.ok(want.length >= 2, file);
    assert.deepEqual(have.map(shape), want.map(shape), file);
    assert.deepEqual(have.map((e) => e.event), want.map((e) => e.event), file);
  }
  assert.deepEqual(parse(got.remote).map((e) => e.event), ["state", "state"]);
  assert.deepEqual(parse(got.player).map((e) => e.event), ["state", "watched", "watched", "press"]);
});
