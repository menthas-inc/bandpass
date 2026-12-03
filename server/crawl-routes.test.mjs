// The crawl's routes (spec 024 AC-10, AC-15, AC-16, AC-17): the worker's key opens two, the operator's the rest, neither
// the other's; off, nothing is handed out or taken; a log line never holds a job's params or an answer's text.
// Run: node --test "server/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { DatabaseSync } from "node:sqlite";
import { Archive } from "./archive.mjs";
import { State } from "./state.mjs";
import { RateController } from "./rate.mjs";
import { Crawl, MAX_RESULT } from "./crawl.mjs";
import { createApp, ROUTES } from "./main.mjs";

const KEY = "k".repeat(43); const WORKER = "w".repeat(40); const FAN_ID = 987_654_321;
async function serve(t, { on = true } = {}) {
  const db = new DatabaseSync(":memory:"); const archive = new Archive(db); const lines = []; const clock = { now: Date.UTC(2026, 11, 3) };
  const state = new State(new DatabaseSync(":memory:"), { now: () => clock.now });
  const crawl = on ? new Crawl({ db, archive, state, rate: new RateController(), now: () => clock.now, keyNo: 1 }) : null;
  const server = http.createServer(createApp({ archive, state, uploadKey: KEY, workerKey: WORKER, crawl, log: (l) => lines.push(l), now: () => clock.now }));
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => new Promise((r) => { server.closeAllConnections(); server.close(r); }));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = (method, path, body, key = KEY) => fetch(base + path, { method, headers: { ...(key ? { Authorization: `Bearer ${key}` } : {}), ...(body !== undefined ? { "Content-Type": "application/json" } : {}) }, body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body) });
  return { archive, state, crawl, clock, lines, call };
}
const WORKERS = [["GET", "/crawl/next"], ["POST", "/crawl/result"]];
const OPERATORS = [["GET", "/crawl/state"], ["GET", "/crawl/jobs"], ["POST", "/crawl/jobs"], ["GET", "/crawl/job"], ["GET", "/crawl/policy"], ["POST", "/crawl/policy"], ["POST", "/crawl/rate"], ["GET", "/crawl/users"], ["POST", "/crawl/users"]];

test("every crawl route is one of the worker's two or the operator's nine, and says whose it is", () => {
  const crawl = ROUTES.filter((r) => r.path.startsWith("/crawl/") && !["/crawl/status", "/crawl/fans", "/crawl/responses"].includes(r.path));
  assert.deepEqual(crawl.map((r) => `${r.method} ${r.path} ${r.auth}`).sort(), [...WORKERS.map((r) => `${r.join(" ")} worker`), ...OPERATORS.map((r) => `${r.join(" ")} upload`)].sort());
});

test("the worker's key opens its two routes and nothing else; the operator's key and a fan's token do not open them", async (t) => {
  const { call, state } = await serve(t); const fan = state.addFan("someone", 42);
  // Refused is a 401, or the 429 that wrong keys from one address earn after ten in a minute; the right key passes either way.
  const refused = async (m, p, key) => assert.ok([401, 429].includes((await call(m, p, m === "POST" ? {} : undefined, key)).status), `${m} ${p}`);
  for (const [m, p] of WORKERS) {
    for (const key of [KEY, fan, null, WORKER.slice(1)]) await refused(m, p, key);
    assert.ok(![401, 429].includes((await call(m, p, m === "POST" ? {} : undefined, WORKER)).status), `${m} ${p}`);
  }
  for (const [m, p] of [...OPERATORS, ["GET", "/crawl/status"], ["GET", "/crawl/fans"], ["GET", "/night"], ["POST", "/crawl/responses"], ["GET", "/me"], ["GET", "/recs"]]) await refused(m, p, WORKER);
});

test("a round: the operator adds a job, the worker is handed it and answers, the answer is stored; the log holds no param and no text", async (t) => {
  const { call, archive, lines } = await serve(t);
  assert.deepEqual(await (await call("GET", "/crawl/next?start=1", undefined, WORKER)).json(), { waitMs: 2_000 });
  const added = await call("POST", "/crawl/jobs", { endpoint: "collection_items", params: { fan_id: FAN_ID }, requester: "me" });
  assert.equal(added.status, 200); const { ids: [id] } = await added.json();
  const { job } = await (await call("GET", "/crawl/next", undefined, WORKER)).json();
  assert.deepEqual([job.id, job.endpoint, job.params], [id, "collection_items", { fan_id: FAN_ID }]);
  const body = JSON.stringify({ items: [{ tralbum_type: "a", tralbum_id: 5, token: "1:5:a::", item_title: "SECRETTITLE" }], more_available: false });
  const r = await call("POST", "/crawl/result", { id, lease: job.lease, status: 200, ms: 120, body }, WORKER);
  assert.deepEqual([r.status, await r.json()], [200, { ok: true }]);
  assert.equal(archive.status().count, 1);
  const detail = await (await call("GET", `/crawl/job?id=${id}`)).json();
  assert.deepEqual([detail.state, detail.response.outcome], ["done", "ok"]);
  assert.equal((await call("GET", "/crawl/job?id=999")).status, 404);
  const state = await (await call("GET", "/crawl/state")).json();
  assert.deepEqual([state.worker.connected, state.worker.startsToday, state.dataset.responses, state.queue.queued], [true, 1, 1, 0]);
  assert.equal((await (await call("GET", "/crawl/jobs?requester=me")).json()).length, 1);
  assert.equal((await call("POST", "/crawl/policy", { depth_max: 3 })).status, 200);
  assert.deepEqual(await (await call("GET", "/crawl/policy")).json(), { depth_max: 3 });
  assert.deepEqual(await (await call("POST", "/crawl/rate", { action: "set", ms: 2_000 })).json(), { intervalMs: 2_000 });
  // An ask that hands out nothing writes no line (one a second would bury the rest); one that hands out a job does.
  assert.deepEqual(lines.filter((l) => l.includes("/crawl/next")).map((l) => l.replace(/\d+ms/, "Nms")), ["GET /crawl/next 200 Nms job=1"]);
  assert.ok(lines.some((l) => /^POST \/crawl\/result 200 \d+ms outcome=ok stored=1$/.test(l)));
  for (const l of lines) { assert.ok(!l.includes(String(FAN_ID)), l); assert.ok(!l.includes("SECRET"), l); assert.ok(!l.includes(WORKER) && !l.includes(KEY)); }
});

test("an answer over the limit is refused unread, and one of the wrong shape is a 400 that stores nothing", async (t) => {
  const { call, archive } = await serve(t);
  assert.equal((await call("POST", "/crawl/result", { id: 1, lease: "x", status: 200, ms: 1, body: "x".repeat(MAX_RESULT + 1) }, WORKER)).status, 413);
  for (const b of [{}, { id: 1 }, { id: 1, lease: "x", status: 200, ms: 1 }, "[]"]) assert.equal((await call("POST", "/crawl/result", b, WORKER)).status, 400);
  assert.equal((await call("POST", "/crawl/jobs", { endpoint: "cart_add", params: {} })).status, 400);
  assert.equal((await call("POST", "/crawl/rate", {})).status, 400);
  assert.equal(archive.status().count, 0);
});

test("a worker hands in at most three hundred answers a minute: more is refused before it is read by the queue", async (t) => {
  const { call, crawl } = await serve(t);
  let last = 0;
  for (let i = 0; i < 301; i++) last = (await call("POST", "/crawl/result", { id: 1, lease: "x", status: 200, ms: 1, body: "{}" }, WORKER)).status;
  assert.equal(last, 429);
  assert.equal(crawl.queue.unleased, 300);
});

test("with the crawl off a worker is told to wait, no answer is taken, the operator's routes say so, and the rest of the server answers as before (024 AC-17)", async (t) => {
  const { call, archive } = await serve(t, { on: false });
  assert.deepEqual(await (await call("GET", "/crawl/next", undefined, WORKER)).json(), { waitMs: 60_000 });
  assert.equal((await call("POST", "/crawl/result", { id: 1, lease: "x", status: 200, ms: 1, body: "{}" }, WORKER)).status, 409);
  for (const [m, p] of OPERATORS) assert.equal((await call(m, p, m === "POST" ? {} : undefined)).status, 409, `${m} ${p}`);
  assert.equal(archive.status().count, 0);
  assert.equal((await call("GET", "/crawl/status")).status, 200);
  assert.equal((await call("GET", "/health", undefined, null)).status, 200);
});

test("with no worker's key set, nothing opens the worker's routes", async (t) => {
  const archive = new Archive(new DatabaseSync(":memory:")); const state = new State(new DatabaseSync(":memory:"));
  const server = http.createServer(createApp({ archive, state, uploadKey: KEY, log: () => {} }));
  await new Promise((r) => server.listen(0, "127.0.0.1", r)); t.after(() => new Promise((r) => { server.closeAllConnections(); server.close(r); }));
  for (const key of ["", "undefined", "null", KEY]) assert.equal((await fetch(`http://127.0.0.1:${server.address().port}/crawl/next`, { headers: { Authorization: `Bearer ${key}` } })).status, 401);
});
