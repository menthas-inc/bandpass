// The Mac's crawl service after the handover (spec 024 AC-20, AC-27, AC-28, AC-30): it holds no queue; the page's asks pass
// through to the server with the operator's key, which never reaches a page; the old worker routes say where the queue went.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { Queue } from "../../server/queue.mjs";
import { RateController } from "../../server/rate.mjs";
import { after, readMarker } from "./after.mjs";

const KEY = "k".repeat(43);
function rig(answers = {}) {
  const calls = [];
  const call = async (cfg, method, route, body) => { calls.push({ key: cfg.key, method, route, body }); return answers[`${method} ${route}`] ?? { status: 200, body: { ok: true } }; };
  return { calls, handle: after({ cfg: { server: "https://server.test", key: KEY }, call, from: 832_147 }) };
}

test("the marker is the handover's last id, and nothing else counts as one", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bpa-"));
  assert.equal(readMarker(dir), null);
  fs.writeFileSync(path.join(dir, "HANDED_OVER"), "832147\n"); assert.equal(readMarker(dir), 832_147);
  fs.writeFileSync(path.join(dir, "HANDED_OVER"), "soon"); assert.throws(() => readMarker(dir), /HANDED_OVER/);   // a marker that cannot be read stops the service: it must not start a queue
  fs.rmSync(dir, { recursive: true });
});

test("the old worker routes and the routes that read or copied the Mac's answers say the queue is on the server", async () => {
  const { handle, calls } = rig();
  for (const [m, p] of [["GET", "/api/next"], ["POST", "/api/result"], ["GET", "/api/answers"], ["POST", "/api/snapshot"], ["POST", "/api/policy/status"], ["POST", "/api/agents"], ["POST", "/api/run"]]) {
    const r = await handle(m, p, "", undefined);
    assert.deepEqual([r.status, /server since the handover \(answer 832147\)/.test(r.body.error)], [410, true], `${m} ${p}`);
  }
  assert.equal(calls.length, 0);
});

test("the page's asks pass through to the server's routes with the operator's key, and the key is in no answer", async () => {
  const { handle, calls } = rig({ "GET /crawl/state": { status: 200, body: { worker: { connected: true } } }, "GET /crawl/job?id=7": { status: 404, body: { error: "no such job" } } });
  const s = await handle("GET", "/api/state", "", undefined);
  assert.deepEqual(s, { status: 200, body: { worker: { connected: true }, handedOver: 832_147 } });
  await handle("POST", "/api/rate", "", { action: "pause" });
  await handle("GET", "/api/policy", "", undefined); await handle("POST", "/api/policy", "", { depth_max: 3 });
  await handle("GET", "/api/jobs", "?requester=me&limit=5", undefined); await handle("POST", "/api/jobs", "", [{ endpoint: "band_details", params: { band_id: 1 } }]);
  assert.deepEqual(await handle("GET", "/api/jobs/7", "", undefined), { status: 404, body: { error: "no such job" } });
  assert.deepEqual(calls.map((c) => `${c.method} ${c.route}`), ["GET /crawl/state", "POST /crawl/rate", "GET /crawl/policy", "POST /crawl/policy", "GET /crawl/jobs?requester=me&limit=5", "POST /crawl/jobs", "GET /crawl/job?id=7"]);
  assert.deepEqual(calls[1].body, { action: "pause" });
  for (const c of calls) assert.equal(c.key, KEY);
  assert.ok(!JSON.stringify(s).includes(KEY));
});

test("POST /api/jobs answers ids as it always did, and a server that is away is a 502, not a hang", async () => {
  const { handle } = rig({ "POST /crawl/jobs": { status: 200, body: { ids: [4, 5] } } });
  assert.deepEqual(await handle("POST", "/api/jobs", "", [{}]), { status: 200, body: { ids: [4, 5] } });
  const down = after({ cfg: { server: "https://server.test", key: KEY }, call: async () => { throw new Error("offline"); }, from: 1 });
  assert.deepEqual(await down("GET", "/api/state", "", undefined), { status: 502, body: { error: "the server did not answer" } });
  const none = after({ cfg: null, call: async () => ({}), from: 1 });
  assert.deepEqual(await none("GET", "/api/state", "", undefined), { status: 404, body: { error: "no server is set" } });
});

test("anything else is left to the service's own routes", async () => {
  const { handle } = rig();
  for (const p of ["/", "/api/nights", "/api/graph", "/api/recs", "/api/scenes", "/api/devlog", "/fonts/x.woff2"]) assert.equal(await handle("GET", p, "", undefined), null, p);
});

// The service itself, on a scratch folder: with the marker it writes nothing to the crawl's database and starts no queue.
test("with the marker the service opens the crawl's database read-only and its file is left byte for byte (024 AC-28)", { timeout: 30_000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bpa-")); const home = fs.mkdtempSync(path.join(os.tmpdir(), "bph-"));
  const db = new DatabaseSync(path.join(dir, "crawl.db")); const q = new Queue(db, new RateController());
  q.enqueue({ endpoint: "band_details", params: { band_id: 1 } }); db.exec("pragma wal_checkpoint(truncate)"); db.close();
  fs.writeFileSync(path.join(dir, "HANDED_OVER"), "1");
  const sum = () => createHash("sha256").update(fs.readFileSync(path.join(dir, "crawl.db"))).digest("hex"); const before = sum();
  const port = 20_000 + Math.floor(Math.random() * 20_000);
  const child = spawn(process.execPath, [fileURLToPath(new URL("./server.mjs", import.meta.url))], { env: { PATH: process.env.PATH, HOME: home, PORT: String(port), BANDPASS_CRAWL_DATA: dir }, stdio: ["ignore", "pipe", "pipe"] });
  try {
    let up = false; for (let i = 0; i < 100 && !up; i++) { await new Promise((r) => setTimeout(r, 100)); up = await fetch(`http://127.0.0.1:${port}/api/next`).then(() => true, () => false); }
    assert.ok(up, "the service did not start");
    assert.equal((await fetch(`http://127.0.0.1:${port}/api/next`)).status, 410);
    assert.equal((await fetch(`http://127.0.0.1:${port}/api/result`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })).status, 410);
    assert.equal((await fetch(`http://127.0.0.1:${port}/api/state`)).status, 404);   // no server is set in this scratch home
    assert.equal((await fetch(`http://127.0.0.1:${port}/`)).status, 200);            // the page itself is still served
  } finally { child.kill(); await new Promise((r) => child.on("exit", r)); }
  assert.equal(sum(), before);
  assert.deepEqual(fs.readdirSync(dir).filter((f) => f.startsWith("crawl.db")).sort(), ["crawl.db"]);   // no -wal, no -shm: nothing opened it to write
  fs.rmSync(dir, { recursive: true }); fs.rmSync(home, { recursive: true });
});

// 2026-12-02, the person's word: the Mac's copy of the crawl's database is deleted. The service is the page; it must come up without the file.
test("with the marker and no crawl.db at all the service still starts and serves the page", { timeout: 30_000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bpa-")); const home = fs.mkdtempSync(path.join(os.tmpdir(), "bph-"));
  fs.writeFileSync(path.join(dir, "HANDED_OVER"), "838824");
  const port = 20_000 + Math.floor(Math.random() * 20_000);
  const child = spawn(process.execPath, [fileURLToPath(new URL("./server.mjs", import.meta.url))], { env: { PATH: process.env.PATH, HOME: home, PORT: String(port), BANDPASS_CRAWL_DATA: dir }, stdio: ["ignore", "pipe", "pipe"] });
  try {
    let up = false; for (let i = 0; i < 100 && !up; i++) { await new Promise((r) => setTimeout(r, 100)); up = await fetch(`http://127.0.0.1:${port}/api/next`).then(() => true, () => false); }
    assert.ok(up, "the service did not start");
    assert.equal((await fetch(`http://127.0.0.1:${port}/api/next`)).status, 410);
    assert.equal((await fetch(`http://127.0.0.1:${port}/`)).status, 200);
    assert.equal((await fetch(`http://127.0.0.1:${port}/api/state`)).status, 404);
  } finally { child.kill(); await new Promise((r) => child.on("exit", r)); }
  assert.deepEqual(fs.readdirSync(dir), ["HANDED_OVER"]);   // and it made no database of its own
  fs.rmSync(dir, { recursive: true }); fs.rmSync(home, { recursive: true });
});

// 2026-12-03, the tidy-up: this service holds no queue on any machine, marker or not. On a folder with nothing in it, it is
// still only the page, and it makes no database.
test("with no marker and no database the service is the page alone: it makes nothing in its data folder", { timeout: 30_000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bpa-")); const home = fs.mkdtempSync(path.join(os.tmpdir(), "bph-"));
  const port = 20_000 + Math.floor(Math.random() * 20_000);
  const child = spawn(process.execPath, [fileURLToPath(new URL("./server.mjs", import.meta.url))], { env: { PATH: process.env.PATH, HOME: home, PORT: String(port), BANDPASS_CRAWL_DATA: dir }, stdio: ["ignore", "pipe", "pipe"] });
  try {
    let up = false; for (let i = 0; i < 100 && !up; i++) { await new Promise((r) => setTimeout(r, 100)); up = await fetch(`http://127.0.0.1:${port}/api/next`).then(() => true, () => false); }
    assert.ok(up, "the service did not start");
    const gone = await fetch(`http://127.0.0.1:${port}/api/next`);
    assert.equal(gone.status, 410);
    assert.equal((await gone.json()).error, "the queue is on the Bandpass server");
    assert.equal((await fetch(`http://127.0.0.1:${port}/`)).status, 200);
    assert.equal((await fetch(`http://127.0.0.1:${port}/api/snapshot`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })).status, 410);
  } finally { child.kill(); await new Promise((r) => child.on("exit", r)); }
  assert.deepEqual(fs.readdirSync(dir), []);
  fs.rmSync(dir, { recursive: true }); fs.rmSync(home, { recursive: true });
});

test("the service's own file names no queue, no rate and no database", () => {
  const src = fs.readFileSync(fileURLToPath(new URL("./server.mjs", import.meta.url)), "utf8");
  assert.doesNotMatch(src, /DatabaseSync|new Queue|RateController|startUploader|startListed|snapshot\(|crawl\.db"/);
});
