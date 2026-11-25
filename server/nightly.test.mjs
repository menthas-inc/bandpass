// The nightly job's clock and runner (spec 006 slice C, AC-20, AC-25): once a day, one child at a time, and a night that
// fails or dies is recorded and not run again that day. Run: node --test "server/**/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { Nightly, childOptions } from "./nightly.mjs";

const DAY = 86_400_000; const HOUR = 3_600_000;
const T0 = Date.UTC(2026, 10, 18);   // midnight UTC
function make(db = new DatabaseSync(":memory:"), at = T0, ask = undefined) {
  const clock = { now: at }; const children = [];
  const spawn = (command, ask) => { const c = { command, ask, exit: null, killed: false }; children.push(c); return { onExit: (cb) => { c.exit = cb; }, kill: () => { c.killed = true; } }; };
  return { db, clock, children, n: new Nightly({ db, spawn, now: () => clock.now, hourUtc: 9, command: "sh nightly.sh", ...(ask ? { ask } : {}) }) };
}

test("runs once a day at its hour, never before, and never twice", () => {
  const { n, clock, children } = make();
  clock.now = T0 + 8 * HOUR; n.tick(); assert.equal(children.length, 0);
  clock.now = T0 + 9 * HOUR + 60_000; n.tick(); assert.equal(children.length, 1); assert.equal(children[0].command, "sh nightly.sh");
  n.tick(); assert.equal(children.length, 1);                              // still running
  clock.now += 20 * 60_000; children[0].exit(0);
  n.tick(); clock.now = T0 + 23 * HOUR; n.tick(); assert.equal(children.length, 1);   // done for today
  assert.deepEqual(n.runs(), [{ name: "nightly", startedAt: T0 + 9 * HOUR + 60_000, ms: 20 * 60_000, outcome: "ok" }]);
  clock.now = T0 + DAY + 9 * HOUR; n.tick(); assert.equal(children.length, 2);
});

test("a night that fails is recorded with its exit code and is not run again that day", () => {
  const { n, clock, children } = make();
  clock.now = T0 + 10 * HOUR; n.tick(); clock.now += 5_000; children[0].exit(3);
  assert.equal(n.runs()[0].outcome, "exit 3"); assert.equal(n.runs()[0].ms, 5_000);
  clock.now += HOUR; n.tick(); assert.equal(children.length, 1);
});

test("never two children at once, even past midnight", () => {
  const { n, clock, children } = make();
  clock.now = T0 + 23 * HOUR; n.tick();
  clock.now = T0 + DAY + 10 * HOUR; n.tick(); assert.equal(children.length, 1);     // yesterday's is still running
  children[0].exit(0); n.tick(); assert.equal(children.length, 2);
});

test("a run the process died under is closed as crashed at the next start, and that day is spent", () => {
  const db = new DatabaseSync(":memory:");
  const first = make(db); first.clock.now = T0 + 9 * HOUR; first.n.tick();          // started; the container is then killed
  const again = make(db, T0 + 9 * HOUR + 10 * 60_000);
  assert.equal(again.n.runs()[0].outcome, "crashed"); assert.equal(again.n.runs()[0].ms, null);
  again.n.tick(); again.clock.now = T0 + 20 * HOUR; again.n.tick(); assert.equal(again.children.length, 0);
  again.clock.now = T0 + DAY + 9 * HOUR; again.n.tick(); assert.equal(again.children.length, 1);
});

test("the newest runs come first, ten at most", () => {
  const { n, clock, children } = make();
  for (let d = 0; d < 12; d++) { clock.now = T0 + d * DAY + 9 * HOUR; n.tick(); children.at(-1).exit(0); }
  assert.equal(n.runs().length, 10); assert.equal(n.runs()[0].startedAt, T0 + 11 * DAY + 9 * HOUR);
});

test("a job that never ends is killed after its limit and recorded as a timeout; the next day runs", () => {
  const { n, clock, children } = make();
  clock.now = T0 + 9 * HOUR; n.tick();
  clock.now += 5 * HOUR; n.tick(); assert.equal(children[0].killed, false);
  clock.now += 2 * HOUR; n.tick(); assert.equal(children[0].killed, true);
  assert.equal(n.runs()[0].outcome, "timeout");
  children[0].exit(137);                                              // the kill's own exit changes nothing
  assert.equal(n.runs()[0].outcome, "timeout");
  clock.now = T0 + DAY + 9 * HOUR; n.tick(); assert.equal(children.length, 2);
});

test("the job gets the data folder and a path, not the server's keys, and its output goes to a file on the volume", () => {
  const o = childOptions({ PATH: "/bin", DATA_DIR: "/data", BANDPASS_UPLOAD_KEY: "secret", HOME: "/root", RAILWAY_TOKEN: "x" }, 7);
  assert.deepEqual(o.env, { PATH: "/bin", DATA_DIR: "/data", HOME: "/root" });
  assert.deepEqual(o.stdio, ["ignore", 7, 7]);
});

test("in the shadow the job is given the ask beside the three, and nothing else of the environment (022 B2)", () => {
  const env = { PATH: "/bin", DATA_DIR: "/data", HOME: "/root", BANDPASS_UPLOAD_KEY: "no", BANDPASS_R2_PASS: "no", UPTO: "1", PARITY: "0" };
  assert.deepEqual(childOptions(env, 7, { run: "n-x", upto: 637999, version: 42, fans: [1] }).env, { PATH: "/bin", DATA_DIR: "/data", HOME: "/root", UPTO: "637999", VERSION: "42", PARITY: "1" });
  assert.deepEqual(childOptions(env, 7).env, { PATH: "/bin", DATA_DIR: "/data", HOME: "/root" });
  assert.deepEqual(childOptions(env, 7, null).env, { PATH: "/bin", DATA_DIR: "/data", HOME: "/root" });
});

test("the ask is read when the night starts; a night without one, or that cannot read one, runs as it always did (022 B2)", () => {
  const run = (ask) => { const w = make(undefined, T0 + 9 * HOUR, ask); w.n.tick(); return w.children.map((c) => c.ask); };
  let asked = 0; assert.deepEqual(run(() => { asked++; return { upto: 5, version: 2 }; }), [{ upto: 5, version: 2 }]); assert.equal(asked, 1);
  assert.deepEqual(run(() => null), [null]); assert.deepEqual(run(undefined), [null]);
  assert.deepEqual(run(() => { throw new Error("no"); }), [null]);
});
