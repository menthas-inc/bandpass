// The ask (spec 022 B3): each morning the server writes down what the night reads, and takes only what it asked for.
// Run: node --test "server/**/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { Ask } from "./ask.mjs";
import { rollups } from "./seal.mjs";
import { State } from "./state.mjs";

const hex = (b) => createHash("sha256").update(b).digest("hex");
const MIN = 60_000, DAY = 86_400_000;
const WED = Date.UTC(2026, 10, 25), SUN = Date.UTC(2026, 10, 29);
class Fake {
  constructor() { this.o = new Map(); this.puts = []; this.fails = () => null; }
  async get(key) { const e = this.fails("GET", key); if (e) throw e; return this.o.get(key) ?? null; }
  async put(key, from) { const e = this.fails("PUT", key); if (e) throw e; this.puts.push(key); this.o.set(key, Buffer.isBuffer(from) ? from : fs.readFileSync(from.file)); return { created: true }; }
  async list(prefix) { return [...this.o].filter(([k]) => k.startsWith(prefix)).sort().map(([key, b]) => ({ key, size: b.length })); }
}
const STATE = { "scenes/gammas.json": "{\"g\":1}", "scenes/levels.npz": "levels", "recs/model/ranker.txt": "tree", "recs/model/eval.json": "{}" };
function world(t, { mode = "shadow", at = WED, chunks = 3, through = 1, files = STATE } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ask-")); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const [k, v] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(dir, k)), { recursive: true }); fs.writeFileSync(path.join(dir, k), v); fs.utimesSync(path.join(dir, k), 1_700_000_000, 1_700_000_000); }
  const archive = new Fake(), work = new Fake();
  for (let c = 0; c < chunks; c++) { archive.o.set(`v1/c00000${c}.db`, Buffer.from("x")); archive.o.set(`v1/c00000${c}.json`, Buffer.from(JSON.stringify({ from: c * 1000, to: c * 1000 + 999, count: 1000 - c, rollup: `r${c}` }))); }
  if (through !== null) archive.o.set("v1/backlog.json", Buffer.from(JSON.stringify({ through })));
  const clock = { now: at }, said = []; const db = new DatabaseSync(":memory:"); const state = new State(db, { now: () => clock.now });
  state.addFan("second_listed", 900); clock.now += 1; state.addFan("third", 5); state.db.prepare("update fan set created_at = 1 where fan_id = 5").run(); clock.now = at;
  const make = () => new Ask({ state, archive, work, dataDir: dir, mode, now: () => clock.now, log: (l) => said.push(l) });
  return { dir, archive, work, clock, said, state, db, make, ask: make(), read: (k) => JSON.parse(work.o.get(k).toString()) };
}

test("an ask says what the night reads: the last sealed id, its count and roll-ups, the fans in order, the release's number", async (t) => {
  const w = world(t); const a = await w.ask.write("night");
  assert.match(a.run, /^n-20261125-[0-9a-f]{8}$/);
  assert.deepEqual({ ...a, run: "", state: 0 }, { run: "", kind: "night", asked_at: WED, upto: 2999, count: 2997, rollups: rollups(["r0", "r1", "r2"]), fans: [5, 900], version: 1, state: 0 });
  assert.deepEqual(w.read("asks/night.json"), a);
  assert.deepEqual(w.state.runs(), [{ id: a.run, kind: "night", version: 1, askedAt: WED, upto: 2999, outcome: null }]);
  assert.deepEqual(w.state.runFans(a.run), [5, 900]);
  const text = w.work.o.get("asks/night.json").toString(); assert.ok(!/second_listed|third|bp_/.test(text), "no username, no token");
});

test("every ask is a run of its own, and its release number is one past every run's and every folder's", async (t) => {
  const w = world(t); for (const v of ["v9", "v11", "v10", "parts", "v12.tmp"]) fs.mkdirSync(path.join(w.dir, "dataset", v), { recursive: true });
  const a = await w.ask.write("night"), b = await w.ask.write("night");
  assert.deepEqual([a.version, b.version], [12, 13]); assert.notEqual(a.run, b.run); assert.equal(w.read("asks/night.json").run, b.run);
});

test("a hole in what is sealed ends the ask before it; a chunk without its list does not exist", async (t) => {
  const w = world(t, { chunks: 5 }); w.archive.o.delete("v1/c000003.json");
  assert.equal((await w.ask.write("night")).upto, 2999);
});

test("nothing is asked while the backlog is not marked done, and the mark's own hole stops it", async (t) => {
  const w = world(t, { through: null }); await assert.rejects(w.ask.write("night"), /backlog/); assert.equal(w.work.o.size, 0); assert.deepEqual(w.state.runs(), []);
  const x = world(t, { chunks: 3, through: 2 }); x.archive.o.delete("v1/c000001.json"); await assert.rejects(x.ask.write("night"), /backlog/); assert.equal(x.work.o.size, 0);
});

test("in the shadow the server's carried state goes first, each file with its checksum; a missing one is left out; in serve none goes", async (t) => {
  const w = world(t); const a = await w.ask.write("night");
  assert.deepEqual(a.state, ["gammas.json", "levels.npz", "ranker.txt", "eval.json"].map((name, i) => { const body = Object.values(STATE)[i]; return { name, size: body.length, sha256: hex(body), at: 1_700_000_000_000 }; }));
  assert.deepEqual(w.work.puts, [...a.state.map((f) => `asks/${a.run}/state/${f.name}`), "asks/night.json"]);
  assert.equal(w.work.o.get(`asks/${a.run}/state/ranker.txt`).toString(), "tree");
  const rest = Object.fromEntries(Object.entries(STATE).filter(([k]) => k !== "recs/model/ranker.txt"));
  assert.deepEqual((await world(t, { files: rest }).ask.write("night")).state.map((f) => f.name), ["gammas.json", "levels.npz", "eval.json"]);
  const s = world(t, { mode: "serve" }); assert.equal("state" in await s.ask.write("night"), false); assert.deepEqual(s.work.puts, ["asks/night.json"]);
});

test("the training's ask has no fan, no release number and no state", async (t) => {
  const w = world(t); const a = await w.ask.write("train");
  assert.deepEqual({ ...a, run: "" }, { run: "", kind: "train", asked_at: WED, upto: 2999, count: 2997, rollups: rollups(["r0", "r1", "r2"]) }); assert.match(a.run, /^t-/);
  assert.equal(w.state.runs()[0].version, null);
  await assert.rejects(w.ask.write("lunch"), /night or train/);
});

test("asked once a day at 08:50, the training on Sundays only; never when off", async (t) => {
  for (const [at, want] of [[WED, ["night"]], [SUN, ["night", "train"]]]) {
    const w = world(t, { at: at + 8 * 60 * MIN + 49 * MIN }); await w.ask.tick(); assert.deepEqual(w.state.runs(), []);
    for (let i = 0; i < 15; i++) { w.clock.now += MIN; await w.ask.tick(); }
    assert.deepEqual(w.state.runs().map((r) => r.kind).sort(), want);
    w.ask = w.make(); await w.ask.tick(); assert.equal(w.state.runs().length, want.length, "a restart does not ask again");
    w.clock.now = at + DAY + 8 * 60 * MIN + 51 * MIN; await w.ask.tick(); assert.equal(w.state.runs().filter((r) => r.kind === "night").length, 2);
  }
  const off = world(t, { mode: "off", at: WED + 8 * 60 * MIN + 51 * MIN }); await off.ask.tick(); assert.deepEqual(off.state.runs(), []);
});

test("an ask by hand earlier that day does not take the morning's place", async (t) => {
  const w = world(t, { at: WED + 3 * 60 * MIN }); await w.ask.write("night");
  w.clock.now = WED + 8 * 60 * MIN + 50 * MIN; await w.ask.tick(); assert.equal(w.state.runs().length, 2);
});

test("a bucket that does not answer is tried again until the hour, never throws, and leaves no ask behind", async (t) => {
  const w = world(t, { at: WED + 8 * 60 * MIN + 50 * MIN }); w.work.fails = (m, k) => (k === "asks/night.json" ? new Error(`bucket: PUT ${k}: 503`) : null);
  await w.ask.tick(); assert.deepEqual(w.state.runs(), []); assert.match(w.said.join("\n"), /ask failed bucket: PUT asks\/night\.json: 503/); assert.equal(w.ask.today(), null);
  w.work.fails = () => null; w.clock.now += 3 * MIN; await w.ask.tick(); assert.deepEqual(w.state.runs().map((r) => r.outcome), [null]);
  const late = world(t, { at: WED + 9 * 60 * MIN }); await late.ask.tick(); assert.deepEqual(late.state.runs(), [], "past the hour the night has begun without one");
});

test("a server killed while it asks has asked nothing: the next one asks, and its own night is not given a run no job heard of", async (t) => {
  for (const stuck of ["state/ranker.txt", "asks/night.json"]) {
    const w = world(t, { at: WED + 8 * 60 * MIN + 51 * MIN }); const put = w.work.put.bind(w.work);
    w.work.put = (key, from) => (key.endsWith(stuck) ? new Promise(() => {}) : put(key, from)); w.ask.tick(); await new Promise((r) => setTimeout(r, 20));
    w.work.put = put; w.ask = w.make(); assert.equal(w.ask.today(), null, stuck); w.clock.now += MIN; await w.ask.tick();
    assert.equal(w.state.runs().length, 1); assert.equal(w.ask.today().run, w.read("asks/night.json").run);
  }
});

test("the server's own night is given today's ask, in the shadow only, and not an old one", async (t) => {
  const w = world(t, { at: WED + 8 * 60 * MIN + 50 * MIN }); assert.equal(w.ask.today(), null);
  const a = await w.ask.write("night"); w.clock.now += 10 * MIN;
  assert.deepEqual(w.ask.today(), { run: a.run, upto: 2999, version: 1 });
  await w.ask.write("train"); assert.equal(w.ask.today().run, a.run);
  w.clock.now += 2 * 60 * MIN; assert.equal(w.ask.today(), null);
  const s = world(t, { mode: "serve" }); await s.ask.write("night"); assert.equal(s.ask.today(), null);
});
