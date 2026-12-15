// The planner as the server really runs it (spec 024 AC-18): a forked process reading the archive's file read-only while
// the server writes to it, its picks arriving over the process channel and landing in the queue.
// Run: node --test "server/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { Archive } from "./archive.mjs";
import { State } from "./state.mjs";
import { RateController } from "./rate.mjs";
import { keyOf } from "./queue.mjs";
import { Crawl } from "./crawl.mjs";
import { empty } from "./planner.mjs";
import { saveState } from "./planner-run.mjs";

test("from an archive holding a listed fan's page and its album's buyers, the planner's process asks for those buyers' pages", { timeout: 60_000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bpc-"));
  const db = new DatabaseSync(path.join(dir, "archive.db")); db.exec("pragma journal_mode = wal; pragma synchronous = full;");
  const stateDb = new DatabaseSync(path.join(dir, "state.db")); stateDb.exec("pragma journal_mode = wal;");
  const archive = new Archive(db); const state = new State(stateDb); state.addFan("listed", 7);
  const add = (endpoint, params, body) => archive.add({ endpoint, key: keyOf(endpoint, params), params: JSON.stringify(params), fetched_at: Date.now(), status: 200, ms: 1, outcome: "ok", requesters: ["seed"], priority: 0, text: JSON.stringify(body) });
  add("collection_items", { fan_id: 7 }, { items: [{ tralbum_type: "a", tralbum_id: 1, token: "1:1:a::" }], more_available: false });
  add("collectors", { tralbum_type: "a", tralbum_id: 1 }, { thumbs: Array.from({ length: 120 }, (_, i) => ({ fan_id: 1_000 + i, username: `fan${i}` })), more_thumbs_available: false });
  add("collection_items", { fan_id: 1_005, older_than_token: "9:9:a::" }, { items: [{ tralbum_type: "a", tralbum_id: 2, token: "1:2:a::" }], more_available: false });   // a deeper page of fan5's, stored before they were a user
  const crawl = new Crawl({ db, archive, state, rate: new RateController(), log: () => {} });
  crawl.setUser({ name: "fan5" }); crawl.setUser({ name: "fan50000" });   // 029: one a held buyer list names, one no list holds
  try {
    crawl.startPlanner({ file: fileURLToPath(new URL("./planner-run.mjs", import.meta.url)), memoryMb: 512, env: { ...process.env, DATA_DIR: dir, BANDPASS_R2_ENDPOINT: "" } });
    let asked = [];
    for (let i = 0; i < 200 && asked.length < 124; i++) { await new Promise((r) => setTimeout(r, 100)); asked = crawl.jobs({ requester: "bg-ring1", limit: "5000" }); }
    assert.equal(asked.length, 124);   // the unread buyers' pages (the named user's own is read), each user's own two lists asked for whole, and the buyer list of the named user's item (029)
    assert.deepEqual(asked.filter((j) => j.endpoint !== "collectors").map((j) => JSON.parse(j.params).fan_id).sort((a, b) => a - b), [7, 7, ...Array.from({ length: 120 }, (_, i) => 1_000 + i), 1_005].sort((a, b) => a - b));
    assert.deepEqual(asked.filter((j) => j.endpoint === "collectors").map((j) => j.params), ['{"tralbum_type":"a","tralbum_id":2}']);
    const s = crawl.state();
    assert.equal(s.planner.up, true);
    assert.ok(s.planner.rssMb > 10);
    assert.deepEqual([s.policy.status.paged, s.policy.status.ring1Unpaged, s.policy.status.queued], [2, 119, 124]);
    // Read by the real queries: the listed fan's item off their stored page; the named user's fan id off the buyer list, their item off their deeper page.
    assert.deepEqual(s.policy.status.users, [{ fan: 7, name: null, items: 1, lists: 0, have: 1, frontier: 119 }, { fan: 1_005, name: "fan5", items: 1, lists: 1, have: 0, frontier: 0 }]);
    assert.deepEqual(crawl.users().unknown, ["fan50000"]);
  } finally { crawl.stop(); await new Promise((r) => setTimeout(r, 200)); db.close(); stateDb.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});

test("a state saved before lists were read again: the process reads the stored lists' dates and asks for the young album's again (029 AC-8)", { timeout: 60_000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bpc-")); const DAY = 86_400_000; const now = Date.now();
  const db = new DatabaseSync(path.join(dir, "archive.db")); db.exec("pragma journal_mode = wal; pragma synchronous = full;");
  const stateDb = new DatabaseSync(path.join(dir, "state.db")); stateDb.exec("pragma journal_mode = wal;");
  const archive = new Archive(db); const state = new State(stateDb); state.addFan("listed", 7);
  const st = empty(); delete st.young; st.paged.set(1_000, { pages: 1, token: null, more: false, first_at: now, deep_tokens: new Set() });
  for (const [n, firstSale] of [[1, 40], [2, 400]]) {
    const params = { tralbum_type: "a", tralbum_id: n }, fetched_at = now - 35 * DAY;
    archive.add({ endpoint: "collectors", key: keyOf("collectors", params), params: JSON.stringify(params), fetched_at, status: 200, ms: 1, outcome: "ok", requesters: ["seed"], priority: 0,
      text: JSON.stringify({ thumbs: [{ fan_id: 1_000, username: "x", mod_date: new Date(now - firstSale * DAY).toUTCString().slice(5) }], more_thumbs_available: false }) });
    st.own.add(`a${n}`); st.listed.add(`a${n}`); st.members.set(`a${n}`, [1_000]);
  }
  st.last_id = 2; fs.mkdirSync(path.join(dir, "planner")); saveState(path.join(dir, "planner/state.bin"), st);
  const crawl = new Crawl({ db, archive, state, rate: new RateController(), log: () => {} });
  try {
    crawl.startPlanner({ file: fileURLToPath(new URL("./planner-run.mjs", import.meta.url)), memoryMb: 512, env: { ...process.env, DATA_DIR: dir, BANDPASS_R2_ENDPOINT: "" } });
    let asked = [];
    for (let i = 0; i < 100 && !asked.length; i++) { await new Promise((r) => setTimeout(r, 100)); asked = crawl.jobs({ requester: "bg-ring1", limit: "5000" }); }
    assert.deepEqual(asked.filter((j) => j.endpoint === "collectors").map((j) => [j.params, j.state]), [['{"tralbum_type":"a","tralbum_id":1}', "queued"]]);
  } finally { crawl.stop(); await new Promise((r) => setTimeout(r, 200)); db.close(); stateDb.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});
