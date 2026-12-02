// The handover (spec 024 AC-19, AC-24, AC-28): one writer of answer ids at any moment. Every side is a stand-in here; the
// crawl's database is a scratch one.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Queue } from "../../server/queue.mjs";
import { RateController } from "../../server/rate.mjs";
import { carried, check, prepare } from "./handover.mjs";

const NOW = 1_800_000_000_000;
function scratch({ paused = false } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bph-")); const db = new DatabaseSync(path.join(dir, "crawl.db")); db.exec("pragma journal_mode = wal;");
  const rate = new RateController({ intervalMs: 1_700, ceilingMs: 1_250, baselineMs: 300, lastCallAt: NOW - 4_000, lastStepAt: NOW - 60_000 });
  if (paused) rate.trouble("rate", NOW - 600_000);   // a trouble pause with twenty minutes left
  const q = new Queue(db, rate, { now: () => NOW });
  q.enqueue([{ endpoint: "collection_items", params: { fan_id: 1 }, requester: "bg-ring1" }, { endpoint: "collection_items", params: { fan_id: 2 }, requester: "bg-ring1" }, { endpoint: "band_details", params: { band_id: 3 }, requester: "r6" }]);
  db.prepare("insert into kv(k, v) values ('rate', ?) on conflict(k) do update set v = excluded.v").run(JSON.stringify(rate.toJSON()));
  db.close();
  return dir;
}
function sides(dir, o = {}) {
  const did = []; const said = [];
  return { did, said, deps: { dataDir: dir, now: () => NOW, log: (l) => said.push(l),
    local: async (method, p, body) => { did.push(`${method} ${p}${body ? ` ${JSON.stringify(body)}` : ""}`); if (p === "/api/state") return { status: 200, body: { queue: { running: o.running?.shift() ?? 0 } } }; if (p === "/api/next") return { status: o.next ?? 410, body: {} }; return { status: 200, body: {} }; },
    drain: async () => { did.push("drain"); return o.drain ?? "done"; },
    report: async () => { did.push("report"); return o.report ?? { ok: true, lines: ["They agree."], lastId: 832_147 }; },
    sleep: async () => {} } };
}

test("the rate is carried as lengths, not as the Mac's clock: a trouble pause by what is left of it, the last call by how long ago", () => {
  const r = new RateController({ intervalMs: 1_700, ceilingMs: 1_250, baselineMs: 300, lastCallAt: NOW - 4_000, lastStepAt: NOW - 60_000 });
  r.events.push({ at: 1, type: "ramp" }); r.recent.push({ at: 1, outcome: "ok", ms: 5 });
  const c = carried(r.toJSON(), NOW);
  assert.deepEqual([c.intervalMs, c.ceilingMs, c.baselineMs, c.pauseLeftMs, c.sinceLastCallMs, c.sinceLastStepMs, c.events.length], [1_700, 1_250, 300, 0, 4_000, 60_000, 1]);
  for (const k of ["pausedUntil", "lastCallAt", "lastStepAt", "recent", "okTimes"]) assert.ok(!(k in c), k);
  r.trouble("rate", NOW - 600_000);
  assert.equal(carried(r.toJSON(), NOW).pauseLeftMs, 1_200_000);
});

test("prepare stops the Mac's queue, waits for the call that is out, uploads the rest, and writes the marker only once all three sides agree", async () => {
  const dir = scratch(); const { deps, did, said } = sides(dir, { running: [1, 1, 0] });
  const out = await prepare(deps);
  assert.deepEqual(did, ['POST /api/rate {"action":"pause","ms":86400000}', "GET /api/state", "GET /api/state", "GET /api/state", "drain", "report"]);
  assert.equal(fs.readFileSync(path.join(dir, "HANDED_OVER"), "utf8").trim(), "832147");
  assert.equal(out.lastId, 832_147);
  // The rate as it was before this command's own pause: nothing of that pause is carried.
  assert.deepEqual([out.rate.intervalMs, out.rate.pauseLeftMs], [1_700, 0]);
  assert.deepEqual(out.waiting, [{ requester: "bg-ring1", kind: "first page", n: 2 }, { requester: "r6", kind: "band_details", n: 1 }]);
  const text = said.join("\n");
  assert.match(text, /BANDPASS_CRAWL=on/); assert.match(text, /BANDPASS_CRAWL_FROM=832147/); assert.match(text, /BANDPASS_CRAWL_RATE=\{/);
  assert.match(text, /bg-ring1 +first page +2/);
  fs.rmSync(dir, { recursive: true });
});

test("a trouble pause still running when the handover starts is carried by what is left of it", async () => {
  const dir = scratch({ paused: true }); const { deps } = sides(dir);
  assert.equal((await prepare(deps)).rate.pauseLeftMs, 1_200_000);
  fs.rmSync(dir, { recursive: true });
});

test("prepare writes no marker when the sides do not agree, the upload stops, a call never comes back, or one is already there", async () => {
  for (const [o, why] of [[{ report: { ok: false, lines: ["They do not agree."], lastId: 5 } }, /do not agree/], [{ drain: "the server refused the upload key" }, /upload stopped/], [{ running: Array(500).fill(1) }, /still out/]]) {
    const dir = scratch(); const { deps } = sides(dir, o);
    await assert.rejects(prepare(deps), why);
    assert.equal(fs.existsSync(path.join(dir, "HANDED_OVER")), false);
    fs.rmSync(dir, { recursive: true });
  }
  const dir = scratch(); fs.writeFileSync(path.join(dir, "HANDED_OVER"), "5"); const { deps, did } = sides(dir);
  await assert.rejects(prepare(deps), /already handed over/);
  assert.deepEqual(did, []);
  fs.rmSync(dir, { recursive: true });
});

test("check wants the service restarted on the marker, then settles the database's file and records its checksum (024 AC-28)", async () => {
  const dir = scratch(); fs.writeFileSync(path.join(dir, "HANDED_OVER"), "832147");
  await assert.rejects(check(sides(dir, { next: 200 }).deps), /still holds the queue/);
  assert.equal(fs.existsSync(path.join(dir, "HANDED_OVER.sha256")), false);
  const { deps, said } = sides(dir);
  const out = await check(deps);
  assert.match(out.sha256, /^[0-9a-f]{64}$/);
  assert.equal(fs.readFileSync(path.join(dir, "HANDED_OVER.sha256"), "utf8").trim(), `${out.sha256}  crawl.db`);
  assert.deepEqual(fs.readdirSync(dir).filter((f) => f.startsWith("crawl.db")).sort(), ["crawl.db"]);   // the journal is folded in: the one file is the whole database
  assert.match(said.join("\n"), /BANDPASS_CRAWL_FROM=832147/);
  await assert.rejects(check({ ...deps, dataDir: scratch() }), /no handover/);
  fs.rmSync(dir, { recursive: true });
});
