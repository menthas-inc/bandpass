// The crawl database, compacted (ml/AFTER-R3.md step 3): a new file with every table copied as is, and every response
// body trimmed (ok fan pages and buyer lists) and deflated, exactly as the service now stores new answers.
// Run with the crawl service stopped:
//   node ml/crawler/compact.mjs build  <src.db> <dst.db>
//   node ml/crawler/compact.mjs verify <src.db> <dst.db>   (row for row; exits 1 on the first difference)
// Never deletes or changes src; the person deletes it after the switch.
import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { deflateSync } from "node:zlib";
import { trim, readBody } from "../../server/queue.mjs";

const BATCH = 2_000;
const stored = (r) => typeof r.body === "string" ? deflateSync(r.outcome === "ok" ? trim(r.endpoint, r.body) : r.body) : r.body;   // already compact: as is
const expected = (r) => { const t = readBody(r.body); return r.outcome === "ok" ? trim(r.endpoint, t) : t; };
const cols = (db, t) => db.prepare(`pragma table_info(${t})`).all().map((c) => c.name);
const tables = (db) => db.prepare("select name, sql from sqlite_master where type = 'table' and name not like 'sqlite_%' order by name").all();

export function build(src, dst, log = console.log) {
  if (fs.existsSync(dst)) throw new Error(`${dst} exists: refusing to overwrite`);
  const S = new DatabaseSync(src, { readOnly: true });
  // 006 slice E: a body the Mac let go of is ''. Deflated here it would look like an answer again, so such a file is not compacted.
  if (S.prepare("select 1 from responses where length(body) = 0 limit 1").get()) { S.close(); throw new Error(`${src} has answers whose bodies were removed: refusing to compact it`); }
  const D = new DatabaseSync(dst);
  for (const { sql } of tables(S)) D.exec(sql);
  for (const { name } of tables(S)) {
    const c = cols(S, name), ins = D.prepare(`insert into ${name}(${c.join(",")}) values (${c.map(() => "?").join(",")})`);
    const page = S.prepare(`select rowid as _r, * from ${name} where rowid > ? order by rowid limit ${BATCH}`);
    let last = 0, n = 0, bytes = 0;
    for (;;) {
      const rows = page.all(last);
      if (!rows.length) break;
      D.exec("begin");
      for (const r of rows) {
        if (name === "responses") r.body = stored(r);
        if (name === "responses") bytes += r.body.length;
        ins.run(...c.map((k) => r[k]));
      }
      D.exec("commit");
      last = rows.at(-1)._r; n += rows.length;
      if (name === "responses" && n % 20_000 < BATCH) log(`responses ${n.toLocaleString()} (${(bytes / 1e9).toFixed(2)} GB stored)`);
    }
    log(`${name}: ${n.toLocaleString()} rows`);
  }
  for (const { sql } of S.prepare("select sql from sqlite_master where type = 'index' and sql is not null").all()) D.exec(sql);
  D.exec("pragma journal_mode = wal");
  S.close(); D.close();
}

export function verify(src, dst, log = console.log) {
  const S = new DatabaseSync(src, { readOnly: true }), D = new DatabaseSync(dst, { readOnly: true });
  const fail = (m) => { throw new Error(`verify: ${m}`); };
  for (const { name } of tables(S)) {
    const c = cols(S, name);
    if (c.join() !== cols(D, name).join()) fail(`${name}: columns differ`);
    const ps = S.prepare(`select rowid as _r, * from ${name} where rowid > ? order by rowid limit ${BATCH}`);
    const pd = D.prepare(`select rowid as _r, * from ${name} where rowid > ? order by rowid limit ${BATCH}`);
    let last = 0, n = 0;
    for (;;) {
      const a = ps.all(last), b = pd.all(last);
      if (a.length !== b.length) fail(`${name}: row count differs after rowid ${last}`);
      if (!a.length) break;
      for (let i = 0; i < a.length; i++) {
        const x = a[i], y = b[i];
        for (const k of ["_r", ...c]) if (k !== "body" || name !== "responses") { if (JSON.stringify(x[k]) !== JSON.stringify(y[k])) fail(`${name} rowid ${x._r}: ${k} differs`); }
        if (name !== "responses") continue;
        const got = readBody(y.body);
        if (got !== expected(x)) fail(`responses ${x.id}: body is not the trimmed original`);
        // Independent of trim(): every kept item field has the original's value, and no item is lost.
        if (x.outcome === "ok" && (x.endpoint === "collection_items" || x.endpoint === "wishlist_items")) {
          const o = JSON.parse(readBody(x.body)).items ?? [], g = JSON.parse(got).items ?? [];
          if (o.length !== g.length) fail(`responses ${x.id}: item count differs`);
          g.forEach((it, j) => { for (const [k, v] of Object.entries(it)) if (JSON.stringify(o[j][k]) !== JSON.stringify(v)) fail(`responses ${x.id} item ${j}: ${k} differs`); });
        }
      }
      last = a.at(-1)._r; n += a.length;
    }
    log(`${name}: ${n.toLocaleString()} rows identical`);
  }
  S.close(); D.close();
  return true;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [mode, src, dst] = process.argv.slice(2);
  try { ({ build, verify })[mode](src, dst); console.log(`${mode} done`); } catch (e) { console.error(e.message); process.exit(1); }
}
