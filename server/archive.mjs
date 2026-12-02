// The crawl's archive on the server (spec 006 slice A): every answer the Mac uploads, once, under the Mac's own
// response id. Rows are only ever added: there is no update and no delete here, and no route offers one (AC-5).
import { createHash } from "node:crypto";
import { deflateSync, inflateSync } from "node:zlib";
import { Refused, sha, batchSha } from "./wire.mjs";

/** The table alone, as a chunk of the bucket's copy holds it (seal.mjs). */
export const TABLE = `create table if not exists responses(id integer primary key, endpoint text not null, key text not null, params text not null,
  fetched_at integer not null, status integer not null, ms integer not null, outcome text not null,
  requesters text not null, priority integer, body blob not null, sha text not null);`;
export const COLUMNS = ["id", "endpoint", "key", "params", "fetched_at", "status", "ms", "outcome", "requesters", "priority", "body", "sha"];
const SCHEMA = `${TABLE}
create index if not exists responses_key on responses(key, fetched_at);
create index if not exists responses_endpoint on responses(endpoint, fetched_at);
`;
export const MAX_ROWS = 500;
const MAX_TEXT = 64 * 1024 * 1024;   // one answer inflated; the largest stored today is a few megabytes
const MAX_BATCH_TEXT = 256 * 1024 * 1024;   // a batch inflated: inflating is synchronous, so a batch cannot hold the one process for long
const OUTCOMES = new Set(["ok", "client"]);   // what the crawl keeps (ml/crawler/queue.mjs result())

const bad = (message) => { throw new Refused(400, message); };
const int = (v) => Number.isSafeInteger(v) && v >= 0;
const str = (v, max) => typeof v === "string" && v.length > 0 && v.length <= max;

/** A wire row checked and inflated, or a 400. The message names the id and the field, never the body. */
function parse(r, budget) {
  if (!r || typeof r !== "object") bad("a row must be an object");
  if (!Number.isSafeInteger(r.id) || r.id <= 0) bad("a row needs a positive integer id");
  const at = `response ${r.id}`;
  if (!str(r.endpoint, 64)) bad(`${at}: endpoint`);
  if (!str(r.key, 4_000)) bad(`${at}: key`);
  if (!str(r.params, 4_000)) bad(`${at}: params`);
  for (const k of ["fetched_at", "status", "ms"]) if (!int(r[k])) bad(`${at}: ${k}`);
  if (!OUTCOMES.has(r.outcome)) bad(`${at}: outcome`);
  if (!Array.isArray(r.requesters) || r.requesters.length > 50 || !r.requesters.every((q) => str(q, 80))) bad(`${at}: requesters`);
  if (r.priority !== null && !Number.isSafeInteger(r.priority)) bad(`${at}: priority`);
  if (typeof r.sha !== "string" || !/^[0-9a-f]{64}$/.test(r.sha)) bad(`${at}: sha`);
  if (typeof r.body !== "string") bad(`${at}: body`);
  const body = Buffer.from(r.body, "base64");
  let text; try { text = inflateSync(body, { maxOutputLength: MAX_TEXT }).toString("utf8"); } catch { bad(`${at}: body does not inflate`); }
  if ((budget.left -= text.length) < 0) bad(`${at}: the batch inflates past its limit`);
  if (sha(text) !== r.sha) bad(`${at}: the text does not match its checksum`);
  return { ...r, body };
}

export class Archive {
  constructor(db, { maxBatchText = MAX_BATCH_TEXT } = {}) {
    this.db = db; this.maxBatchText = maxBatchText; db.exec(SCHEMA);
    /** Spec 024: the last id the Mac uploaded, once the crawl is the server's (main.mjs sets it); no upload may go above it. */
    this.ceiling = null;
  }

  /**
   * One answer of the server's own crawl (spec 024), under the id after the highest: the id it got. No transaction of its
   * own: the queue stores an answer, its record and its job's end as one (server/queue.mjs `result`).
   */
  add({ endpoint, key, params, fetched_at, status, ms, outcome, requesters, priority, text }) {
    if (!OUTCOMES.has(outcome)) bad("outcome");
    const id = this.db.prepare("select coalesce(max(id), 0) + 1 id from responses").get().id;
    this.db.prepare("insert into responses(id, endpoint, key, params, fetched_at, status, ms, outcome, requesters, priority, body, sha) values (?,?,?,?,?,?,?,?,?,?,?,?)")
      .run(id, endpoint, key, params, fetched_at, status, ms, outcome, JSON.stringify(requesters), priority, deflateSync(text), sha(text));
    return id;
  }

  /** A batch in, whole or not at all: `{ stored, known, maxId, sha }`. A known id with another checksum is a 409. */
  store(rows) {
    if (!Array.isArray(rows) || rows.length === 0 || rows.length > MAX_ROWS) bad(`a batch is 1 to ${MAX_ROWS} rows`);
    const budget = { left: this.maxBatchText };
    const parsed = rows.map((r) => parse(r, budget));
    if (new Set(parsed.map((r) => r.id)).size !== parsed.length) bad("an id appears twice in the batch");
    // One writer of ids (024 AC-13): above the handover id, an answer is the server's own or it is nobody's.
    const over = this.ceiling === null ? null : parsed.find((r) => r.id > this.ceiling);
    if (over) throw new Refused(409, `response ${over.id} is above the handover id ${this.ceiling}: the crawl is the server's now`);
    const known = this.db.prepare("select sha from responses where id = ?");
    const insert = this.db.prepare("insert into responses(id, endpoint, key, params, fetched_at, status, ms, outcome, requesters, priority, body, sha) values (?,?,?,?,?,?,?,?,?,?,?,?)");
    let stored = 0;
    this.db.exec("begin immediate");
    try {
      for (const r of parsed) {
        const have = known.get(r.id);
        if (have) { if (have.sha !== r.sha) throw new Refused(409, `response ${r.id} is already stored with another checksum`); continue; }
        insert.run(r.id, r.endpoint, r.key, r.params, r.fetched_at, r.status, r.ms, r.outcome, JSON.stringify(r.requesters), r.priority, r.body, r.sha);
        stored++;
      }
      this.db.exec("commit");
    } catch (e) { this.db.exec("rollback"); throw e; }
    return { stored, known: parsed.length - stored, maxId: this.status().maxId, sha: batchSha(parsed) };
  }

  status() { const r = this.db.prepare("select coalesce(max(id), 0) maxId, count(*) count from responses").get(); return { maxId: r.maxId, count: r.count }; }

  /** The stored answers of an id range as they are stored, for the bucket's copy (spec 022): read at once, a chunk at a time. */
  rows(from, to) { return this.db.prepare(`select ${COLUMNS.join(", ")} from responses where id >= ? and id <= ? order by id`).all(from, to); }

  /** The count and the checksum of the stored answers in an id range, as `batchSha` would give it: the restore drill compares it with the Mac's ledger. */
  check(from = 0, to = Number.MAX_SAFE_INTEGER) {
    const h = createHash("sha256"); let count = 0, minId = 0, maxId = 0;
    for (const r of this.db.prepare("select id, sha from responses where id >= ? and id <= ? order by id").iterate(from, to)) { h.update(`${r.id}:${r.sha}\n`); if (!count++) minId = r.id; maxId = r.id; }
    return { count, minId, maxId, sha: h.digest("hex") };
  }

  /** One answer with its text, for the restore drill and the tests. */
  get(id) {
    const r = this.db.prepare("select id, endpoint, outcome, requesters, priority, body, sha from responses where id = ?").get(id);
    return r ? { id: r.id, endpoint: r.endpoint, outcome: r.outcome, requesters: JSON.parse(r.requesters), priority: r.priority, text: inflateSync(r.body).toString("utf8"), sha: r.sha } : null;
  }
}
