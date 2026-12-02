// The one-time fill of responses.next (spec 006 slice E, AC-33): the next page's cursor, computed from each stored body
// while the bodies are still here, so a paged read can carry on after they go. It adds the column when it is missing.
// The database is named on the command line, never assumed: rehearse on a copy, then the person runs it on crawl.db
// with the crawl service stopped (two writers on one SQLite file take turns badly), and starts the service again after.
//   node ml/crawler/cursor-fill.mjs <crawl.db> --dry-run   counts only, opens the file read-only
//   node ml/crawler/cursor-fill.mjs <crawl.db>             adds the column and fills it; safe to run again
//   node ml/crawler/cursor-fill.mjs <crawl.db> --check     every cursor against its body; exits 1 on any difference
import { pathToFileURL } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { cursorOf, nextPage, readBody } from "../../server/queue.mjs";

const BATCH = 1_000;
const hasNext = (db) => db.prepare("pragma table_info(responses)").all().some((c) => c.name === "next");
const computed = (r) => cursorOf(r.endpoint, nextPage(r.endpoint, JSON.parse(r.params), readBody(r.body)));
/** Every answer in id order, a batch at a time, each batch in `around` (a transaction, or nothing). */
function each(db, cols, visit, around = (f) => f()) {
  const page = db.prepare(`select id, endpoint, params, body, ${cols} from responses where id > ? order by id limit ${BATCH}`);
  for (let last = 0; ;) {
    const rows = page.all(last);
    if (!rows.length) return;
    around(() => rows.forEach(visit));
    last = rows.at(-1).id;
  }
}

/** `{ answers, already, more, end, gone }`: with a cursor already, given a next page, given '' (the read ends there), and without a body to read. */
export function fill(file, { dryRun = false, log = console.log } = {}) {
  const db = new DatabaseSync(file, { readOnly: dryRun });
  try {
    db.exec("pragma busy_timeout = 10000");
    let has = hasNext(db);
    if (!has && !dryRun) { db.exec("alter table responses add column next text"); has = true; }
    const put = dryRun ? null : db.prepare("update responses set next = ? where id = ? and next is null");
    const n = { answers: 0, already: 0, more: 0, end: 0, gone: 0 };
    const tx = (f) => { db.exec("begin immediate"); try { f(); db.exec("commit"); } catch (e) { db.exec("rollback"); throw e; } };
    each(db, has ? "next" : "null next", (r) => {
      n.answers++;
      if (r.next !== null) return void n.already++;
      if (!r.body.length) return void n.gone++;
      const c = computed(r);
      n[c ? "more" : "end"]++;
      put?.run(c, r.id);
      if (n.answers % 50_000 === 0) log(`${n.answers.toLocaleString()} answers read`);
    }, dryRun ? undefined : tx);
    log(`${n.answers.toLocaleString()} answers: ${n.already.toLocaleString()} had a cursor, ${n.more.toLocaleString()} ${dryRun ? "would get" : "got"} a next page, ${n.end.toLocaleString()} end there, ${n.gone.toLocaleString()} have no body to read`);
    return n;
  } finally { db.close(); }
}

/** Every stored cursor against what its body says. `{ same, differ, missing, gone }`; `differ` and `missing` must be 0. */
export function check(file, { log = console.log } = {}) {
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    if (!hasNext(db)) throw new Error("this database has no next column yet");
    const n = { same: 0, differ: 0, missing: 0, gone: 0 };
    each(db, "next", (r) => {
      if (!r.body.length) return void n.gone++;
      const k = r.next === null ? "missing" : r.next === computed(r) ? "same" : "differ";
      if (k !== "same" && n.differ + n.missing < 20) log(`response ${r.id} (${r.endpoint}): cursor ${k}`);
      n[k]++;
    });
    log(`${n.same.toLocaleString()} cursors are what their bodies say, ${n.differ.toLocaleString()} differ, ${n.missing.toLocaleString()} bodies have no cursor, ${n.gone.toLocaleString()} answers have no body`);
    return n;
  } finally { db.close(); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [file, flag] = process.argv.slice(2);
  if (!file || (flag && flag !== "--dry-run" && flag !== "--check")) { console.error("usage: node ml/crawler/cursor-fill.mjs <crawl.db> [--dry-run | --check]"); process.exit(2); }
  try {
    if (flag === "--check") { const n = check(file); process.exit(n.differ || n.missing ? 1 : 0); }
    fill(file, { dryRun: flag === "--dry-run" });
  } catch (e) { console.error(e.message); process.exit(1); }
}
