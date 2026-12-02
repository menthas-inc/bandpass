// The trial's tooling (spec 024 task 0.6). Reads the crawl's database read-only; writes nothing to it.
//   node ml/crawler/trial.mjs report <since>     since: an ISO time or milliseconds; prints before and during, side by side
//   node ml/crawler/trial.mjs jobs               prints the 140 hand-added jobs for the seven quiet endpoints
//   node ml/crawler/trial.mjs jobs --post        and adds them through the crawl service (requester `trial`)
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { DatabaseSync } from "node:sqlite";

const LAST = 1_000;
const median = (xs) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
const tally = (rows, key) => { const o = {}; for (const r of rows) o[r[key]] = (o[r[key]] ?? 0) + 1; return o; };

/** One endpoint's answers and failed jobs as counts, the share that were `ok`, and the median time of those. */
function endpointOf(answers, failed) {
  const ok = answers.filter((a) => a.outcome === "ok"); const client = answers.length - ok.length;
  const total = answers.length + failed.length;
  return { ok: ok.length, client, failed: tally(failed, "error"), okShare: total ? Math.round((ok.length / total) * 1000) / 1000 : null, medianMs: median(ok.map((a) => a.ms)) };
}

/**
 * The crawl before `since` (the last thousand calls, and each endpoint's last thousand answers) and from it on.
 * Every call's outcome is in `calls`, without its endpoint; an endpoint's own figures come from its stored answers
 * (ok and client) and its failed jobs. `trouble` counts the challenges and 429s from `since` on: the trial's stop rule.
 */
export function report(db, since) {
  const all = (sql, ...a) => db.prepare(sql).all(...a);
  const names = all("select distinct endpoint from responses union select distinct endpoint from jobs where state = 'failed'").map((r) => r.endpoint);
  const calls = (rows) => ({ total: rows.length, outcomes: tally(rows, "outcome") });
  const side = (during) => {
    const endpoints = {};
    for (const e of names) {
      const answers = during ? all("select outcome, ms, fetched_at at from responses where endpoint = ? and fetched_at >= ?", e, since)
        : all("select outcome, ms, fetched_at at from responses where endpoint = ? and fetched_at < ? order by fetched_at desc limit ?", e, since, LAST);
      const from = during ? since : Math.min(since, ...answers.map((a) => a.at));
      const failed = all(`select error from jobs where endpoint = ? and state = 'failed' and done_at >= ? ${during ? "" : "and done_at < ?"}`, e, from, ...(during ? [] : [since]));
      if (answers.length || failed.length) endpoints[e] = endpointOf(answers, failed);
    }
    return { calls: calls(during ? all("select outcome from calls where at >= ?", since) : all("select outcome from calls where at < ? order by at desc limit ?", since, LAST)), endpoints };
  };
  return { before: side(false), during: side(true), trouble: db.prepare("select count(*) n from calls where at >= ? and outcome in ('rate', 'challenge')").get(since).n };
}

const PER = 20;
const TAGS = ["electronic", "rock", "ambient", "jazz", "hip-hop-rap", "experimental", "metal", "folk", "punk", "techno"];
/** The newest stored asks of an endpoint, as params, each different by `key`, first-page asks only. */
function newest(db, endpoint, key, n) {
  const seen = new Set(); const out = [];
  for (const r of db.prepare("select params from responses where endpoint = ? order by id desc limit 5000").iterate(endpoint)) {
    const p = JSON.parse(r.params); const k = key(p);
    if (p.older_than_token !== undefined || seen.has(k)) continue;
    seen.add(k); out.push(p);
    if (out.length === n) break;
  }
  return out;
}

/**
 * Twenty jobs for each endpoint the planner no longer asks for (it asks almost only for a fan's collection and a release's
 * details), so the trial sees all nine. Ids come from answers the crawl already holds; good for a minute, so each is a real call.
 */
export function trialJobs(db) {
  const fans = newest(db, "collection_items", (p) => p.fan_id, PER).map((p) => p.fan_id);
  const releases = newest(db, "tralbum_details", (p) => p.band_id, PER);
  const job = (endpoint, params) => ({ endpoint, params, pages: 1, priority: 10, max_age_s: 60, requester: "trial" });
  return [
    ...["wishlist_items", "following_fans", "followers", "following_bands"].flatMap((e) => fans.map((fan_id) => job(e, { fan_id }))),
    ...releases.map((p) => job("band_details", { band_id: p.band_id })),
    ...releases.map((p) => job("collectors", { tralbum_type: p.tralbum_type, tralbum_id: p.tralbum_id })),
    ...TAGS.flatMap((t) => ["top", "new"].map((slice) => job("discover", { tag_norm_names: [t], slice }))),
  ];
}

const pct = (n, total) => (total ? `${((n / total) * 100).toFixed(1)}%` : "-");
function print(r) {
  for (const [name, s] of [["before (the last thousand)", r.before], ["during", r.during]]) {
    console.log(`\n${name}: ${s.calls.total} calls  ${Object.entries(s.calls.outcomes).map(([o, n]) => `${o} ${n} (${pct(n, s.calls.total)})`).join("  ")}`);
    for (const [e, x] of Object.entries(s.endpoints).sort()) console.log(`  ${e.padEnd(18)} ok ${String(x.ok).padStart(5)}  client ${String(x.client).padStart(4)}  failed ${JSON.stringify(x.failed)}  ok share ${x.okShare ?? "-"}  median ${x.medianMs ?? "-"} ms`);
  }
  console.log(`\nchallenges and 429s during: ${r.trouble}${r.trouble ? "  <- the trial stops" : ""}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [cmd, arg] = process.argv.slice(2);
  const db = new DatabaseSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "data", "crawl.db"), { readOnly: true });
  if (cmd === "report") {
    const since = /^\d+$/.test(arg ?? "") ? Number(arg) : Date.parse(arg);
    if (!Number.isFinite(since)) { console.error("usage: node ml/crawler/trial.mjs report <ISO time or ms>"); process.exit(2); }
    print(report(db, since));
  } else if (cmd === "jobs") {
    const jobs = trialJobs(db);
    if (arg === "--post") {
      const r = await fetch("http://127.0.0.1:8787/api/jobs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(jobs) });
      console.log(`${r.status}: ${jobs.length} jobs added as requester trial`);
    } else console.log(JSON.stringify(jobs, null, 1));
  } else { console.error("usage: node ml/crawler/trial.mjs report <since> | jobs [--post]"); process.exit(2); }
}
