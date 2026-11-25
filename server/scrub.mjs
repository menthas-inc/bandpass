// The standing check (spec 022 AC-33). Every move is checked as it happens; this looks at what is at rest. Each file in the bucket
// is read back once it is written, and each is read again within thirty days, for ever: the file against its list, every answer in
// it against its own checksum, and the server's own answers of the same ids against theirs and against the file's. It only says
// what it finds: which copy is the good one is for a person to decide.
import fs from "node:fs";
import path from "node:path";
import { inflateSync } from "node:zlib";
import { CHUNK, chunkName, inspect, rollups } from "./seal.mjs";
import { sha } from "./wire.mjs";

const MINUTE = 60_000, DAY = 86_400_000, PERIOD = 30 * DAY, AGAIN = 30 * MINUTE;
const MAX_FILE = 256 * 1024 * 1024, SLICE = 25;
const turn = () => new Promise((resolve) => setImmediate(resolve));
/** What is wrong, as ids and kinds; never a word of an answer. */
class Bad extends Error {}

export class Scrub {
  /** `sealed()`: the last id the bucket's copy reaches, or null. */
  constructor({ archive, bucket, db, dir, sealed, now = Date.now, log = console.log }) {
    Object.assign(this, { archive, bucket, db, dir, sealed, now, log, running: false, until: 0, failures: 0 });
    db.exec("create table if not exists scrub(chunk integer primary key, at integer not null, rollup text not null, bad text)");
    fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  }
  #last() { const id = this.sealed(); return id === null ? -1 : Math.floor((id + 1) / CHUNK) - 1; }

  /** For the nights page. */
  state() {
    const r = this.db.prepare("select count(*) n, min(at) oldest from scrub").get();
    return { checked: r.n, of: this.#last() + 1, oldest: r.oldest, bad: this.db.prepare("select chunk, bad why from scrub where bad is not null order by chunk limit 5").all().map((b) => ({ ...b })), failures: this.failures };
  }
  /** One figure over what this server has read of its own and found right, from the first file to the first it has not: the Mac holds it against its ledger. */
  figure() {
    const rolls = [];
    for (const r of this.db.prepare("select chunk, rollup, bad from scrub order by chunk").iterate()) { if (r.chunk !== rolls.length || r.bad !== null) break; rolls.push(r.rollup); }
    return rolls.length ? { through: rolls.length - 1, rollups: rollups(rolls) } : null;
  }

  /** The next to read: one never read, then one that was wrong a day ago, then the longest unread when its time has come. */
  #next() {
    const last = this.#last(); if (last < 0) return null;
    const never = this.db.prepare("with recursive c(n) as (select 0 union all select n + 1 from c where n < ?) select n from c where n not in (select chunk from scrub) limit 1").get(last);
    if (never) return never.n;
    const wrong = this.db.prepare("select chunk from scrub where bad is not null and at <= ? order by at limit 1").get(this.now() - DAY);
    if (wrong) return wrong.chunk;
    const newest = this.db.prepare("select max(at) at from scrub").get().at;
    return this.now() - newest >= PERIOD / (last + 1) ? this.db.prepare("select chunk from scrub order by at, chunk limit 1").get().chunk : null;
  }

  /** Called every minute: one file when one is due. Never throws, and never two at once. */
  async tick() {
    if (this.running || this.now() < this.until) return;
    this.running = true;
    try {
      const c = this.#next(); if (c === null) return;
      let why = null, roll = "";
      try { roll = await this.#check(c); } catch (e) { if (!(e instanceof Bad)) throw e; why = e.message; this.log(`scrub chunk=${c} ${why}`); }
      this.db.prepare("insert or replace into scrub(chunk, at, rollup, bad) values (?,?,?,?)").run(c, this.now(), roll, why); this.failures = 0;
    } catch (e) {
      this.failures++; this.until = this.now() + AGAIN; this.log(`scrub failed ${/^bucket: /.test(e?.message) ? e.message : String(e?.code ?? e?.name ?? "error")}`);
    } finally {
      for (const f of fs.readdirSync(this.dir)) fs.rmSync(path.join(this.dir, f), { force: true });
      this.running = false;
    }
  }

  async #check(c) {
    const from = c * CHUNK, to = from + CHUNK - 1, file = path.join(this.dir, `c${c}.db`);
    const bytes = await this.bucket.get(`${chunkName(c)}.json`); if (!bytes) throw new Bad("its list is not there");
    let list; try { list = JSON.parse(bytes.toString()); } catch { throw new Bad("its list is not one"); }
    const got = await this.bucket.get(`${chunkName(c)}.db`, { to: file, max: MAX_FILE }); if (!got) throw new Bad("the file is not there");
    if (got.sha256 !== list?.sha256) throw new Bad("the file is not the one its list names");
    let held = null; try { held = inspect(file); } catch { /* not a database */ }
    if (!held) throw new Bad("the file is not a chunk");
    if (held.rollup !== list.rollup) throw new Bad("the file's answers are not the ones its list names");
    await this.#texts(inspect(file, (db) => db.prepare("select id, body, sha from responses order by id").all()), "in the file");
    const own = this.archive.check(from, to);
    if (own.sha !== list.rollup) throw new Bad("the server's answers are not the file's");
    await this.#texts(this.archive.rows(from, to), "on the server");
    return own.sha;
  }
  async #texts(rows, where) {
    for (const [i, r] of rows.entries()) {
      if (i % SLICE === SLICE - 1) await turn();
      let text = null; try { text = inflateSync(r.body).toString("utf8"); } catch { /* said below */ }
      if (text === null || sha(text) !== r.sha) throw new Bad(`answer ${r.id} ${where} is not the one its checksum names`);
    }
  }
}
