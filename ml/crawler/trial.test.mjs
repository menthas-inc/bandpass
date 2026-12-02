// The trial's tooling (spec 024 task 0.6): what the Mac's crawl looked like before the worker served it and during, and
// the handful of jobs added by hand for the endpoints the planner no longer asks. Read-only on the crawl's database.
import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { Queue, validate } from "../../server/queue.mjs";
import { RateController } from "../../server/rate.mjs";
import { report, trialJobs } from "./trial.mjs";

function scratch() {
  const db = new DatabaseSync(":memory:"); new Queue(db, new RateController());
  const answer = db.prepare("insert into responses(endpoint, key, params, fetched_at, status, ms, outcome, body) values (?,?,?,?,?,?,?,'')");
  const call = db.prepare("insert into calls(at, outcome, status, ms) values (?,?,?,?)");
  const failed = db.prepare("insert into jobs(endpoint, params, key, max_age_s, state, created_at, done_at, error) values (?, '{}', 'k', 1, 'failed', ?, ?, ?)");
  return { db, answer, call, failed };
}

test("the report gives, before a moment and from it on, every call's outcome and each endpoint's answers, failures and median time", () => {
  const { db, answer, call, failed } = scratch();
  // before: 3 calls, one a 429
  call.run(100, "ok", 200, 300); call.run(200, "ok", 200, 500); call.run(300, "rate", 429, 50);
  answer.run("collection_items", "a", '{"fan_id":1}', 100, 200, 300, "ok"); answer.run("collection_items", "b", '{"fan_id":2}', 200, 200, 500, "ok");
  // during: 4 calls
  call.run(1_000, "ok", 200, 400); call.run(1_100, "ok", 200, 600); call.run(1_200, "client", 404, 80); call.run(1_300, "network", 0, 0);
  answer.run("collection_items", "c", '{"fan_id":3}', 1_000, 200, 400, "ok"); answer.run("tralbum_details", "d", "{}", 1_100, 200, 600, "ok"); answer.run("tralbum_details", "e", "{}", 1_200, 404, 80, "client");
  failed.run("tralbum_details", 1_250, 1_300, "network");
  const r = report(db, 1_000);
  assert.deepEqual(r.before.calls, { total: 3, outcomes: { ok: 2, rate: 1 } });
  assert.deepEqual(r.during.calls, { total: 4, outcomes: { ok: 2, client: 1, network: 1 } });
  assert.deepEqual(r.before.endpoints, { collection_items: { ok: 2, client: 0, failed: {}, okShare: 1, medianMs: 500 } });
  assert.deepEqual(r.during.endpoints, { collection_items: { ok: 1, client: 0, failed: {}, okShare: 1, medianMs: 400 },
    tralbum_details: { ok: 1, client: 1, failed: { network: 1 }, okShare: 0.333, medianMs: 600 } });
  assert.equal(r.trouble, 0);   // challenges and 429s from the moment on: the trial's stop rule
  call.run(1_400, "challenge", 200, 90);
  assert.equal(report(db, 1_000).trouble, 1);
});

test("before is the last thousand of each, not all of history", () => {
  const { db, answer, call } = scratch();
  for (let i = 0; i < 1_005; i++) { call.run(i, i < 5 ? "rate" : "ok", 200, 10); answer.run("collection_items", `k${i}`, "{}", i, 200, 10, "ok"); }
  const r = report(db, 5_000);
  assert.deepEqual(r.before.calls, { total: 1_000, outcomes: { ok: 1_000 } });
  assert.equal(r.before.endpoints.collection_items.ok, 1_000);
});

test("twenty jobs for each of the seven endpoints the planner no longer asks, from ids the crawl already holds, each one the queue accepts", () => {
  const { db, answer } = scratch();
  for (let i = 1; i <= 30; i++) {
    answer.run("collection_items", `c${i}`, JSON.stringify({ fan_id: 1_000 + i }), i, 200, 10, "ok");
    answer.run("tralbum_details", `t${i}`, JSON.stringify({ band_id: 2_000 + i, tralbum_type: "a", tralbum_id: 3_000 + i }), i, 200, 10, "ok");
  }
  const jobs = trialJobs(db);
  const by = Object.groupBy(jobs, (j) => j.endpoint);
  assert.deepEqual(Object.keys(by).sort(), ["band_details", "collectors", "discover", "followers", "following_bands", "following_fans", "wishlist_items"]);
  for (const [endpoint, list] of Object.entries(by)) {
    assert.equal(list.length, 20, endpoint);
    assert.equal(new Set(list.map((j) => JSON.stringify(j.params))).size, 20, `${endpoint}: twenty different asks`);
    for (const j of list) { validate(j.endpoint, j.params); assert.deepEqual([j.requester, j.pages, j.priority], ["trial", 1, 10]); }
  }
  assert.deepEqual(by.band_details[0].params, { band_id: 2_030 });   // the newest held first
  assert.deepEqual(by.collectors[0].params, { tralbum_type: "a", tralbum_id: 3_030 });
});
