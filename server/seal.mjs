// The archive's copy in the bucket (spec 022 slice A): a chunk of a thousand ids, the dataset build's own (ml/dataset/build.py
// CHUNK), written once as a small SQLite file the build can read, with a list of what it holds beside it. The server seals a
// chunk when the archive holds its last id or one past it (the Mac uploads in id order, so nothing lands behind); the Mac
// wrote the backlog with the same functions (its tool, removed 2026-12-03), and only once that is marked done does the server add.
// Two hands' files are not equal byte for byte (the requesters grow, deflate differs), so what is compared is the roll-up
// over each answer's id and checksum. It comes back with: node server/seal.mjs restore <dir> <out.db> [upto]
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { inflateSync } from "node:zlib";
import { pathToFileURL } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { Archive, COLUMNS, TABLE } from "./archive.mjs";
import { unclean } from "./guard.mjs";
import { sha } from "./wire.mjs";

export const CHUNK = 1000;
export const PREFIX = "v1/";
/** The key the lock was proved on by the backlog's copy: nothing else under the prefix is ever written over or deleted by this code. */
export const PROBE = `${PREFIX}lock-probe.json`;
export const MARK = `${PREFIX}backlog.json`;
const MAX_FILE = 256 * 1024 * 1024;   // a chunk is about 13 MB
const MINUTE = 60_000;
const DAY = 86_400_000;
const WAIT_MAX = 30 * MINUTE;
const SLICE = 25;                     // answers inflated and checked before the loop is given back
export const chunkName = (c) => `${PREFIX}c${String(c).padStart(6, "0")}`;
const numberOf = (name) => Number(/c(\d{6})\.json$/.exec(name)?.[1] ?? NaN);
const ends = (c) => ({ from: c * CHUNK, to: c * CHUNK + CHUNK - 1 });
const turn = () => new Promise((resolve) => setImmediate(resolve));
const COLS = COLUMNS.join(", ");

/** What a person has to look at: ids and kinds, never a word of an answer. */
export class Stop extends Error {}
const roll = () => { const h = createHash("sha256"); return { add: (r) => h.update(`${r.id}:${r.sha}\n`), end: () => h.digest("hex") }; };
/** One checksum for a run of chunks: the hash of their roll-ups, in order. */
export const rollups = (list) => sha(list.map((x) => `${x}\n`).join(""));
const fileSha = (file) => { const h = createHash("sha256"); const fd = fs.openSync(file, "r"); try { const b = Buffer.alloc(1 << 20); for (let n; (n = fs.readSync(fd, b)) > 0;) h.update(b.subarray(0, n)); } finally { fs.closeSync(fd); } return h.digest("hex"); };

/** One chunk as a file, every answer checked (AC-5) on the way: `{ from, to, count, size, sha256, rollup }`. A bad answer is a Stop. */
export async function writeChunk(file, c, rows) {
  const { from, to } = ends(c);
  fs.rmSync(file, { force: true });
  const db = new DatabaseSync(file); const h = roll();
  try {
    db.exec(`pragma page_size = 4096; pragma journal_mode = off; pragma synchronous = off; ${TABLE} begin`);
    const put = db.prepare(`insert into responses(${COLS}) values (${COLUMNS.map(() => "?").join(",")})`);
    for (const [i, r] of rows.entries()) {
      if (i % SLICE === SLICE - 1) await turn();
      const at = `answer ${r.id} (${r.endpoint})`;
      if (r.id < from || r.id > to) throw new Stop(`${at}: not of chunk ${c}`);
      let text; try { text = inflateSync(r.body).toString("utf8"); } catch { throw new Stop(`${at}: the body does not inflate`); }
      if (sha(text) !== r.sha) throw new Stop(`${at}: the text is not the one its checksum names`);
      const bad = unclean(r.endpoint, text);
      if (bad) throw new Stop(`${at}: ${bad}`);
      put.run(...COLUMNS.map((k) => r[k])); h.add(r);
    }
    db.exec("commit; vacuum");
  } finally { db.close(); }
  return { from, to, count: rows.length, size: fs.statSync(file).size, sha256: fileSha(file), rollup: h.end() };
}

/** A chunk file is one table and nothing that runs: it came from the bucket, and is read before it is believed. */
const plain = (db, schema = "main") => { const all = db.prepare(`select type, name from ${schema}.sqlite_master`).all(); return all.length === 1 && all[0].type === "table" && all[0].name === "responses"; };
/** What a chunk file holds, read back (or what `read` takes out of it); null when it is not one. */
export function inspect(file, read = null) {
  const db = new DatabaseSync(file, { readOnly: true });
  try { db.exec("pragma trusted_schema = off"); if (!plain(db)) return null; if (read) return read(db); const h = roll(); let count = 0; for (const r of db.prepare("select id, sha from responses order by id").iterate()) { h.add(r); count++; } return { count, rollup: h.end() }; } finally { db.close(); }
}

/** A chunk and its list into the bucket, each once. One already there must hold the same answers; its own size and checksum are then the list's. */
export async function putChunk(bucket, c, file, meta, dir, at = Date.now()) {
  const name = chunkName(c); const other = new Stop(`chunk ${c}: the bucket holds other answers under its name`);
  let list = meta;
  if (!(await bucket.put(`${name}.db`, { file }, { once: true })).created) {
    const there = path.join(dir, `there-${c}.db`);
    try {
      const got = await bucket.get(`${name}.db`, { to: there, max: MAX_FILE });
      let held = null; try { held = inspect(there); } catch { /* not a chunk at all */ }
      if (held?.rollup !== meta.rollup || held.count !== meta.count) throw other;
      list = { ...meta, size: got.size, sha256: got.sha256 };
    } finally { fs.rmSync(there, { force: true }); }
  }
  if (!(await bucket.put(`${name}.json`, Buffer.from(JSON.stringify({ ...list, sealed_at: at })), { once: true })).created) {
    if (JSON.parse((await bucket.get(`${name}.json`)).toString()).rollup !== meta.rollup) throw other;
  }
  return list;
}

/** The numbers of the chunks the bucket lists, and the backlog's mark (null while the Mac has not finished it). */
export async function inBucket(bucket) {
  const mark = await bucket.get(MARK);
  return { through: mark && JSON.parse(mark.toString()).through, chunks: new Set((await bucket.list(PREFIX)).map((o) => numberOf(o.key)).filter(Number.isInteger)) };
}

/** The lists of chunks 0 to `last`, in order, eight asked for at a time. */
export async function lists(bucket, last) {
  const held = [];
  for (let c = 0; c <= last; c += 8) held.push(...await Promise.all(Array.from({ length: Math.min(8, last - c + 1) }, async (_, i) => JSON.parse((await bucket.get(`${chunkName(c + i)}.json`)).toString()))));
  return held;
}

/**
 * That the bucket refuses to have a key under the prefix written over or deleted (AC-5), on a key of its own. A refusal is the
 * bucket's own answer (4xx); a host that does not answer proves nothing. Run before the Mac trusts the copy.
 */
export async function proveLock(bucket) {
  await bucket.put(PROBE, Buffer.from("{}"), { once: true });
  const refused = async (fn) => { try { await fn(); return false; } catch (e) { if (/: 4\d\d$/.test(e?.message)) return true; throw e; } };
  if (!await refused(() => bucket.put(PROBE, Buffer.from("[]"))) || !await refused(() => bucket.del(PROBE))) throw new Stop("the bucket's lock is not on: nothing was copied");
}

/**
 * The copy beside where it came from (AC-2): `own(c)` is the source's `{ count, rollup }` of a chunk, the server's archive or the
 * Mac's ledger. `{ ok, hash, lines }`: `hash` is the one figure each side prints, `lines` says what is not the same.
 */
export async function compareCopy(bucket, who, own) {
  const { chunks } = await inBucket(bucket); const last = Math.max(-1, ...chunks);
  const theirs = [], ours = []; let wrong = null, held = 0, kept = 0;
  // shortcut: one list at a time, about half a minute at six hundred chunks; ask for several at once when it passes five minutes.
  for (let c = 0; c <= last; c++) {
    if (!chunks.has(c)) { wrong ??= `chunk ${c} is not there`; continue; }
    const list = JSON.parse((await bucket.get(`${chunkName(c)}.json`)).toString()); const mine = own(c);
    theirs.push(list.rollup); ours.push(mine.rollup); held += list.count; kept += mine.count;
    if (list.rollup !== mine.rollup || list.count !== mine.count) wrong ??= `chunk ${c} (ids ${ends(c).from} to ${ends(c).to}) is not the same`;
  }
  const hash = rollups(theirs); const upto = last < 0 ? 0 : ends(last).to;
  return { ok: wrong === null && last >= 0, hash, last, lines: [`The bucket: ${chunks.size} chunks, ${held} answers, ids up to ${upto}, roll-ups ${hash}`, `${who}: the same chunks, ${kept} answers, roll-ups ${rollups(ours)}`,
    wrong === null ? (last < 0 ? "The bucket holds no chunk yet." : "They agree.") : `They do not agree: ${wrong}.`] };
}

// shortcut: one process, so a chunk's vacuum and checksum (about 13 MB) and a device's request share it; a child process if a request is ever slower while it seals.
export class Seal {
  constructor({ archive, bucket, dir, now = Date.now, log = console.log }) {
    Object.assign(this, { archive, bucket, dir, now, log, next: null, at: null, stopped: null, failures: 0, until: 0, running: false, waiting: null });
    fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  }
  /** For the nights page (AC-6). */
  state() {
    // Whole chunks that wait. A quiet crawl leaves none, so an old copy is one where something has waited past a day.
    const behind = this.next === null ? 0 : Math.max(0, Math.floor((this.archive.status().maxId + 1) / CHUNK) - this.next);
    return { lastId: this.next ? this.next * CHUNK - 1 : null, at: this.at, behind, old: behind > 0 && this.now() - (this.at ?? 0) > DAY, stopped: this.stopped, failures: this.failures, waiting: this.waiting };
  }

  /** Called every minute: one chunk when one is whole. Never throws, and never two at once. */
  async tick() {
    if (this.stopped) return { stopped: this.stopped };
    if (this.running) return { busy: true };
    if (this.now() < this.until) return { backoff: true };
    this.running = true;
    try {
      const r = await this.#step();
      this.failures = 0;
      return r;
    } catch (e) {
      if (e instanceof Stop) { this.stopped = e.message; this.log(`seal stopped ${e.message}`); return { stopped: this.stopped }; }
      this.failures++; this.until = this.now() + Math.min(MINUTE * 2 ** (this.failures - 1), WAIT_MAX);
      this.log(`seal failed ${/^bucket: /.test(e?.message) ? e.message : String(e?.code ?? e?.name ?? "error")}`);
      return { failed: this.failures };
    } finally {
      for (const f of fs.readdirSync(this.dir)) fs.rmSync(path.join(this.dir, f), { force: true });
      this.running = false;
    }
  }

  async #step() {
    if (this.next === null) {
      const { through, chunks } = await inBucket(this.bucket);
      if (!Number.isInteger(through)) { this.waiting = "the backlog"; return { waiting: this.waiting }; }
      this.waiting = null;
      if (ends(through).to > this.archive.status().maxId) throw new Stop(`the backlog is marked done through chunk ${through}, past what the archive holds`);
      let next = through + 1; while (chunks.has(next)) next++;
      if (next > 0) this.at = JSON.parse((await this.bucket.get(`${chunkName(next - 1)}.json`))?.toString() ?? "{}").sealed_at ?? null;
      this.next = next;
    }
    const c = this.next, { from, to } = ends(c);
    if (this.archive.status().maxId < to) return { idle: true };
    const file = path.join(this.dir, `c${c}.db`); const t0 = Date.now();
    const meta = await writeChunk(file, c, this.archive.rows(from, to));
    const at = this.now();
    await putChunk(this.bucket, c, file, meta, this.dir, at);
    this.at = at; this.next = c + 1;
    this.log(`seal chunk=${c} count=${meta.count} bytes=${meta.size} ${Date.now() - t0}ms`);
    return { sealed: c };
  }
}

/**
 * The chunk files and lists of a folder (`node server/bucket.mjs <bucket> sync v1/ <dir>`) as one archive, up to a chunk's last
 * id: for the drill (AC-7) and for a night. Every file is the one its list names and every list is what the rows say, or
 * nothing is left behind.
 */
export function restore(dir, out, { upto = null } = {}) {
  if (fs.existsSync(out)) throw new Error(`${out} exists: refusing to write over it`);
  const last = upto === null ? Math.max(...fs.readdirSync(dir).map(numberOf).filter(Number.isInteger)) : Math.floor(upto / CHUNK);
  if (upto !== null && upto !== ends(last).to) throw new Error(`${upto} is not a chunk's last id`);
  if (!Number.isInteger(last)) throw new Error("no chunk in the folder");
  const tmp = `${out}.part`; fs.rmSync(tmp, { force: true });
  const db = new DatabaseSync(tmp); let done = false; const rolls = [];
  try {
    const archive = new Archive(db); db.exec("pragma journal_mode = off; pragma synchronous = off; pragma trusted_schema = off");
    for (let c = 0; c <= last; c++) {
      const wrong = (why) => new Error(`chunk ${c}: ${why}`);
      const file = path.join(dir, `${path.basename(chunkName(c))}.db`); let list;
      try { list = JSON.parse(fs.readFileSync(file.replace(/db$/, "json"), "utf8")); } catch { throw wrong("no list of it"); }
      if (!fs.existsSync(file)) throw wrong("the file is missing");
      if (fs.statSync(file).size !== list.size || fileSha(file) !== list.sha256) throw wrong("the file is not the one its list names");
      db.prepare("attach database ? as c").run(file);
      try {
        if (!plain(db, "c")) throw wrong("the file is not a chunk");
        db.exec(`insert into main.responses(${COLS}) select ${COLS} from c.responses order by id`);
      } finally { db.exec("detach database c"); }
      const { from, to } = ends(c); const held = archive.check(from, to);
      if (held.count !== list.count || held.sha !== list.rollup) throw wrong("the rows are not the ones its list names");
      rolls.push(list.rollup);
    }
    const { count, sha: all } = archive.check(0, ends(last).to); done = true;
    return { chunks: last + 1, count, upto: ends(last).to, sha: all, rollups: rollups(rolls) };
  } finally { db.close(); if (done) fs.renameSync(tmp, out); else fs.rmSync(tmp, { force: true }); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [cmd, dir, out, upto] = process.argv.slice(2);
  if (cmd !== "restore" || !dir || !out || (upto !== undefined && !/^\d+$/.test(upto))) { console.error("usage: node server/seal.mjs restore <dir> <out.db> [upto]"); process.exit(2); }
  try { const r = restore(dir, out, { upto: upto === undefined ? null : Number(upto) }); console.log(`${r.chunks} chunks, ${r.count} answers up to ${r.upto}, checksum ${r.sha}, roll-ups ${r.rollups}`); }
  catch (e) { console.error(e.message); process.exit(1); }
}
