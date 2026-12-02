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

test("from an archive holding a listed fan's page and its album's buyers, the planner's process asks for those buyers' pages", { timeout: 60_000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bpc-"));
  const db = new DatabaseSync(path.join(dir, "archive.db")); db.exec("pragma journal_mode = wal; pragma synchronous = full;");
  const stateDb = new DatabaseSync(path.join(dir, "state.db")); stateDb.exec("pragma journal_mode = wal;");
  const archive = new Archive(db); const state = new State(stateDb); state.addFan("listed", 7);
  const add = (endpoint, params, body) => archive.add({ endpoint, key: keyOf(endpoint, params), params: JSON.stringify(params), fetched_at: Date.now(), status: 200, ms: 1, outcome: "ok", requesters: ["seed"], priority: 0, text: JSON.stringify(body) });
  add("collection_items", { fan_id: 7 }, { items: [{ tralbum_type: "a", tralbum_id: 1, token: "1:1:a::" }], more_available: false });
  add("collectors", { tralbum_type: "a", tralbum_id: 1 }, { thumbs: Array.from({ length: 120 }, (_, i) => ({ fan_id: 1_000 + i })), more_thumbs_available: false });
  const crawl = new Crawl({ db, archive, state, rate: new RateController(), log: () => {} });
  try {
    crawl.startPlanner({ file: fileURLToPath(new URL("./planner-run.mjs", import.meta.url)), memoryMb: 512, env: { ...process.env, DATA_DIR: dir, BANDPASS_R2_ENDPOINT: "" } });
    let asked = [];
    for (let i = 0; i < 200 && asked.length < 120; i++) { await new Promise((r) => setTimeout(r, 100)); asked = crawl.jobs({ requester: "bg-ring1", limit: "5000" }); }
    assert.equal(asked.length, 120);
    assert.deepEqual(asked.map((j) => JSON.parse(j.params).fan_id).sort((a, b) => a - b), Array.from({ length: 120 }, (_, i) => 1_000 + i));
    const s = crawl.state();
    assert.equal(s.planner.up, true);
    assert.ok(s.planner.rssMb > 10);
    assert.deepEqual([s.policy.status.paged, s.policy.status.ring1Unpaged, s.policy.status.queued], [1, 120, 120]);
  } finally { crawl.stop(); await new Promise((r) => setTimeout(r, 200)); db.close(); stateDb.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});
