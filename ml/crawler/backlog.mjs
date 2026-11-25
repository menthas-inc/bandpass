// The archive's copy in the bucket, its first part (spec 022 AC-4): what the server already holds, written from the Mac's own
// copy so that it costs no egress, a chunk of a thousand ids at a time with the server's own functions (server/seal.mjs). Every
// answer is prepared as it was uploaded and must be the one the ledger records. Resumable; when every whole chunk is there the
// mark says so, here and in the bucket, and from then on the server adds. Reads crawl.db and upload.db and writes neither.
//   node ml/crawler/backlog.mjs run      until done, or the reason it stopped
//   node ml/crawler/backlog.mjs check    the bucket beside the ledger (AC-2), and the mark brought up to what agrees
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import { envFile, openReadOnly, prepare } from "./upload.mjs";
import { fromEnv } from "../../server/bucket.mjs";
import { CHUNK, MARK, Stop, chunkName, compareCopy, inBucket, proveLock, putChunk, rollups, writeChunk } from "../../server/seal.mjs";

export const markFile = (dataDir) => path.join(dataDir, "backlog.json");
const span = (c) => [c * CHUNK, c * CHUNK + CHUNK - 1];
/** What the ledger records of a chunk, as the server's `Archive.check` would give it. */
export function ledgerChunk(ledger, c) {
  const h = createHash("sha256"); let count = 0;
  for (const r of ledger.prepare("select id, sha from uploaded where id >= ? and id <= ? order by id").iterate(...span(c))) { h.update(`${r.id}:${r.sha}\n`); count++; }
  return { count, rollup: h.digest("hex") };
}
/** Written whole, beside the ledger: what `let-go` asks for before it removes anything. */
const keepMark = (file, m) => { fs.writeFileSync(`${file}.tmp`, JSON.stringify(m)); fs.renameSync(`${file}.tmp`, file); };

export class Backlog {
  constructor({ db, ledger, bucket, dir, mark, now = Date.now, log = console.log, tries = 6, waitMs = 10_000 }) { Object.assign(this, { db, ledger, bucket, dir, mark, now, log, tries, waitMs }); }

  /** A chunk's answers as the server stores them, each the one the ledger records, or a Stop that names it. */
  #rows(c, led) {
    const rows = this.db.prepare("select id, endpoint, key, params, fetched_at, status, ms, outcome, body from responses where id >= ? and id <= ? order by id").all(...span(c));
    if (rows.length !== led.count) throw new Stop(`chunk ${c}: the crawl holds ${rows.length} of the ${led.count} answers the ledger records`);
    const shas = new Map(this.ledger.prepare("select id, sha from uploaded where id >= ? and id <= ?").all(...span(c)).map((r) => [r.id, r.sha]));
    const meta = new Map();   // as the upload gathers it: the fetching job's requester first, and that job's priority
    for (const j of this.db.prepare("select response_id rid, requester, priority from jobs where response_id >= ? and response_id <= ? order by id").all(...span(c))) {
      if (!meta.has(j.rid)) meta.set(j.rid, { requesters: [], priority: j.priority });
      const m = meta.get(j.rid); if (j.requester && !m.requesters.includes(j.requester)) m.requesters.push(j.requester);
    }
    return rows.map((r) => {
      const at = `answer ${r.id} (${r.endpoint})`;
      if (!r.body.length) throw new Stop(`${at}: no body here`);
      let w; try { w = prepare(r, meta.get(r.id)); } catch (e) { throw new Stop(`${at}: ${/stream address/.test(e.message) ? "a stream or signed address" : "could not be prepared"}`); }
      if (w.sha !== shas.get(r.id)) throw new Stop(`${at}: not the one the ledger records`);
      return { ...w, requesters: JSON.stringify(w.requesters), body: Buffer.from(w.body, "base64") };
    });
  }

  async #again(fn) {
    for (let n = 1; ; n++) {
      try { return await fn(); } catch (e) { if (e instanceof Stop || n >= this.tries) throw e; this.log(`${e.message}; trying again`); await new Promise((r) => setTimeout(r, this.waitMs * n)); }
    }
  }

  async run() {
    fs.rmSync(this.dir, { recursive: true, force: true }); fs.mkdirSync(this.dir, { recursive: true });
    const { through, chunks } = await this.#again(() => inBucket(this.bucket)); const marked = Number.isInteger(through);
    const max = this.ledger.prepare("select coalesce(max(id), -1) id from uploaded").get().id;
    const whole = Math.floor((max + 1) / CHUNK) - 1;
    if (marked && through > whole) throw new Stop(`the backlog is marked done through chunk ${through}, past what the ledger records`);
    const last = marked ? through : whole;
    if (!marked) await this.#again(() => proveLock(this.bucket));
    const rolls = []; let sealed = 0, passed = 0;
    try {
      for (let c = 0; c <= last; c++) {
        const led = ledgerChunk(this.ledger, c); rolls.push(led.rollup);
        if (chunks.has(c)) {
          if (JSON.parse((await this.#again(() => this.bucket.get(`${chunkName(c)}.json`))).toString()).rollup !== led.rollup) throw new Stop(`chunk ${c}: the bucket holds other answers under its name`);
          passed++; continue;
        }
        const file = path.join(this.dir, `c${c}.db`);
        const meta = await writeChunk(file, c, this.#rows(c, led));
        await this.#again(() => putChunk(this.bucket, c, file, meta, this.dir, this.now()));
        fs.rmSync(file, { force: true }); sealed++;
        if (sealed % 20 === 0) this.log(`chunk ${c} of ${last}`);
      }
    } finally { fs.rmSync(this.dir, { recursive: true, force: true }); }
    if (last < 0) return { done: false, through: -1, sealed, passed };
    const m = { through: last, chunks: last + 1, rollups: rollups(rolls), at: this.now() };
    if (!marked) await this.#again(() => this.bucket.put(MARK, Buffer.from(JSON.stringify(m)), { once: true }));
    keepMark(this.mark, m);
    return { done: true, through: last, sealed, passed };
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const cmd = process.argv[2];
  if (cmd !== "run" && cmd !== "check") { console.error("usage: node ml/crawler/backlog.mjs run | check"); process.exit(2); }
  const DATA = path.join(path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), "data");
  const file = path.join(os.homedir(), ".config", "bandpass", "bucket.env");
  if (fs.existsSync(file) && fs.statSync(file).mode & 0o077) { console.error(`${file} can be read by others: chmod 600 it.`); process.exit(2); }
  const env = { ...envFile(file), ...process.env };
  const bucket = fromEnv(env, env.BANDPASS_R2_ARCHIVE ?? "bandpass-archive");
  if (!bucket) { console.error("No bucket is set (~/.config/bandpass/bucket.env)."); process.exit(2); }
  const ledger = openReadOnly(path.join(DATA, "upload.db")); const mark = markFile(DATA);
  try {
    if (cmd === "run") {
      const r = await new Backlog({ db: openReadOnly(path.join(DATA, "crawl.db")), ledger, bucket, dir: path.join(os.tmpdir(), "bandpass-backlog"), mark }).run();
      console.log(r.done ? `Done: chunks 0 to ${r.through} are in the bucket (${r.sealed} written now, ${r.passed} there already).` : "Nothing to copy yet: no whole chunk.");
    } else {
      const r = await compareCopy(bucket, "The Mac's ledger", (c) => ledgerChunk(ledger, c));
      console.log(r.lines.join("\n"));
      if (!r.ok) process.exit(1);
      // The mark is begun by a run, which proved the lock; a check only moves it along.
      if (fs.existsSync(mark)) keepMark(mark, { through: r.last, chunks: r.last + 1, rollups: r.hash, at: Date.now() });
    }
  } catch (e) { console.error(e.message); process.exit(1); }
}
