// The crawl on the server (spec 024 slice A): switching it on at the handover id, the worker's asks and answers, the
// operator's levers, the planner as a process of its own, the listed fans' daily read.
// Run: node --test "server/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { DatabaseSync } from "node:sqlite";
import { Archive } from "./archive.mjs";
import { State } from "./state.mjs";
import { RateController } from "./rate.mjs";
import { row } from "./fixtures.mjs";
import { Crawl, MAX_RESULT, openCrawl } from "./crawl.mjs";

const WORKER = "w".repeat(40); const UPLOAD = "k".repeat(43);
const T0 = Date.UTC(2026, 11, 3, 10, 0, 0);
function world() {
  const t = { now: T0 }; const db = new DatabaseSync(":memory:"); const archive = new Archive(db);
  const state = new State(new DatabaseSync(":memory:"), { now: () => t.now });
  return { t, db, archive, state };
}
function crawl(o = {}) {
  const w = world();
  const c = new Crawl({ db: w.db, archive: w.archive, state: w.state, rate: new RateController(), now: () => w.t.now, keyNo: 2, free: () => 100, minFree: 5, ...o });
  return { ...w, c };
}
const env = (o = {}) => ({ BANDPASS_CRAWL: "on", BANDPASS_WORKER_KEY: WORKER, BANDPASS_UPLOAD_KEY: UPLOAD, ...o });
const kv = (db, k) => { const r = db.prepare("select v from kv where k = ?").get(k); return r ? JSON.parse(r.v) : null; };

test("the crawl is off unless it is switched on with a worker's key of its own", () => {
  for (const e of [{}, env({ BANDPASS_CRAWL: "off" }), env({ BANDPASS_WORKER_KEY: undefined }), env({ BANDPASS_WORKER_KEY: "short" }), env({ BANDPASS_WORKER_KEY: UPLOAD })]) {
    const w = world(); const said = [];
    assert.equal(openCrawl({ env: e, ...w, now: () => w.t.now, log: (l) => said.push(l) }), null);
  }
});

test("it switches on only at the handover id: the highest id the archive holds must be the one named (024 AC-19)", () => {
  const w = world(); const said = []; const open = (e) => openCrawl({ env: e, ...w, now: () => w.t.now, log: (l) => said.push(l) });
  w.archive.store([row(1), row(2), row(3)]);
  assert.equal(open(env()), null);                                  // no id named
  assert.equal(open(env({ BANDPASS_CRAWL_FROM: "2" })), null);     // not the highest
  assert.equal(open(env({ BANDPASS_CRAWL_FROM: "3x" })), null);
  assert.equal(said.length, 3);
  for (const l of said) assert.match(l, /crawl is off: .*handover id/);
  assert.equal(w.archive.ceiling, null);
  const c = open(env({ BANDPASS_CRAWL_FROM: "3" }));
  assert.ok(c instanceof Crawl);
  assert.equal(kv(w.db, "crawl_from"), 3);
  assert.equal(w.archive.ceiling, 3);
  // From then on the id is the file's own word: a restart names none, and the archive has grown.
  w.archive.add({ endpoint: "band_details", key: "k", params: "{}", fetched_at: 1, status: 200, ms: 1, outcome: "ok", requesters: [], priority: null, text: "{}" });
  const again = open(env());
  assert.ok(again instanceof Crawl);
  assert.equal(w.archive.ceiling, 3);
});

test("the rate comes over from the Mac as it was: its speed, ceiling and events kept, a trouble pause set against the server's clock, the floor the code's own (024 AC-9)", () => {
  const w = world(); w.archive.store([row(1)]);
  const carried = { intervalMs: 1_700, ceilingMs: 1_250, floorMs: 9_999, baselineMs: 300, events: [{ at: 5, type: "trouble", reason: "rate" }], pauseLeftMs: 600_000, sinceLastCallMs: 4_000 };
  const c = openCrawl({ env: env({ BANDPASS_CRAWL_FROM: "1", BANDPASS_CRAWL_RATE: JSON.stringify(carried) }), ...w, now: () => w.t.now, log: () => {} });
  assert.deepEqual([c.rate.intervalMs, c.rate.ceilingMs, c.rate.baselineMs, c.rate.events.length], [1_700, 1_250, 300, 1]);
  assert.equal(c.rate.pausedUntil, T0 + 600_000);
  assert.equal(c.rate.lastCallAt, T0 - 4_000);
  assert.equal(c.rate.floorMs, new RateController().floorMs);
  assert.equal(kv(w.db, "rate").intervalMs, 1_700);
  // A restart reads the saved rate, not the variable again.
  c.rate.set(2_500, w.t.now); c.saveRate();
  const again = openCrawl({ env: env({ BANDPASS_CRAWL_RATE: JSON.stringify(carried) }), ...w, now: () => w.t.now, log: () => {} });
  assert.equal(again.rate.intervalMs, 2_500);
});

test("a worker's ask is noted, a start counted by the day; the state says whether one is there and what failed for want of an answer (024 AC-26)", () => {
  const { c, t, db } = crawl();
  assert.equal(c.state().worker.connected, false);
  c.next(true); c.next(false); c.next(true);
  assert.deepEqual(c.state().worker, { connected: true, lastAskAt: T0, startsToday: 2, noAnswerHour: 0 });
  t.now += 20_000;
  assert.equal(c.state().worker.connected, false);
  db.prepare("insert into jobs(endpoint, params, key, max_age_s, state, created_at, done_at, error) values ('band_details', '{}', 'k', 1, 'failed', ?, ?, 'no answer')").run(t.now, t.now);
  assert.equal(c.state().worker.noAnswerHour, 1);
  t.now += 86_400_000; c.next(true);
  assert.equal(c.state().worker.startsToday, 1);   // a new day
});

test("an answer's fields are checked and clamped before the queue sees them, and what it brought is told back as counts", () => {
  const { c, archive } = crawl();
  const [id] = c.enqueue({ endpoint: "band_details", params: { band_id: 3 } });
  const { job } = c.next(false);
  for (const bad of [null, [], { id: "1" }, { id, lease: 5 }, { id, lease: job.lease, status: "200" }, { id, lease: job.lease, status: 200, ms: 1, body: 7 }, { id, lease: "x".repeat(65), status: 200, ms: 1, body: "" }])
    assert.throws(() => c.result(bad), (e) => e.status === 400, JSON.stringify(bad));
  assert.deepEqual(c.result({ id, lease: job.lease, status: 200, ms: 9_999_999, retryAfterMs: -5, body: '{"id":3}' }), { outcome: "ok", stored: true });
  assert.equal(archive.rows(1, 1)[0].ms, 120_000);
  assert.deepEqual({ ...c.db.prepare("select key_no from answer_job").get() }, { key_no: 2 });
});

test("a 1 MB fan page is taken in inside 50 ms, so a device's request never waits long on the crawl (024 AC-15)", () => {
  const item = (i) => ({ fan_id: 7, item_type: "album", item_id: i, tralbum_type: "a", tralbum_id: i, band_id: i, token: `1:${i}:a::`, item_title: "t".repeat(40), band_name: "b".repeat(40), item_url: `https://example.test/${i}`, purchased: "01 Oct 2026 10:00:00 GMT", also_collected_count: 3, why: "w".repeat(4_000), package_details: { text: "p".repeat(4_000) } });
  const of = (n) => JSON.stringify({ items: Array.from({ length: n }, (_, i) => item(i + 1)), more_available: true, last_token: "x" });
  let n = 200; while (of(n).length > MAX_RESULT) n--;   // the most items that fit under the limit
  const body = of(n);
  assert.ok(body.length <= MAX_RESULT && body.length > 900_000);
  const times = [];
  for (let run = 0; run < 5; run++) {
    const { c, t } = crawl();
    const [id] = c.enqueue({ endpoint: "collection_items", params: { fan_id: 7 } });
    const { job } = c.next(false);
    const t0 = performance.now();
    assert.deepEqual(c.result({ id, lease: job.lease, status: 200, ms: 300, body }), { outcome: "ok", stored: true });
    times.push(performance.now() - t0); t.now += 1;
  }
  assert.ok(Math.min(...times) < 50, `the fastest of five took ${Math.min(...times).toFixed(1)} ms`);   // the fastest: a loaded machine is not the code's fault
});

test("the operator's hands: jobs added and listed, one job read, the levers in their ranges, the rate's buttons", () => {
  const { c } = crawl();
  assert.throws(() => c.enqueue({ endpoint: "cart_add", params: {} }), (e) => e.status === 400);
  assert.throws(() => c.enqueue({ rows: [] }), (e) => e.status === 400);
  const [a] = c.enqueue([{ endpoint: "band_details", params: { band_id: 1 }, requester: "me" }, { endpoint: "band_details", params: { band_id: 2 } }]);
  assert.deepEqual(c.jobs({ requester: "me" }).map((j) => j.id), [a]);
  assert.equal(c.jobs({ limit: "1" }).length, 1);
  assert.equal(c.job(a).endpoint, "band_details");
  assert.throws(() => c.job(999), (e) => e.status === 404);
  assert.deepEqual(c.setPolicy({ depth_max: 4, arms: { R1U: 2 }, nonsense: 1 }), { depth_max: 4, arms: { R1U: 2, R1O: 0, R2: 0, D: 0 } });
  assert.deepEqual(c.policy(), { depth_max: 4, arms: { R1U: 2, R1O: 0, R2: 0, D: 0 } });
  assert.throws(() => c.setPolicy({ depth_max: 0 }), (e) => e.status === 400);
  assert.deepEqual(c.setPolicy({ user_share: 0.25 }).user_share, 0.25);
  assert.deepEqual(c.setPolicy({ refresh_min: 2 }).refresh_min, 2); assert.throws(() => c.setPolicy({ refresh_min: 0 }), (e) => e.status === 400);   // at 0 every fan would be due
  // Whom the crawl works for (029 AC-6): a Bandcamp username or a fan id, at most 25, taken off by the same name.
  assert.deepEqual(c.users(), { users: [], read: [], unknown: [] });
  assert.deepEqual(c.setUser({ name: " Minim " }).users, [{ name: "minim" }]);
  assert.deepEqual(c.setUser({ name: "minim" }).users, [{ name: "minim" }]);
  assert.deepEqual(c.setUser({ fan_id: 9 }).users, [{ name: "minim" }, { fan_id: 9 }]);
  for (const b of [{}, { name: "a b" }, { name: "x/../y" }, { fan_id: -1 }, { fan_id: "9" }, { name: "x".repeat(65) }, null]) assert.throws(() => c.setUser(b), (e) => e.status === 400, JSON.stringify(b));
  assert.deepEqual(c.setUser({ name: "minim", remove: true }).users, [{ fan_id: 9 }]);
  for (let i = 0; i < 24; i++) c.setUser({ fan_id: 100 + i });
  assert.throws(() => c.setUser({ fan_id: 200 }), (e) => e.status === 400);
  // What the planner says it reads comes back with the list, and those fans' own pages are read daily like a listed fan's.
  c.setKv("policy_status", { users: [{ fan: 7, name: null }, { fan: 42, name: "minim" }], unknown: ["nobody"] });
  assert.deepEqual([c.users().read.length, c.users().unknown], [2, ["nobody"]]);
  assert.deepEqual(c.rateAct({ action: "set", ms: 3_000 }), { intervalMs: 3_000 });
  // Over the network the rate goes no faster than the ramp's own floor, a call a second, nor past a ceiling a failure set.
  assert.deepEqual(c.rateAct({ action: "set", ms: 100 }), { intervalMs: 1_000 });
  assert.deepEqual(c.rateAct({ action: "faster" }), { intervalMs: 1_000 });
  c.rate.ceilingMs = 2_000; assert.deepEqual(c.rateAct({ action: "set", ms: 1_200 }), { intervalMs: 2_000 }); c.rate.ceilingMs = null;
  c.rateAct({ action: "pause", ms: 9e12 }); assert.ok(c.rate.pausedUntil <= T0 + 24 * 3_600_000);
  c.rateAct({ action: "resume" }); c.rateAct({ action: "set", ms: 3_000 });
  c.rateAct({ action: "pause", ms: 60_000 }); assert.ok(c.rate.paused(T0));
  c.rateAct({ action: "resume" }); assert.ok(!c.rate.paused(T0));
  assert.throws(() => c.rateAct({ action: "explode" }), (e) => e.status === 400);
  assert.equal(c.state().rate.intervalMs, 3_000);
});

test("the record of calls is kept a week: older lines go at the hourly tidy", () => {
  const { c, db, t } = crawl();
  const put = db.prepare("insert into calls(at, outcome, status, ms) values (?, 'ok', 200, 1)");
  put.run(t.now - 8 * 86_400_000); put.run(t.now - 6 * 86_400_000); put.run(t.now);
  c.tidy();
  assert.equal(db.prepare("select count(*) n from calls").get().n, 2);
});

test("the listed fans' daily read is asked by the server itself, of the fans it lists (024 AC-25)", async () => {
  const { c, state } = crawl();
  state.addFan("one", 42); state.addFan("two", 7);
  assert.deepEqual(await c.listed.tick(), { fans: 2 });
  const asked = c.jobs({ requester: "listed" }).map((j) => `${j.endpoint} ${j.params}`).sort();
  assert.deepEqual(asked, ['collection_items {"fan_id":42}', 'collection_items {"fan_id":7}', 'wishlist_items {"fan_id":42}', 'wishlist_items {"fan_id":7}']);
  c.setKv("policy_status", { users: [{ fan: 7 }, { fan: 99 }] });   // the planner's users: a listed one again, and one named (029 AC-2)
  assert.deepEqual(await c.listed.tick(), { fans: 3 });
  assert.ok(c.jobs({ requester: "listed" }).some((j) => JSON.parse(j.params).fan_id === 99));
});

/** A planner that is a stand-in process: what the server sends it is kept, what it says is `emit`ted. */
function plannerRig(o = {}) {
  const r = crawl(o); const kids = []; const timers = [];
  const fork = (file, args, opts) => { const kid = new EventEmitter(); kid.sent = []; kid.send = (m) => kid.sent.push(m); kid.kill = () => { kid.killed = true; }; kid.file = file; kid.opts = opts; kids.push(kid); return kid; };
  r.c.startPlanner({ fork, later: (fn, ms) => timers.push({ fn, ms }), file: "planner-run.mjs", memoryMb: 3_000,
    env: { PATH: "/bin", DATA_DIR: "/data", BANDPASS_R2_ENDPOINT: "e", BANDPASS_R2_ID: "i", BANDPASS_R2_PASS: "p", BANDPASS_R2_WORK: "w", BANDPASS_UPLOAD_KEY: "K", BANDPASS_WORKER_KEY: "W", BANDPASS_R2_ARCHIVE: "a", OTHER: "x" } });
  return { ...r, kids, timers };
}
/** Until the server has answered the planner (a fixed wait failed once on a loaded machine): two seconds at most. */
const settle = async (kid) => { for (let i = 0; i < 200 && kid.sent.length === 0; i++) await new Promise((r) => setTimeout(r, 10)); };

test("the planner is a process of its own: its picks are added whole and answered with their ids, its status kept (024 AC-18)", async () => {
  const { c, kids, db } = plannerRig();
  assert.equal(kids.length, 1);
  assert.deepEqual(kids[0].opts.execArgv, ["--max-old-space-size=3000"]);
  // It is given where the data is and the bucket's settings, and none of the server's own keys.
  assert.deepEqual(Object.keys(kids[0].opts.env).sort(), ["BANDPASS_R2_ENDPOINT", "BANDPASS_R2_ID", "BANDPASS_R2_PASS", "BANDPASS_R2_WORK", "DATA_DIR", "PATH"]);
  const jobs = Array.from({ length: 250 }, (_, i) => ({ endpoint: "collection_items", params: { fan_id: i + 1 }, priority: -1, requester: "bg-ring1" }));
  kids[0].emit("message", { type: "cycle", n: 1, enqueue: jobs, status: { paged: 5, waiting: 0 }, rssMb: 812 });
  await settle(kids[0]);
  assert.equal(kids[0].sent.length, 1);
  assert.deepEqual([kids[0].sent[0].type, kids[0].sent[0].n, kids[0].sent[0].ids.length, kids[0].sent[0].error], ["enqueued", 1, 250, undefined]);
  assert.equal(c.jobs({ requester: "bg-ring1", limit: "5000" }).length, 250);
  assert.deepEqual(kv(db, "policy_status"), { paged: 5, waiting: 0 });
  assert.deepEqual(c.state().planner, { up: true, rssMb: 812, restartsToday: 0 });
});

test("a batch with a job the queue refuses adds nothing and says why; the planner marks nothing", async () => {
  const { c, kids } = plannerRig();
  kids[0].emit("message", { type: "cycle", n: 7, enqueue: [{ endpoint: "collection_items", params: { fan_id: 1 } }, { endpoint: "cart_add", params: {} }], status: {} });
  await settle(kids[0]);
  assert.deepEqual([kids[0].sent[0].n, kids[0].sent[0].ids], [7, []]);
  assert.match(kids[0].sent[0].error, /endpoint/);
  assert.equal(c.jobs({}).length, 0);
});

test("a planner that exits is started again, a minute apart at least, and counted; stopping the crawl ends it for good", () => {
  const { c, kids, timers, t } = plannerRig();
  kids[0].emit("exit", 137);
  assert.equal(c.state().planner.up, false);
  assert.deepEqual(timers.map((x) => x.ms), [60_000]);
  timers[0].fn();
  assert.equal(kids.length, 2);
  assert.deepEqual(c.state().planner, { up: true, rssMb: null, restartsToday: 1 });
  t.now += 86_400_000;
  assert.equal(c.state().planner.restartsToday, 0);
  c.stop();
  assert.equal(kids[1].killed, true);
  kids[1].emit("exit", 0);
  assert.equal(timers.length, 1);   // not started again
});
