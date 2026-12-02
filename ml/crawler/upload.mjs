// The upload to the Bandpass server (spec 006 slice A): every stored answer goes up once, in id order, stripped of
// stream addresses, of private and hidden items and of what an answer says about the viewer (AC-3, BP-3). An answer
// counts as there only when the server's checksum of the batch is the one computed here (AC-4), and that is written
// to a ledger of its own, upload.db: this file never writes to crawl.db, which it opens read-only. Nothing is removed
// from the Mac here; that is slice E.
// Report: node ml/crawler/upload.mjs report
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { deflateSync } from "node:zlib";
import { fileURLToPath, pathToFileURL } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { readBody, trim } from "../../server/queue.mjs";
import { GUARD, strip } from "../../server/guard.mjs";
import { CHUNK, rollups } from "../../server/seal.mjs";
import { sha, batchSha } from "../../server/wire.mjs";

// ---- what leaves ----
/**
 * An answer's text as it leaves the Mac. A removal list, not a keep list: the Mac will one day let go of its copy, and a
 * keep list loses for good every field nobody thought to name (`trim` is already the keep list for fan pages and buyer lists).
 * `trim` runs again on an `ok` answer only: on an error answer it would turn the body into an empty list. Everything else
 * applies to any answer that is JSON, an error answer included; one nothing was taken from leaves byte for byte as stored.
 */
export function forUpload(endpoint, outcome, text) {
  const ok = outcome === "ok";
  let b; try { b = JSON.parse(ok ? trim(endpoint, text) : text); } catch { b = undefined; }
  let out = text;
  if (b && typeof b === "object") {
    const removed = strip(endpoint, b);
    if (ok || removed) out = JSON.stringify(b);
  }
  if (GUARD.test(out)) throw new Error("a stream address is left in the answer");
  return out;
}

/** A stored row as it goes over the wire. An error names the id and the endpoint, never the body. */
export function prepare(r, { requesters = [], priority = null } = {}) {
  let text;
  try { text = forUpload(r.endpoint, r.outcome, readBody(r.body)); }
  catch (e) { throw new Error(`response ${r.id} (${r.endpoint}): ${/stream address/.test(e?.message) ? e.message : "the stored body could not be read"}`); }
  return { id: r.id, endpoint: r.endpoint, key: r.key, params: r.params, fetched_at: r.fetched_at, status: r.status, ms: r.ms, outcome: r.outcome,
    requesters, priority, body: deflateSync(text).toString("base64"), sha: sha(text) };
}

// ---- the two files ----
export const openReadOnly = (file) => new DatabaseSync(file, { readOnly: true });
export function openLedger(file) {
  const db = new DatabaseSync(file);
  db.exec("pragma journal_mode = wal; pragma synchronous = full; create table if not exists uploaded(id integer primary key, sha text not null, acked_at integer not null);");
  return db;
}

// ---- the uploader ----
const RETRY_MS = 30_000;
const RETRY_MAX_MS = 15 * 60_000;

export class Uploader {
  constructor({ db, ledger, post, now = Date.now, batchRows = 500, batchBytes = 6 * 1024 * 1024 }) {
    Object.assign(this, { db, ledger, post, now, batchRows, batchBytes });
    this.stopped = null; this.failures = 0;
  }
  ackedId() { return this.ledger.prepare("select coalesce(max(id), 0) id from uploaded").get().id; }
  /** For the dashboard (AC-6). */
  state() {
    const ackedId = this.ackedId();
    return { ackedId, waiting: this.db.prepare("select count(*) n from responses where id > ?").get(ackedId).n,
      lastAckAt: this.ledger.prepare("select max(acked_at) at from uploaded").get().at, stopped: this.stopped };
  }
  /** Whether less than a full batch waits. A read that fails (the crawl's writer mid-checkpoint) says yes: the rest is the retry. */
  short() { try { return this.state().waiting < this.batchRows; } catch { return true; } }
  stop(why) { this.stopped = why; return { stopped: why }; }
  retry() { const retryMs = Math.min(RETRY_MS * 2 ** this.failures, RETRY_MAX_MS); this.failures++; return { retryMs }; }

  /** One batch: `{ sent }`, `{ idle }`, `{ retryMs }` when the server cannot be reached, `{ stopped }` when a person has to look. */
  async step() {
    if (this.stopped) return { stopped: this.stopped };
    // A read that fails (the crawl's writer mid-checkpoint, say) is tried again like an unreachable server; only what a person
    // has to look at stops the upload.
    let rows, jobs;
    try {
      rows = this.db.prepare("select id, endpoint, key, params, fetched_at, status, ms, outcome, body from responses where id > ? order by id limit ?").all(this.ackedId(), this.batchRows);
      jobs = rows.length ? this.db.prepare("select response_id rid, requester, priority from jobs where response_id >= ? and response_id <= ? order by id").all(rows[0].id, rows.at(-1).id) : [];
    } catch { return this.retry(); }
    if (!rows.length) return { idle: true };
    // Who asked for each answer: the job that fetched it comes first (the dataset build reads its requester and priority,
    // ml/dataset/build.py), then every later job that reused it. shortcut: `jobs` has no index on response_id, so this is one
    // scan of the table a batch (a few hundred batches in all, then one every five minutes); add the index if the first upload crawls.
    const meta = new Map();
    for (const j of jobs) {
      if (!meta.has(j.rid)) meta.set(j.rid, { requesters: [], priority: j.priority });
      const m = meta.get(j.rid);
      if (j.requester && !m.requesters.includes(j.requester)) m.requesters.push(j.requester);
    }
    const wire = []; let bytes = 0;
    try {
      for (const [i, r] of rows.entries()) {
        // Preparing a batch is a second of parsing and deflating; the crawl service's queue answers in between.
        if (i % 25 === 24) await new Promise((go) => setImmediate(go));
        const w = prepare(r, meta.get(r.id));
        const size = JSON.stringify(w).length;   // the whole row as it travels, so the server's body limit is never a surprise
        if (wire.length && bytes + size > this.batchBytes) break;
        wire.push(w); bytes += size;
      }
    } catch (e) { return this.stop(e.message); }
    const span = `${wire[0].id} to ${wire.at(-1).id}`;
    let res; try { res = await this.post(wire); } catch { return this.retry(); }
    if (res.status === 200) {
      // No answer of the server's alone counts: the checksum has to be the one computed here, over what was sent.
      if (res.body?.sha !== batchSha(wire) || res.body.stored + res.body.known !== wire.length) return this.stop(`the server's checksum or count for answers ${span} is not the one computed here`);
      const at = this.now(); const put = this.ledger.prepare("insert or ignore into uploaded(id, sha, acked_at) values (?,?,?)");
      this.ledger.exec("begin");
      try { for (const w of wire) put.run(w.id, w.sha, at); this.ledger.exec("commit"); } catch (e) { this.ledger.exec("rollback"); throw e; }
      this.failures = 0;
      return { sent: wire.length };
    }
    if (res.status === 409) return this.stop(`the server holds a different answer under an id in ${span}: this is not the crawl it was filled from`);
    if (res.status === 401) return this.stop("the server refused the upload key");
    if (res.status >= 500 || res.status === 429) return this.retry();
    return this.stop(`the server refused answers ${span} (status ${res.status})`);
  }

  /**
   * Until the upload stops. Batch after batch only while a full one waits (catching up); otherwise one request every five
   * minutes with whatever the crawl added, never a request an answer. The backoff when the server is away. Nothing is lost
   * by the wait: the Mac holds every answer, and the ledger says which are confirmed.
   */
  async run({ sleep = (ms) => new Promise((r) => setTimeout(r, ms)), idleMs = 300_000 } = {}) {
    for (;;) {
      const r = await this.step();
      if (r.stopped) return;
      if (r.retryMs) await sleep(r.retryMs);
      else if (r.idle || this.short()) await sleep(idleMs);
    }
  }
}

/**
 * The upload on its own, outside the crawl service: batch after batch until nothing waits, then "done"; or the reason it
 * stopped. For the first upload of what exists (AC-6), which can then run without restarting the crawl. Two uploaders at once
 * are harmless: the server keeps an id once and the ledger takes a row once.
 */
export async function drain(u, { sleep = (ms) => new Promise((r) => setTimeout(r, ms)), log = console.log, every = 20 } = {}) {
  for (let n = 1; ; n++) {
    const r = await u.step();
    if (r.stopped) return r.stopped;
    if (r.idle) return "done";
    if (r.retryMs) { log(`the server did not answer; trying again in ${Math.round(r.retryMs / 1000)} s`); await sleep(r.retryMs); continue; }
    if (n % every === 0) { const st = u.state(); log(`${st.ackedId} of ${st.ackedId + st.waiting}`); }
  }
}

// ---- settings and the wire ----
/** The NAME=value lines of a settings file outside the repo; empty when there is none. */
export function envFile(file) {
  const f = {};
  try { for (const line of fs.readFileSync(file, "utf8").split("\n")) { const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line); if (m) f[m[1]] = m[2].replace(/^(['"])(.*)\1$/, "$2"); } } catch { /* no file */ }
  return f;
}
/** The server's address and the upload key, from the environment or ~/.config/bandpass/upload.env; never from the repo. https only. */
export function readConfig(env = process.env, file = path.join(os.homedir(), ".config", "bandpass", "upload.env")) {
  const f = envFile(file);
  const server = env.BANDPASS_SERVER ?? f.BANDPASS_SERVER; const key = env.BANDPASS_UPLOAD_KEY ?? f.BANDPASS_UPLOAD_KEY;
  if (!server || !key) return null;
  let u; try { u = new URL(server); } catch { return null; }
  return u.protocol === "https:" ? { server: u.origin, key } : null;
}
/** One call to the Bandpass server with the upload key: https only (readConfig), no redirect followed. */
export const call = async ({ server, key }, method, route, body) => {
  const r = await fetch(server + route, { method, redirect: "error", signal: AbortSignal.timeout(120_000),
    headers: { Authorization: `Bearer ${key}`, ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json().catch(() => null) };
};

/** Started by the crawl service. Null when no server is set: the crawl then runs exactly as before. */
export function startUploader(dataDir, cfg = readConfig()) {
  if (!cfg) return null;
  const u = new Uploader({ db: openReadOnly(path.join(dataDir, "crawl.db")), ledger: openLedger(path.join(dataDir, "upload.db")), post: (rows) => call(cfg, "POST", "/crawl/responses", { rows }) });
  u.run().catch((e) => { u.stop(`the uploader failed: ${String(e?.code ?? e?.name ?? "error")}`); });
  return u;
}

// ---- the ledger beside what the server has read of its own (spec 022 AC-33) ----
export const span = (c) => [c * CHUNK, c * CHUNK + CHUNK - 1];
/** What the ledger records of a chunk, as the server's `Archive.check` would give it. */
export function ledgerChunk(ledger, c) {
  const h = createHash("sha256"); let count = 0;
  for (const r of ledger.prepare("select id, sha from uploaded where id >= ? and id <= ? order by id").iterate(...span(c))) { h.update(`${r.id}:${r.sha}\n`); count++; }
  return { count, rollup: h.digest("hex") };
}
const HOUR = 3_600_000;
/** Once a day: the server says, as one figure, what it has read of its own answers and found right; the ledger gives the same or it does not. */
export class Agreement {
  constructor({ ledger, status, now = Date.now }) { Object.assign(this, { ledger, status, now, seen: null, next: 0, running: false }); }
  /** `{ at, ok, lastId }`, or null before the first. */
  state() { return this.seen; }
  async tick() {
    if (this.running || this.now() < this.next) return;
    this.running = true; this.next = this.now() + HOUR;
    try {
      const check = (await this.status())?.check; const top = this.ledger.prepare("select coalesce(max(id), -1) id from uploaded").get().id;
      if (!check || !Number.isSafeInteger(check.through) || span(check.through)[1] > top) return;
      const rolls = [];
      for (let c = 0; c <= check.through; c++) { rolls.push(ledgerChunk(this.ledger, c).rollup); if (c % 50 === 49) await new Promise((r) => setImmediate(r)); }
      this.seen = { at: this.now(), ok: rollups(rolls) === check.rollups, lastId: span(check.through)[1] };
      if (this.seen.ok) this.next = this.now() + 24 * HOUR;
    } catch { /* asked again in an hour */ } finally { this.running = false; }
  }
}

// ---- the report (AC-6) ----
const said = (c) => `${c.count} answer${c.count === 1 ? "" : "s"}, the last is ${c.maxId}`;
/**
 * The Mac, the ledger and the server side by side. `server` is the server's `/crawl/status`, or null when it did not answer.
 * `upTo` (spec 024 AC-30): the handover id. After it the server stores answers of its own and is never equal again, so the
 * report is frozen there: the Mac and the ledger must agree, and the server must have reached that id.
 */
export function report({ db, ledger, server, upTo = null }) {
  const mac = db.prepare("select count(*) count, coalesce(max(id), 0) maxId from responses").get();
  const led = ledger.prepare("select count(*) count, coalesce(max(id), 0) maxId from uploaded").get();
  const same = (a, b) => a.count === b.count && a.maxId === b.maxId;
  if (upTo !== null) {
    const ok = Boolean(server) && same(mac, led) && mac.maxId === upTo && server.maxId >= upTo;
    return { ok, lines: [`On the Mac: ${said(mac)}`, `Confirmed by checksum: ${said(led)}`, `On the server: ${server ? said(server) : "no answer from the server"}`,
      ok ? `Frozen at the handover (answer ${upTo}): the Mac and the ledger agree, and the server has carried on from there.` : `They do not agree up to the handover (answer ${upTo}).`] };
  }
  const ok = Boolean(server) && same(mac, led) && same(led, server);
  const waits = mac.count - led.count;
  return { ok, lines: [`On the Mac: ${said(mac)}`, `Confirmed by checksum: ${said(led)}`, `On the server: ${server ? said(server) : "no answer from the server"}`,
    ok ? "They agree." : waits > 0 ? `They do not agree: ${waits} answer${waits === 1 ? " waits" : "s wait"} to be uploaded.` : "They do not agree."] };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const cmd = process.argv[2];
  if (cmd !== "report" && cmd !== "run") { console.error("usage: node ml/crawler/upload.mjs report | run"); process.exit(2); }
  const DATA = path.join(path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), "data");
  const cfg = readConfig();
  const db = openReadOnly(path.join(DATA, "crawl.db")); const ledger = openLedger(path.join(DATA, "upload.db"));
  if (cmd === "run") {
    if (!cfg) { console.error("No server is set (~/.config/bandpass/upload.env)."); process.exit(2); }
    const end = await drain(new Uploader({ db, ledger, post: (rows) => call(cfg, "POST", "/crawl/responses", { rows }) }));
    if (end !== "done") { console.error(`The upload stopped: ${end}`); process.exit(1); }
  }
  const server = cfg ? await call(cfg, "GET", "/crawl/status").then((r) => (r.status === 200 ? r.body : null), () => null) : null;
  // After the handover (the marker beside the data) the report is frozen at its id.
  const marker = path.join(DATA, "HANDED_OVER");
  const r = report({ db, ledger, server, upTo: fs.existsSync(marker) ? Number(fs.readFileSync(marker, "utf8").trim()) : null });
  console.log(r.lines.join("\n")); if (!cfg) console.log("No server is set (~/.config/bandpass/upload.env).");
  process.exit(r.ok ? 0 : 1);
}
