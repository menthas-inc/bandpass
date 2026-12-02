// The handover (spec 024 AC-19): the Mac stops being the writer of answer ids, for good, and says from which id the
// Bandpass server carries on. Run by the person, on the Mac, with the crawl service up and no worker asking it:
//   node ml/crawler/handover.mjs prepare   pauses the Mac's queue, waits for the call that is out, uploads what is left,
//                                          and once the Mac, the ledger and the server agree writes the marker (HANDED_OVER)
//   (restart the crawl service, which then holds no queue; stop the old planner)
//   node ml/crawler/handover.mjs check     the service is on the marker; settles crawl.db's file and records its checksum
// It prints the three variables to set on the server; setting them is the person's step. There is no way back: an id the
// server gives out can never be the Mac's again.
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { readMarker } from "./after.mjs";
import { Uploader, call, drain, openLedger, openReadOnly, readConfig, report } from "./upload.mjs";

const DAY = 86_400_000;
const KIND = "case when endpoint = 'collectors' then 'buyer list' when params like '%older_than_token%' then 'deeper page' when endpoint = 'collection_items' then 'first page' when endpoint = 'tralbum_details' then 'details' else endpoint end";

/** The rate as it travels (server/crawl.mjs `carriedRate`): its times as lengths, without the windows a new clock cannot use. */
export function carried(rate, now) {
  const { pausedUntil, lastCallAt, lastStepAt, recent: _recent, okTimes: _ok, floorMs: _floor, events, ...rest } = rate;
  void _recent; void _ok; void _floor;
  return { ...rest, events: (events ?? []).slice(-15), pauseLeftMs: Math.max(0, (pausedUntil ?? 0) - now), sinceLastCallMs: lastCallAt === null || lastCallAt === undefined ? null : now - lastCallAt, sinceLastStepMs: lastStepAt === null || lastStepAt === undefined ? null : now - lastStepAt };
}
const variables = (lastId, rate) => ["On the Bandpass server, set:", "  BANDPASS_CRAWL=on", `  BANDPASS_CRAWL_FROM=${lastId}`, ...(rate ? [`  BANDPASS_CRAWL_RATE=${JSON.stringify(rate)}`] : []), "  BANDPASS_WORKER_KEY=<the worker's own key, 32 characters or more>"];

/** `local(method, path, body)` asks the Mac's crawl service; `drain()` uploads what waits ("done" or why it stopped); `report()` is the upload's, with `lastId`. */
export async function prepare({ dataDir, local, drain, report, now = Date.now, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), log = console.log }) {
  if (readMarker(dataDir) !== null) throw new Error("already handed over: HANDED_OVER is there");
  const db = new DatabaseSync(path.join(dataDir, "crawl.db"), { readOnly: true });
  let rate, waiting;
  try {
    // The rate first, as the crawl left it: this command's own pause, below, is not part of it.
    rate = carried(JSON.parse(db.prepare("select v from kv where k = 'rate'").get().v), now());
    waiting = db.prepare(`select coalesce(requester, '(none)') requester, ${KIND} kind, count(*) n from jobs where state = 'queued' group by 1, 2 order by n desc, 1`).all().map((r) => ({ ...r }));
  } finally { db.close(); }
  await local("POST", "/api/rate", { action: "pause", ms: DAY });
  let out = 1;
  for (let i = 0; i < 90 && out > 0; i++) { out = (await local("GET", "/api/state")).body?.queue?.running ?? 1; if (out > 0) await sleep(1_000); }
  if (out > 0) throw new Error("a call is still out after ninety seconds: nothing was handed over (the queue stays paused; resume it on the page)");
  const end = await drain();
  if (end !== "done") throw new Error(`the upload stopped: ${end}`);
  const r = await report();
  for (const l of r.lines) log(l);
  if (!r.ok) throw new Error("the Mac, the ledger and the server do not agree: nothing was handed over");
  fs.writeFileSync(path.join(dataDir, "HANDED_OVER.json"), JSON.stringify({ lastId: r.lastId, at: now(), rate, waiting }, null, 1));
  fs.writeFileSync(path.join(dataDir, "HANDED_OVER"), `${r.lastId}\n`);
  log(`\nHanded over at answer ${r.lastId}. Jobs that were waiting on the Mac are dropped; the planner asks again for its own:`);
  for (const w of waiting) log(`  ${w.requester.padEnd(16)} ${w.kind.padEnd(14)} ${w.n}`);
  log("\nNow restart the crawl service (it comes back holding no queue) and stop the old planner, then run: node ml/crawler/handover.mjs check\n");
  for (const l of variables(r.lastId, rate)) log(l);
  return { lastId: r.lastId, rate, waiting };
}

export async function check({ dataDir, local, log = console.log }) {
  const lastId = readMarker(dataDir);
  if (lastId === null) throw new Error("no handover: HANDED_OVER is not there");
  if ((await local("GET", "/api/next")).status !== 410) throw new Error("the crawl service still holds the queue: restart it so it reads the marker");
  // The journal folded into the one file, so that file is the whole database and its checksum means something. No answer changes.
  const db = new DatabaseSync(path.join(dataDir, "crawl.db")); try { db.exec("pragma wal_checkpoint(truncate)"); } finally { db.close(); }
  const h = createHash("sha256"); const fd = fs.openSync(path.join(dataDir, "crawl.db"), "r"); const buf = Buffer.alloc(1 << 20);
  try { for (let n; (n = fs.readSync(fd, buf, 0, buf.length, null)) > 0;) h.update(buf.subarray(0, n)); } finally { fs.closeSync(fd); }
  const sha256 = h.digest("hex");
  fs.writeFileSync(path.join(dataDir, "HANDED_OVER.sha256"), `${sha256}  crawl.db\n`);
  log(`crawl.db is settled: sha256 ${sha256}`);
  let kept = null; try { kept = JSON.parse(fs.readFileSync(path.join(dataDir, "HANDED_OVER.json"), "utf8")); } catch { /* an older marker: the id alone */ }
  for (const l of variables(lastId, kept?.rate)) log(l);
  return { lastId, sha256 };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dataDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "data");
  const local = async (method, p, body) => { const r = await fetch(`http://127.0.0.1:8787${p}`, { method, ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}) }); return { status: r.status, body: await r.json().catch(() => null) }; };
  const cfg = readConfig();
  const sides = () => ({ db: openReadOnly(path.join(dataDir, "crawl.db")), ledger: openLedger(path.join(dataDir, "upload.db")) });
  const cmd = process.argv[2];
  try {
    if (cmd === "prepare") {
      if (!cfg) throw new Error("no server is set (~/.config/bandpass/upload.env)");
      await prepare({ dataDir, local,
        drain: () => { const s = sides(); return drain(new Uploader({ ...s, post: (rows) => call(cfg, "POST", "/crawl/responses", { rows }) })); },
        report: async () => { const s = sides(); const server = await call(cfg, "GET", "/crawl/status").then((r) => (r.status === 200 ? r.body : null), () => null); return { ...report({ ...s, server }), lastId: s.db.prepare("select coalesce(max(id), 0) id from responses").get().id }; } });
    } else if (cmd === "check") await check({ dataDir, local });
    else { console.error("usage: node ml/crawler/handover.mjs prepare | check"); process.exit(2); }
  } catch (e) { console.error(`handover: ${e.message}`); process.exit(1); }
}
