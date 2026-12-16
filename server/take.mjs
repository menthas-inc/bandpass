// The take (spec 022 AC-17): what a run the server asked for has put in the bucket, brought into a folder of its own, each kind
// whole and checked or not at all, and put in service as it is. Names and sizes are the bucket's word and are read as
// data: no name reaches a path before it has matched its kind's pattern.
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { Like } from "./like.mjs";

const HOUR = 3_600_000, DAY = 24 * HOUR, SOON = 8 * HOUR, MB = 1024 * 1024;
const ROOM = 5 * 1024 * MB;
const JSON_MAX = 64 * 1024, REPORT_MAX = 256 * 1024;
const FAN_FILE = /^\d{1,15}\.json$/;
/** Each kind's names and the size of one file at most: about twice today's (2026-11-24). `fans`: a file a listed fan, named by the fan.
 *  `vectors` (spec 025): the candidate model's vectors for every album and listed fan, one SQLite file.
 *  `atlas` (spec 031): the scenes atlas, one SQLite file, weekly, not fan-keyed.
 *  `picks` (spec 036): the week's track picks, one SQLite file, weekly, not fan-keyed. */
const KINDS = { lists: { name: FAN_FILE, max: 4 * MB, fans: true }, scenes: { name: FAN_FILE, max: 16 * MB, fans: true }, like: { name: /^index\.db$/, max: 3 * 1024 * MB },
  vectors: { name: /^vectors\.db$/, max: 2 * 1024 * MB }, atlas: { name: /^atlas\.db$/, max: 100 * MB }, picks: { name: /^picks\.db$/, max: 2 * 1024 * MB } };
const VECTOR_TABLES = ["album", "fan", "near", "meta"], DIM = 64;
const ATLAS_TABLES = ["meta", "node", "album", "name", "radio"];
const PICKS_TABLES = ["meta", "vec", "pick", "second"], PICK_REC = 80, PICK_RECS = 1_000, SECOND_PAIR = 16, SECOND_PAIRS = 50_000;   // an album's tracks with buyers; a radio's albums
const PICK_META = ["fan_b", "fan_k", "fan_sd", "seed_b", "seed_k", "seed_sd"];
const turn = () => new Promise((resolve) => setImmediate(resolve));
const RUN = /^[nt]-\d{8}-[0-9a-f]{8}$/;
const KEPT_DAYS = 60, LOG_DAYS = 30;
// Spec 025: a candidate model named by its day is the ranker's training's until that day's table is made (about 13 weeks after
// the day: the gate runs some six weeks behind the calendar and the newest cutoff seven weeks behind the gate); a table is read
// until its day is the oldest of five cutoffs four weeks apart. Past these, with room to spare, they are let go.
const MODEL_DAYS = 100, TABLE_DAYS = 230, POINTER_DAYS = 250;
const whole = (v) => Number.isSafeInteger(v) && v >= 0;
const sha = (b) => createHash("sha256").update(b).digest("hex");
const drop = (p) => fs.rmSync(p, { recursive: true, force: true });

/** What in a run's report is the server's to say, not the run's (AC-24). */
const SERVERS = ["archive_mb", "state_mb", "logs_mb", "free_mb"];
const KEEP_LINES = 200;
const TRIES = 20;        // of one kind of one run, however often its list changes
/** A run's own words and numbers, as short as theirs are. */
const word = (v) => (typeof v === "string" ? v.slice(0, 60) : undefined), number = (v) => (Number.isFinite(v) ? v : undefined);
const plain = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

/** A JSON object from a bucket, or null: not there, past `max`, or not JSON. */
async function readJson(bucket, key, max) {
  let b; try { b = await bucket.get(key, { max }); } catch (e) { if (/larger than/.test(e?.message)) return null; throw e; }
  if (!b) return null; try { return JSON.parse(b.toString("utf8")); } catch { return null; }
}

/** Why a kind is not taken, for the page: names of files, ids and counts. `again` is one that may be gone in a minute. */
class No extends Error { constructor(message, again = false) { super(message); this.again = again; } }

export class Take {
  constructor({ state, work, releases = null, links = null, dataDir, mode, now = Date.now, log = console.log, free = () => { const s = fs.statfsSync(dataDir); return s.bavail * s.bsize; } }) {
    Object.assign(this, { state_: state, work, releases, links, dataDir, mode, now, log, free, running: false, refused: new Map(), hourly: 0, swept: 0 });
    // What a restart cut short.
    for (const kind of Object.keys(KINDS)) for (const n of this.#names(kind)) if (n.startsWith(".")) drop(this.#dir(kind, n));
  }
  #dir(kind, ...rest) { return path.join(this.dataDir, "taken", kind, ...rest); }
  #names(kind) { try { return fs.readdirSync(this.#dir(kind)); } catch { return []; } }
  /** The runs a kind was taken from, the newest first. */
  #taken(kind) { return this.#names(kind).filter((n) => RUN.test(n)).map((n) => this.state_.run(n)).filter(Boolean).sort((a, b) => b.askedAt - a.askedAt); }
  /** The runs taken of a kind, the newest first: what `back` and a start in serve choose from. */
  order(kind) { return this.#taken(kind).map((r) => r.id); }

  /** For the nights page: each kind's run in hand, and why the newest one offered was not taken. */
  state() {
    // A refusal is said only for a run newer than the one in hand: an older one's no longer matters.
    const newer = (k, r) => !r || (this.state_.run(k.slice(0, k.indexOf("/")))?.askedAt ?? 0) > r.askedAt;
    return Object.fromEntries(Object.keys(KINDS).map((kind) => { const r = this.#taken(kind)[0]; const no = [...this.refused].filter(([k]) => k.endsWith(`/${kind}`) && newer(k, r)).at(-1)?.[1];
      return [kind, { run: r?.id ?? null, at: r ? Math.round(fs.statSync(this.#dir(kind, r.id)).mtimeMs) : null, ...(no ? { refused: no.why } : {}) }]; }));
  }

  /** Called every minute. Never throws, and never two at once. */
  async tick() {
    if (this.mode === "off" || this.running) return;
    this.running = true;
    try {
      const now = this.now(); const hourly = now - this.hourly >= HOUR; if (hourly) this.hourly = now;
      this.#unlisted();
      for (const r of this.state_.runs().reverse()) {
        const age = now - r.askedAt;
        if (age > DAY || (age > SOON && !hourly)) continue;
        try { await this.look(r); } catch (e) { this.#failed(e); }
      }
      if (now - this.swept >= DAY) try { await this.sweep(); } catch (e) { this.#failed(e); }
    } finally { this.running = false; }
  }
  #failed(e) { this.log(`take failed ${/^bucket: /.test(e?.message) ? e.message : String(e?.code ?? e?.name ?? "error")}`); }

  async look(r) {
    if (r.kind === "night") for (const kind of Object.keys(KINDS)) try { await this.#kind(r, kind); } catch (e) { this.#failed(e); }
    if (r.outcome === null) await this.#account(r);
  }
  /** The run's own account of itself: what it is on while it runs, then its report: the page's night. */
  async #account(r) {
    const report = await this.#json(`runs/${r.id}/report.json`, REPORT_MAX);
    if (plain(report) && report.run === r.id) {
      const rest = Object.fromEntries(Object.entries(report).filter(([k]) => k !== "archive")); const steps = Array.isArray(rest.steps) ? rest.steps.filter(plain) : [];
      const sizes = Object.fromEntries(Object.entries(plain(rest.sizes) ? rest.sizes : {}).filter(([k]) => !SERVERS.includes(k)));
      if (r.kind === "night") this.#write("latest.json", { ...rest, steps, sizes });
      const rel = plain(rest.release) ? rest.release : {}, acc = plain(rest.accuracy) ? rest.accuracy : {}, recall = plain(acc.recall100) ? acc.recall100 : {}, made = plain(rest.models) ? rest.models : {};
      this.#line("history.jsonl", { where: "modal", run: r.id, kind: r.kind, finished_at: number(rest.finished_at) ?? this.now(), seconds: number(rest.seconds), outcome: word(rest.outcome), failed_step: word(rest.failed_step), steps: Object.fromEntries(steps.slice(0, 30).map((s) => [word(s.name), number(s.seconds)])),
        peak_mb: Math.max(0, ...steps.map((s) => number(s.peak_mb) ?? 0)), purchases: number(rel.purchases), fans: number(rel.fans), albums: number(rel.albums), recall100: number(recall.model), blend100: number(recall.blend),
        // Spec 025 AC-17: which ranker and which candidate model made the lists. Words, runs and numbers only (BP-6): a gate's reason stays in the report.
        serve: word(acc.serve), niche300: number(acc.niche300?.cg), gate: plain(acc.gate) ? (acc.gate.replace ? "replaced" : "kept") : undefined, cg_run: word(made.cg_run), cg_age_days: number(made.cg_age_days), fell_back: number(made.fell_back) });
      drop(this.#night("progress.json")); this.#ended(r, rest.outcome === "ok" ? "ok" : "failed", (number(rest.seconds) ?? 0) * 1000);
    } else if (this.now() - r.askedAt > SOON) { drop(this.#night("progress.json")); this.#ended(r, "crashed", null); }
    else {
      const p = await this.#json(`runs/${r.id}/progress.json`, JSON_MAX);
      if (plain(p) && p.run === r.id) this.#write("progress.json", { run: r.id, kind: r.kind, started_at: r.askedAt, steps: Array.isArray(p.steps) ? p.steps.filter(plain) : [], ...(plain(p.current) ? { current: p.current } : {}) });
    }
  }
  #ended(r, outcome, ms) {
    this.state_.endRun(r.id, outcome);
    // The jobs' runs are the night: the scheduler's record (GET /crawl/status) has them as it had the server's own.
    this.state_.addJobRun({ name: r.kind === "night" ? "nightly" : "train", startedAt: r.askedAt, ms, outcome });
  }
  #night(name) { return path.join(this.dataDir, "night", "modal", name); }
  #read(file) { try { const v = JSON.parse(fs.readFileSync(file, "utf8")); return plain(v) ? v : null; } catch { return null; } }
  #write(name, v) { const f = this.#night(name); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(`${f}.tmp`, JSON.stringify(v)); fs.renameSync(`${f}.tmp`, f); }
  #lines(name) { try { return fs.readFileSync(this.#night(name), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; } }
  #line(name, v) { const f = this.#night(name); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(`${f}.tmp`, [...this.#lines(name).slice(1 - KEEP_LINES), v].map((l) => `${JSON.stringify(l)}\n`).join("")); fs.renameSync(`${f}.tmp`, f); }
  /** GET /night's part of it. */
  page() { return { running: this.#read(this.#night("progress.json")), latest: this.#read(this.#night("latest.json")), history: this.#lines("history.jsonl").slice(-60), taken: this.state() }; }
  #json(key, max) { return readJson(this.work, key, max); }

  async #kind(r, kind) {
    const held = this.#taken(kind)[0]; if (held && held.askedAt >= r.askedAt) return;        // this one's, or a newer's: an older is not taken over it
    const bytes = await this.work.get(`runs/${r.id}/${kind}.json`, { max: JSON_MAX }); if (!bytes) return;
    const key = `${r.id}/${kind}`, seen = sha(bytes);
    const was = this.refused.get(key); if (was?.seen === seen || was?.tries >= TRIES) return;
    const tmp = this.#dir(kind, `.${r.id}`);
    try {
      const files = this.#listed(r, kind, bytes);
      drop(tmp); fs.mkdirSync(tmp, { recursive: true });
      for (const f of files) {
        let got; try { got = await this.work.get(`runs/${r.id}/${kind}/${f.name}`, { to: path.join(tmp, f.name), max: f.size }); } catch (e) { if (/larger than/.test(e?.message)) throw new No(`${f.name} is not the one named`); throw e; }
        if (!got || got.sha256 !== f.sha256) throw new No(`${f.name} is not the one named`);
        await this.#usable(kind, f.name, path.join(tmp, f.name));
      }
      const now = new Set(this.state_.fanIds());
      if (KINDS[kind].fans) for (const f of files) if (!now.has(Number.parseInt(f.name, 10))) fs.rmSync(path.join(tmp, f.name));
      // A fan no longer listed has no row (AC-22, 025 AC-6): here, once, before the file is in service; it is not written again after.
      if (kind === "vectors") this.#onlyListed(path.join(tmp, "vectors.db"), [...now]);
      fs.renameSync(tmp, this.#dir(kind, r.id));
      this.refused.delete(key); this.log(`take ${kind} run=${r.id} files=${files.length}`);
      this.links.swap(kind, r.id);
      // The one in service (the one just swapped in) and the one before it.
      const keep = new Set(this.order(kind).slice(0, 2));
      for (const old of this.#names(kind).filter((n) => !keep.has(n))) drop(this.#dir(kind, old));
    } catch (e) {
      drop(tmp);
      if (!(e instanceof No)) throw e;
      this.refused.set(key, { seen: e.again ? null : seen, why: e.message, tries: (was?.tries ?? 0) + (e.again ? 0 : 1) }); this.log(`take refused ${kind} run=${r.id} ${e.message}`);
    }
  }

  /** The kind's own list, read as data: the files it names, or the reason it is refused. */
  #listed(r, kind, bytes) {
    const { name: shape, max } = KINDS[kind];
    let j; try { j = JSON.parse(bytes.toString("utf8")); } catch { throw new No("its list does not parse"); }
    if (j?.run !== r.id || j.kind !== kind) throw new No("another run");
    if (j.upto !== r.upto) throw new No("another last id");
    const files = j.files;
    if (!Array.isArray(files) || !files.length || files.length > 10_000 || !Array.isArray(j.not_scored) || !j.not_scored.every(whole)) throw new No("its list is not one");
    if (files.some((f) => typeof f?.name !== "string" || !shape.test(f.name)) || new Set(files.map((f) => f.name)).size !== files.length) throw new No("a name");
    if (files.some((f) => !whole(f.size) || !/^[0-9a-f]{64}$/.test(f.sha256))) throw new No("its list is not one");
    if (files.some((f) => f.size > max)) throw new No("a size");
    if (KINDS[kind].fans) {
      const asked = this.state_.runFans(r.id), here = files.map((f) => Number.parseInt(f.name, 10)), excused = new Set(j.not_scored);
      const odd = here.find((f) => !asked.includes(f)); if (odd !== undefined) throw new No(`fan ${odd} was not asked for`);
      const none = asked.find((f) => !here.includes(f) && !excused.has(f)); if (none !== undefined) throw new No(`fan ${none} has none`);
    }
    if (this.free() - files.reduce((n, f) => n + f.size, 0) < ROOM) throw new No("no room", true);
    return files;
  }

  async #usable(kind, name, file) {
    const not = () => new No(`${name} is not usable`);
    if (kind === "like") return this.#index(file, not);
    if (kind === "vectors") return this.#vectors(file, not);
    if (kind === "atlas") return this.#atlas(file, not);
    if (kind === "picks") return this.#picks(file, not);
    let j; try { j = JSON.parse(fs.readFileSync(file, "utf8")); } catch { throw not(); }
    // Spec 031: the fan's cut, v: 2, replaces the old {ids, pct} shape (nothing reads that shape any more).
    if (kind === "lists" ? !(Array.isArray(j?.items) && j.items.length) : !(j?.v === 2 && Array.isArray(j?.nodes))) throw not();
  }
  /** Opens read-only, holds its tables and nothing that runs, answers the best known entity, and is not a tenth smaller than the one in service. */
  async #index(file, not) {
    const ours = path.join(this.dataDir, "like", "index.db"); let seed = null, count = 0;
    const read = (f) => { const db = new DatabaseSync(f, { readOnly: true }); try {
      db.exec("pragma trusted_schema = off");
      if (db.prepare("select type, name from sqlite_master").all().some((x) => !["table", "index"].includes(x.type) || (x.type === "table" && !["ent", "buys", "owns", "track", "meta"].includes(x.name)))) throw new Error("a schema that is not the index's");
      return { n: db.prepare("select count(*) n from ent").get().n, top: db.prepare("select type, item from ent order by fans desc, id limit 1").get() };
    } finally { db.close(); } };
    if (fs.existsSync(ours)) ({ n: count, top: seed } = read(ours));
    const like = new Like(file); let n;
    try {
      const got = read(file); n = got.n; seed ??= got.top;
      const out = await like.ask({ seeds: [[seed.type, seed.item]], buyers: null });
      if (!out.items.length && n >= count * 0.9) throw not();
    } catch { throw not(); } finally { try { like.night?.db.close(); } catch { /* not open */ } }
    if (n < count * 0.9) throw new No(`${n} entities, ${count} in service`);
  }

  /** The vectors (spec 025 AC-6), read as data: its own tables and nothing that runs, the night and the model's run named, every sampled
   *  vector the width it says, and not a tenth fewer albums than the one in service. */
  #vectors(file, not) {
    const read = (f, strict) => { const db = new DatabaseSync(f, { readOnly: true }); try {
      db.exec("pragma trusted_schema = off");
      const master = db.prepare("select type, name from sqlite_master").all();
      if (master.some((x) => !["table", "index"].includes(x.type) || (x.type === "table" && !VECTOR_TABLES.includes(x.name)))) throw new Error("a schema that is not the vectors'");
      if (strict) {
        const meta = Object.fromEntries(db.prepare("select k, v from meta").all().map((r) => [r.k, r.v]));
        if (!whole(meta.built_at) || meta.built_at === 0 || !/^t-\d{8}-[0-9a-f]{8}$/.test(String(meta.cg_run)) || meta.dim !== DIM) throw new Error("its meta");
        for (const t of ["album", "fan"]) if (db.prepare(`select 1 from ${t} where typeof(v) != 'blob' or length(v) != ? limit 1`).get(DIM * 4)) throw new Error("a vector of another length");
        // 027 slice C reads a row of this at an ask: up to a hundred neighbours an album, each eight bytes.
        if (db.prepare("select 1 from near where typeof(v) != 'blob' or length(v) % 8 != 0 or length(v) > 800 limit 1").get()) throw new Error("neighbours of another shape");
      }
      return db.prepare("select count(*) n from album").get().n;   // a missing table fails here or above: no check of its own
    } finally { db.close(); } };
    let n; try { n = read(file, true); } catch { throw not(); }
    if (!n) throw not();
    const ours = path.join(this.dataDir, "vectors", "vectors.db"); let count = 0;
    if (fs.existsSync(ours)) try { count = read(ours, false); } catch { /* the one in service does not open: any sound one is better */ }
    if (n < count * 0.9) throw new No(`${n} albums, ${count} in service`);
  }
  /** The scenes atlas (spec 031), read as data: its own tables and nothing that runs, `meta.arm` named, and not a tenth fewer
   *  albums than the one in service. */
  #atlas(file, not) {
    const read = (f, strict) => { const db = new DatabaseSync(f, { readOnly: true }); try {
      db.exec("pragma trusted_schema = off");
      const master = db.prepare("select type, name from sqlite_master").all();
      if (master.some((x) => !["table", "index"].includes(x.type) || (x.type === "table" && !ATLAS_TABLES.includes(x.name)))) throw new Error("a schema that is not the atlas's");
      if (strict) {
        const meta = Object.fromEntries(db.prepare("select k, v from meta").all().map((r) => [r.k, r.v]));
        if (typeof meta.arm !== "string" || !meta.arm) throw new Error("its meta");
      }
      return db.prepare("select count(*) n from album").get().n;   // a missing table fails here or above: no check of its own
    } finally { db.close(); } };
    let n; try { n = read(file, true); } catch { throw not(); }
    if (!n) throw not();
    const ours = path.join(this.dataDir, "scenes2", "atlas.db"); let count = 0;
    if (fs.existsSync(ours)) try { count = read(ours, false); } catch { /* the one in service does not open: any sound one is better */ }
    if (n < count * 0.9) throw new No(`${n} albums, ${count} in service`);
  }
  /** The week's picks (spec 036), read as data: its own tables and nothing that runs, the meta named, every blob the length it must be, no
   *  track under the floor of two buyers (BP-3: enforced here, not trusted to the job), and not a tenth fewer albums than the one in service.
   *  One pass over the picks, the loop given back every 20,000 rows. */
  async #picks(file, not) {
    const read = async (f, strict) => { const db = new DatabaseSync(f, { readOnly: true }); try {
      db.exec("pragma trusted_schema = off");
      const master = db.prepare("select type, name from sqlite_master").all();
      if (master.some((x) => !["table", "index"].includes(x.type) || (x.type === "table" && !PICKS_TABLES.includes(x.name)))) throw new Error("a schema that is not the picks'");
      if (strict) {
        const meta = Object.fromEntries(db.prepare("select k, v from meta").all().map((r) => [r.k, r.v]));
        if (!whole(meta.built_at) || meta.built_at === 0 || !/^t-\d{8}-[0-9a-f]{8}$/.test(String(meta.cg_run)) || meta.dim !== DIM || meta.floor !== 2) throw new Error("its meta");
        if (!PICK_META.every((k) => typeof meta[k] === "number" && Number.isFinite(meta[k])) || meta.fan_sd <= 0 || meta.seed_sd <= 0) throw new Error("its meta");
        if (db.prepare("select 1 from vec where typeof(v) != 'blob' or length(v) != ? limit 1").get(DIM)) throw new Error("a vector of another length");
        if (db.prepare("select 1 from second where typeof(v) != 'blob' or length(v) = 0 or length(v) % ? != 0 or length(v) > ? limit 1").get(SECOND_PAIR, SECOND_PAIR * SECOND_PAIRS)) throw new Error("a second of another shape");
        let seen = 0;
        for (const r of db.prepare("select v from pick").iterate()) {
          const b = r.v;
          if (!(b instanceof Uint8Array) || !b.byteLength || b.byteLength % PICK_REC || b.byteLength > PICK_REC * PICK_RECS) throw new Error("a pick of another shape");
          const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
          for (let i = 0; i < b.byteLength; i += PICK_REC) if (view.getInt32(i + 8, true) < 2) throw new Error("a track under the floor");
          if (++seen % 20_000 === 0) await turn();
        }
      }
      return db.prepare("select count(*) n from pick").get().n;
    } finally { db.close(); } };
    let n; try { n = await read(file, true); } catch { throw not(); }
    if (!n) throw not();
    const ours = path.join(this.dataDir, "picks", "picks.db"); let count = 0;
    if (fs.existsSync(ours)) try { count = await read(ours, false); } catch { /* the one in service does not open: any sound one is better */ }
    if (n < count * 0.9) throw new No(`${n} albums, ${count} in service`);
  }
  #onlyListed(file, fans) {
    const db = new DatabaseSync(file); try {
      db.exec("pragma trusted_schema = off; pragma journal_mode = delete");
      db.prepare(`delete from fan where id not in (${fans.map(() => "?").join(",") || "null"})`).run(...fans);
    } finally { db.close(); }
  }

  /** No file of a fan who is not listed stays in any kept folder: the list of fans is the rule (AC-22). */
  #unlisted() {
    const now = new Set(this.state_.fanIds());
    for (const kind of ["lists", "scenes"]) for (const run of this.#names(kind)) if (RUN.test(run)) for (const n of fs.readdirSync(this.#dir(kind, run))) if (!FAN_FILE.test(n) || !now.has(Number.parseInt(n, 10))) fs.rmSync(this.#dir(kind, run, n), { force: true });
  }

  /** The releases' bucket (AC-26): the two newest whole ones and every one built on a Sunday stay; anything else, and a half one below them, goes. */
  async #releases() {
    const all = await this.releases.list("v"); const by = new Map();
    for (const { key } of all) { const m = /^v(\d{1,9})\/(.+)$/.exec(key); if (m) (by.get(Number(m[1])) ?? by.set(Number(m[1]), []).get(Number(m[1]))).push(key); }
    const whole = [];
    for (const [v, keys] of by) if (keys.includes(`v${v}/manifest.json`)) { const m = await readJson(this.releases, `v${v}/manifest.json`, JSON_MAX); whole.push({ v, sunday: new Date(m?.built_at ?? NaN).getUTCDay() === 0 }); }
    const newest = whole.map((x) => x.v).sort((a, b) => b - a).slice(0, 2), floor = newest.length ? Math.min(...newest) : -1;   // with no whole one, a half one is being written
    for (const [v, keys] of by) {
      const w = whole.find((x) => x.v === v);
      if (w ? newest.includes(v) || w.sunday : v > floor) continue;
      for (const key of keys) await this.releases.del(key);
    }
  }

  /** What the bucket lets go of, once a day: runs and models past sixty days and never the newest two of a kind, logs past thirty, and any file of a fan not listed. */
  async sweep() {
    this.swept = this.now();
    if (this.releases) await this.#releases();
    const age = (id) => (this.now() - Date.UTC(id.slice(2, 6), id.slice(6, 8) - 1, id.slice(8, 10))) / DAY;
    const listed = new Set(this.state_.fanIds());
    // The dated candidate models and the ranker's tables (spec 025). A run a pointer names is not swept below, however old its id.
    const days = (d) => (this.now() - Date.parse(`${d}T00:00:00Z`)) / DAY, named = new Set();
    const tables = (await this.work.list("tables/")).map(({ key }) => ({ key, day: /^tables\/(\d{4}-\d{2}-\d{2})\.(?:parquet|fans\.json|json)$/.exec(key)?.[1] })).filter((o) => o.day);
    const made = new Set(tables.filter((o) => o.key.endsWith(".parquet")).map((o) => o.day));
    for (const { key } of await this.work.list("models/dated/")) {
      const d = /^models\/dated\/(\d{4}-\d{2}-\d{2})\.json$/.exec(key)?.[1]; const p = d ? await readJson(this.work, key, JSON_MAX) : null;
      if (!plain(p) || !RUN.test(p.run)) continue;            // not a pointer: not this rule's
      if ((made.has(d) && days(d) > MODEL_DAYS) || days(d) > POINTER_DAYS) await this.work.del(key); else named.add(p.run);
    }
    // Each of the two pointers names the run its files are kept for: `cg` the candidate model's, `picks` (spec 036) the week's picks'.
    for (const name of ["models/cg.json", "models/picks.json"]) { const inUse = await readJson(this.work, name, JSON_MAX); if (plain(inUse) && RUN.test(inUse.run)) named.add(inUse.run); }
    for (const o of tables) if (days(o.day) > TABLE_DAYS) await this.work.del(o.key);
    for (const prefix of ["runs/", "models/", "asks/"]) {
      const held = (await this.work.list(prefix)).map(({ key }) => ({ key, run: key.split("/")[1], rest: key.split("/").slice(2) })).filter((o) => RUN.test(o.run) && o.rest.length);
      const newest = new Set((prefix === "asks/" ? [] : ["n", "t"]).flatMap((k) => [...new Set(held.map((o) => o.run))].filter((id) => id.startsWith(k)).sort().slice(-2)));
      for (const { key, run, rest } of held) {
        const fan = FAN_FILE.test(rest[1] ?? "") && ["lists", "scenes"].includes(rest[0]) ? Number.parseInt(rest[1], 10) : null;
        if (prefix === "models/" && named.has(run)) continue;
        if ((age(run) > KEPT_DAYS && !newest.has(run)) || (rest[0] === "log.txt" && age(run) > LOG_DAYS) || (fan !== null && !listed.has(fan))) await this.work.del(key);
      }
    }
  }
}
