// The Mac lets go of what the server holds (spec 006 slice E, AC-33 and AC-34): the body of an answer is removed only when
// the ledger (upload.db) says the server acknowledged it more than 30 days ago, the checksum of the body as it would be
// uploaded today is the ledger's, and the next page's cursor is kept beside it. Everything else in the row stays: endpoint,
// key, params, time fetched, status, outcome, cursor. It prints what goes and what stays and does nothing without --yes.
// RUN BY THE PERSON, BY HAND, with the crawl service stopped; a run that is not from a terminal is refused until a hand run
// has left its marker beside the ledger. A removed body is '' and cannot be brought back from this Mac.
// The ledger alone is not believed: the server is asked what it holds now (GET /crawl/status), and a server holding fewer
// answers than the ledger records (one restored from an older backup, say) stops the removal.
//   node ml/crawler/let-go.mjs <crawl.db> <upload.db>          what it would remove and keep (opens both read-only)
//   node ml/crawler/let-go.mjs <crawl.db> <upload.db> --yes    removes
// The file does not shrink: the freed pages are reused by the answers that come after.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { readBody } from "../../server/queue.mjs";
import { call, forUpload, readConfig } from "./upload.mjs";
import { CHUNK } from "../../server/seal.mjs";
import { sha } from "../../server/wire.mjs";

const DAY = 86_400_000;
const KEEP_DAYS = 30;
const BATCH = 1_000;
const n = (x) => x.toLocaleString("en");
const answers = (x) => `${n(x)} answer${x === 1 ? "" : "s"}`;

/** The last id the copy in the bucket covers (spec 022 AC-4: backlog.json, written by backlog.mjs), or null when it is not marked done. */
function copiedTo(file) { try { const { through } = JSON.parse(fs.readFileSync(file, "utf8")); return Number.isInteger(through) ? (through + 1) * CHUNK - 1 : null; } catch { return null; } }

/** `{ remove, removed, keep: { recent, notUploaded, mismatch, noCursor, notCopied }, gone }`. Throws, with nothing removed, when it must not run. */
export function letGo({ dbFile, ledgerFile, marker, copied, server = null, yes = false, byHand = false, now = Date.now(), log = console.log }) {
  if (yes && !byHand && !fs.existsSync(marker)) throw new Error("the first removal is run by hand, from a terminal: nothing was removed");
  const acked = new Map(); let ackedMax = 0;
  { const l = new DatabaseSync(ledgerFile, { readOnly: true }); try { for (const r of l.prepare("select id, sha, acked_at from uploaded").all()) { acked.set(r.id, r); ackedMax = Math.max(ackedMax, r.id); } } finally { l.close(); } }
  // `server` is its /crawl/status, asked just now. It must hold at least what the ledger records.
  const held = Boolean(server) && server.count >= acked.size && server.maxId >= ackedMax;
  log(server ? `The server holds ${n(server.count)} answers, the last is ${server.maxId}; the ledger records ${n(acked.size)}, the last is ${ackedMax}.` : "The server did not answer.");
  const upto = copiedTo(copied);
  if (upto === null) log("The archive is not copied to the bucket yet (node ml/crawler/backlog.mjs run).");
  if (yes && upto === null) throw new Error("the archive is not copied to the bucket: nothing was removed");
  if (yes && !held) throw new Error("the server does not hold what the ledger records: nothing was removed");
  const keep = { recent: 0, notUploaded: 0, mismatch: 0, noCursor: 0, notCopied: 0 }; const ids = []; let gone = 0, bytes = 0;
  const db = new DatabaseSync(dbFile, { readOnly: true });
  try {
    if (!db.prepare("pragma table_info(responses)").all().some((c) => c.name === "next")) throw new Error("this database keeps no cursors yet (ml/crawler/cursor-fill.mjs): nothing was removed");
    const page = db.prepare(`select id, endpoint, outcome, body, next from responses where id > ? order by id limit ${BATCH}`);
    for (let last = 0, rows; (rows = page.all(last)).length; last = rows.at(-1).id) for (const r of rows) {
      if (!r.body.length) { gone++; continue; }
      const a = acked.get(r.id);
      // The checksum is of the body as it leaves the Mac (upload.mjs forUpload); one that can no longer be prepared is kept.
      const same = () => { try { return sha(forUpload(r.endpoint, r.outcome, readBody(r.body))) === a.sha; } catch { return false; } };
      if (!a) keep.notUploaded++;
      else if (a.acked_at > now - KEEP_DAYS * DAY) keep.recent++;
      else if (r.next === null) keep.noCursor++;
      else if (!same()) keep.mismatch++;
      else if (r.id > (upto ?? -1)) keep.notCopied++;
      else { ids.push(r.id); bytes += r.body.length; }
    }
  } finally { db.close(); }
  const kept = keep.recent + keep.notUploaded + keep.mismatch + keep.noCursor + keep.notCopied;
  log(`Will remove the bodies of ${answers(ids.length)}${ids.length ? ` (ids ${ids[0]} to ${ids.at(-1)}, ${(bytes / 1e9).toFixed(2)} GB stored)` : ""}: the server acknowledged each more than ${KEEP_DAYS} days ago and its checksum is the ledger's.`);
  log(`Will keep ${n(kept)}: ${n(keep.recent)} acknowledged less than ${KEEP_DAYS} days ago, ${n(keep.notUploaded)} not uploaded, ${n(keep.mismatch)} whose checksum is not the ledger's, ${n(keep.noCursor)} with no cursor kept, ${n(keep.notCopied)} past what the bucket's copy covers.`);
  log(`${answers(gone)} already ${gone === 1 ? "has" : "have"} no body here. Every answer keeps its endpoint, key, params, time fetched, status, outcome and next page's cursor.`);
  if (!yes) { log("Nothing was removed. To remove them: the same command with --yes."); return { remove: ids.length, removed: 0, keep, gone }; }
  const rw = new DatabaseSync(dbFile);
  try {
    rw.exec("pragma busy_timeout = 10000");
    const put = rw.prepare("update responses set body = '' where id = ?");
    for (let i = 0; i < ids.length; i += BATCH) {
      rw.exec("begin immediate");
      try { for (const id of ids.slice(i, i + BATCH)) put.run(id); rw.exec("commit"); } catch (e) { rw.exec("rollback"); throw e; }
    }
  } finally { rw.close(); }
  if (byHand && !fs.existsSync(marker)) fs.writeFileSync(marker, `${new Date(now).toISOString()} the first removal, by hand: ${ids.length} bodies\n`);
  log(`Removed the bodies of ${answers(ids.length)}.`);
  return { remove: ids.length, removed: ids.length, keep, gone };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [dbFile, ledgerFile, flag] = process.argv.slice(2);
  if (!dbFile || !ledgerFile || (flag && flag !== "--yes")) { console.error("usage: node ml/crawler/let-go.mjs <crawl.db> <upload.db> [--yes]"); process.exit(2); }
  try {
    const cfg = readConfig();
    const server = cfg ? await call(cfg, "GET", "/crawl/status").then((r) => (r.status === 200 ? r.body : null), () => null) : null;
    letGo({ dbFile, ledgerFile, server, marker: path.join(path.dirname(path.resolve(ledgerFile)), "let-go.first-hand-run"), copied: path.join(path.dirname(path.resolve(ledgerFile)), "backlog.json"), yes: flag === "--yes", byHand: Boolean(process.stdin.isTTY && process.stdout.isTTY) });
  } catch (e) { console.error(e.message); process.exit(1); }
}
