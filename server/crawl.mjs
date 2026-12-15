// The crawl on the server (spec 024): the queue and its rate beside the archive they store into, the worker's two asks,
// the operator's hands on it, the planner as a process of its own, and the listed fans' daily read. Off unless switched on
// at the handover id (`openCrawl`). Nothing here calls Bandcamp: a worker does, and hands in what it got.
import fs from "node:fs";
import { fork as nodeFork } from "node:child_process";
import { Queue, validate } from "./queue.mjs";
import { RateController } from "./rate.mjs";
import { ListedFans } from "./listed.mjs";
import { Refused } from "./wire.mjs";

/** One raw answer. The largest stored page is under 100 KB as text; a raw one is a few times that. */
export const MAX_RESULT = 1024 * 1024;
const MAX_MS = 120_000;
const MAX_RETRY_AFTER_MS = 3_600_000;
const MIN = 60_000; const HOUR = 60 * MIN;
const GIB = 2 ** 30;
const PLANNER_RESTART_MS = MIN;
const SLICE = 100;   // the planner's picks go in by the hundred, with a turn of the event loop between: a device's request is not held for a thousand inserts
const ENDPOINT_COUNT_MS = 10 * MIN;
const PLANNER_ENV = ["PATH", "DATA_DIR", "BANDPASS_R2_ENDPOINT", "BANDPASS_R2_ID", "BANDPASS_R2_PASS", "BANDPASS_R2_WORK"];

// The planner's levers (server/planner.mjs LEVERS), set from the operator's page, read by the planner each cycle.
const LEVER_RANGE = { depth_share: [0, 1], depth_max: [1, 10_000], frontier_min: [0, 1_000_000], refresh_days: [0, 3_650], refresh_min: [1, 100], queue: [60, 20_000], sample_day: [0, 100_000], user_share: [0, 1] };
const MAX_USERS = 25;      // with the listed fans, as many as the daily read takes (listed.mjs)
const ARM_NAMES = ["R1U", "R1O", "R2", "D"];
// What a job is, for the mix: a buyer list, a fan's first page, or a deeper page of a fan already read.
const KIND = "case when endpoint = 'collectors' then 'buyer list' when params like '%older_than_token%' then 'deeper page' when endpoint = 'collection_items' then 'first page' when endpoint = 'tralbum_details' then 'details' else endpoint end";

const bad = (message) => { throw new Refused(400, message); };
const day = (ms) => new Date(ms).toISOString().slice(0, 10);
const clamp = (v, hi) => Math.min(Math.max(0, Math.trunc(Number(v) || 0)), hi);

export class Crawl {
  /** `free`: free bytes on the volume; `minFree`: below it nothing is handed out (024 AC-15). `keyNo`: which worker's key is in use (AC-12). */
  constructor({ db, archive, state, rate, now = Date.now, keyNo = 0, free = null, minFree = 0, log = console.log }) {
    Object.assign(this, { db, archive, rate, now, keyNo, free, log });
    this.queue = new Queue(db, rate, { now, archive, free, minFree });
    this.listed = new ListedFans({ queue: this.queue, db, fetchFans: async () => [...new Set([...state.fans().map((f) => f.fanId), ...(this.kv("policy_status")?.users ?? []).map((u) => u.fan)])], now });
    this.lastAskAt = 0;
    this.planner = { child: null, rssMb: null, restarts: { day: "", n: 0 }, stopped: false };
    this.timers = [];
    this.byEndpoint = { at: 0, rows: [] };
  }
  kv(k) { const r = this.db.prepare("select v from kv where k = ?").get(k); return r ? JSON.parse(r.v) : null; }
  setKv(k, v) { this.db.prepare("insert into kv(k, v) values (?, ?) on conflict(k) do update set v = excluded.v").run(k, JSON.stringify(v)); }
  saveRate() { this.setKv("rate", this.rate.toJSON()); }

  // ---- the worker's two asks ----
  /** The next job or a wait. `start`: the worker's first ask since it started, counted by the day for the operator's page. */
  next(start) {
    const now = this.now(); this.lastAskAt = now;
    if (start) { const s = this.kv("worker_starts"); this.setKv("worker_starts", { day: day(now), n: s?.day === day(now) ? s.n + 1 : 1 }); }
    const n = this.queue.next(); this.saveRate();
    return n;
  }
  /** One answer: `{ id, lease, status, ms, body, retryAfterMs? }`. `{ outcome, stored }`, for the log: counts, never the text. */
  result(b) {
    if (!b || typeof b !== "object" || Array.isArray(b)) bad("an answer is an object");
    if (!Number.isSafeInteger(b.id) || b.id <= 0) bad("id");
    if (typeof b.lease !== "string" || b.lease.length > 64) bad("lease");
    if (!Number.isSafeInteger(b.status) || b.status < 0 || b.status > 999) bad("status");
    if (typeof b.body !== "string") bad("body");
    if (b.body.length > MAX_RESULT) throw new Refused(413, "too large");   // the route's own limit is this plus the envelope
    const retryAfterMs = clamp(b.retryAfterMs, MAX_RETRY_AFTER_MS);
    return this.queue.result({ id: b.id, lease: b.lease, status: b.status, ms: clamp(b.ms, MAX_MS), body: b.body, ...(retryAfterMs ? { retryAfterMs } : {}) }, { keyNo: this.keyNo });
  }

  // ---- the operator's hands ----
  enqueue(body) {
    const jobs = Array.isArray(body) ? body : [body];
    try { return this.queue.enqueue(jobs); } catch (e) { if (e instanceof Refused) throw e; bad(String(e?.message ?? "jobs").slice(0, 200)); }
  }
  jobs(q) {
    const where = []; const args = [];
    for (const k of ["requester", "state", "endpoint"]) if (typeof q[k] === "string" && q[k]) { where.push(`${k} = ?`); args.push(q[k]); }
    return this.db.prepare(`select id, endpoint, params, state, priority, requester, attempts, created_at, done_at, response_id, parent from jobs ${where.length ? `where ${where.join(" and ")}` : ""} order by id desc limit ?`)
      .all(...args, Math.min(Math.max(1, Number(q.limit) || 100), 5_000));
  }
  job(id) { const d = Number.isSafeInteger(id) ? this.queue.detail(id) : null; if (!d) throw new Refused(404, "no such job"); return d; }
  policy() { return this.kv("policy") ?? {}; }
  setPolicy(b) {
    const num = (v, [lo, hi]) => { const x = Number(v); if (!Number.isFinite(x) || x < lo || x > hi) bad("a lever is out of its range"); return x; };
    const out = {};
    for (const [k, r] of Object.entries(LEVER_RANGE)) if (b?.[k] !== undefined) out[k] = num(b[k], r);
    if (b?.arms !== undefined) out.arms = Object.fromEntries(ARM_NAMES.map((a) => [a, num(b.arms?.[a] ?? 0, [0, 10])]));
    const lv = { ...this.policy(), ...out }; this.setKv("policy", lv); return lv;
  }
  // ---- whom the crawl works for (spec 029): the listed fans, and whoever is named here ----
  /** `users`: the names and ids given; `read`: every user as the planner last counted them; `unknown`: names no held buyer list holds. */
  users() { const s = this.kv("policy_status"); return { users: this.kv("crawl_users") ?? [], read: s?.users ?? [], unknown: s?.unknown ?? [] }; }
  /** `{ name }` (a Bandcamp username) or `{ fan_id }`, with `remove` to take one off. The planner finds a name's fan id on a buyer list it holds, at its next cycle. */
  setUser(b) {
    const name = typeof b?.name === "string" ? b.name.trim().toLowerCase() : null; const fan_id = b?.fan_id;
    if (name === null ? !(Number.isSafeInteger(fan_id) && fan_id > 0) : !/^[a-z0-9][a-z0-9_-]{0,63}$/.test(name)) bad("a user is a Bandcamp username or a fan id");
    const one = name === null ? { fan_id } : { name };
    const rest = (this.kv("crawl_users") ?? []).filter((u) => u.name !== one.name || u.fan_id !== one.fan_id);
    const next = b.remove ? rest : [...rest, one];
    if (next.length > MAX_USERS) bad(`at most ${MAX_USERS} users`);
    this.setKv("crawl_users", next); return this.users();
  }
  rateAct(b) {
    const now = this.now(); const r = this.rate; const a = b?.action;
    if (a === "reset") r.set(1_000, now); else if (a === "auto" && typeof b.on === "boolean") r.setAuto(b.on, now); else if (a === "faster") r.faster(now); else if (a === "slower") r.slower(now); else if (a === "set") r.set(Number(b.ms), now);
    else if (a === "pause") r.pause(now, Math.min(Number(b.ms) || HOUR, 24 * HOUR)); else if (a === "resume") r.resume(now); else if (a === "reset_ceiling") r.resetCeiling(now);
    else bad("action");
    // On the Mac the slider went down to four calls a second, by a hand on the machine itself. Over the network, where a key
    // is all it takes, the hand stops where the ramp does (a call a second) and at a ceiling a failure set.
    const least = Math.max(r.rampFloorMs, r.auto ? r.ceilingMs ?? 0 : 0);
    if (r.intervalMs < least) r.set(least, now);
    this.saveRate(); return { intervalMs: r.intervalMs };
  }

  /** Hourly: the record of calls is kept a week (the rate reads the last day of it, the page the last hour). */
  tidy() { this.db.prepare("delete from calls where at < ?").run(this.now() - 7 * 24 * HOUR); }

  /** What the operator's page shows (ml/dashboard), as the Mac's service gave it: times, counts and outcomes; no answer's text. */
  state() {
    const now = this.now(); const rate = this.rate; const q = (sql, ...a) => this.db.prepare(sql).all(...a); const count = (sql, ...a) => this.db.prepare(sql).get(...a).n;
    const since = now - 15 * MIN;
    const recent = q("select outcome, count(*) n, avg(ms) ms from calls where at > ? group by outcome", since);
    const total = recent.reduce((t, r) => t + r.n, 0);
    const trouble = recent.filter((r) => !["ok", "client"].includes(r.outcome)).reduce((t, r) => t + r.n, 0);
    const p50 = this.db.prepare("select ms from calls where at > ? and outcome = 'ok' order by ms limit 1 offset (select count(*) / 2 from calls where at > ? and outcome = 'ok')").get(since, since)?.ms ?? null;
    // By endpoint is a walk of the archive's index: counted at most every ten minutes.
    // The page asks every few seconds; the highest id is the table's own word, the rest is a walk kept for ten minutes.
    if (this.byEndpoint.at === 0 || now - this.byEndpoint.at >= ENDPOINT_COUNT_MS) this.byEndpoint = { at: now, rows: q("select endpoint, count(*) n from responses group by endpoint order by n desc") };
    const starts = this.kv("worker_starts"); const pr = this.planner.restarts;
    return {
      now,
      worker: { connected: this.lastAskAt > 0 && now - this.lastAskAt < 15_000, lastAskAt: this.lastAskAt, startsToday: starts?.day === day(now) ? starts.n : 0,
        noAnswerHour: count("select count(*) n from jobs where state = 'failed' and error = 'no answer' and done_at > ?", now - HOUR) },
      planner: { up: this.planner.child !== null, rssMb: this.planner.rssMb, restartsToday: pr.day === day(now) ? pr.n : 0 },
      // `floorMs`: the least a hand on the page can set from here (rateAct), which is where its slider ends.
      rate: { auto: rate.auto, intervalMs: rate.intervalMs, floorMs: Math.max(rate.rampFloorMs, rate.auto ? rate.ceilingMs ?? 0 : 0), ceilingMs: rate.ceilingMs, pausedUntil: rate.pausedUntil > now ? rate.pausedUntil : null, nextRampAt: rate.lastStepAt === null ? null : rate.lastStepAt + rate.stepMs, callsLastMinute: count("select count(*) n from calls where at > ?", now - MIN) },
      health: { calls15m: total, troubleRate: total ? trouble / total : 0, p50ms: p50, byOutcome: Object.fromEntries(recent.map((r) => [r.outcome, r.n])) },
      queue: {
        queued: count("select count(*) n from jobs where state = 'queued'"), running: count("select count(*) n from jobs where state = 'running'"),
        doneHour: count("select count(*) n from jobs where state = 'done' and done_at > ?", now - HOUR), failedHour: count("select count(*) n from jobs where state = 'failed' and done_at > ?", now - HOUR),
        byRequester: q("select coalesce(requester, '(none)') requester, count(*) n from jobs where state = 'queued' group by requester order by n desc limit 12"),
        byKind: q(`select ${KIND} kind, count(*) n from jobs where state = 'queued' group by kind order by n desc`),
        doneHourByKind: q(`select ${KIND} kind, count(*) n from jobs where state = 'done' and done_at > ? group by kind order by n desc`, now - HOUR),
      },
      dataset: { responses: this.byEndpoint.rows.reduce((t, r) => t + r.n, 0), lastId: this.db.prepare("select coalesce(max(id), 0) id from responses").get().id, from: this.kv("crawl_from"), byEndpoint: this.byEndpoint.rows, freeBytes: this.free ? this.free() : null },
      perMinute: q("select (at / 60000) m, sum(outcome in ('ok','client')) ok, sum(outcome not in ('ok','client')) bad from calls where at > ? group by m order by m", now - HOUR),
      events: rate.events.slice(-15).reverse(),
      policy: { levers: this.kv("policy"), status: this.kv("policy_status") },
    };
  }

  // ---- the planner, a process of its own (024 AC-18) ----
  /**
   * Starts the planner's process and keeps one running: over its memory limit, or crashed, it is started again alone, a
   * minute apart at least. Each cycle it sends its picks and its status; they are added whole or not at all, and it is told
   * their ids, or why not, before it marks anything as asked.
   */
  startPlanner({ fork = nodeFork, later = (fn, ms) => { const t = setTimeout(fn, ms); t.unref?.(); return t; }, file, memoryMb, env = process.env }) {
    const p = this.planner; if (p.stopped) return;
    // Where the data is and the bucket's settings, and none of the server's own keys.
    const given = Object.fromEntries(PLANNER_ENV.filter((k) => env[k] !== undefined).map((k) => [k, env[k]]));
    const child = fork(file, ["run"], { execArgv: [`--max-old-space-size=${memoryMb}`], env: given });
    p.child = child; p.rssMb = null;
    child.on("message", (m) => { if (m?.type === "cycle") this.cycle(child, m).catch(() => undefined); });
    child.on("exit", (code) => {
      if (p.child === child) p.child = null;
      if (p.stopped) return;
      const now = this.now(); p.restarts = { day: day(now), n: p.restarts.day === day(now) ? p.restarts.n + 1 : 1 };
      this.log(`crawl: the planner stopped (${code}); starting it again in a minute`);
      later(() => this.startPlanner({ fork, later, file, memoryMb, env }), PLANNER_RESTART_MS);
    });
  }
  async cycle(child, m) {
    if (Number.isFinite(m.rssMb)) this.planner.rssMb = Math.round(m.rssMb);
    if (m.status && typeof m.status === "object") this.setKv("policy_status", m.status);
    const jobs = Array.isArray(m.enqueue) ? m.enqueue : []; const ids = []; let error;
    try {
      for (const j of jobs) validate(j?.endpoint, j?.params);   // all of them first: a batch is whole or not at all
      for (let i = 0; i < jobs.length; i += SLICE) { ids.push(...this.queue.enqueue(jobs.slice(i, i + SLICE))); await new Promise((r) => setImmediate(r)); }
    } catch (e) { error = String(e?.message ?? "the jobs could not be added").slice(0, 200); }
    // `ids` is as far as it got: the planner marks those picks and plans the rest again.
    try { child.send({ type: "enqueued", n: m.n, ids, ...(error ? { error } : {}) }); } catch { /* the planner went away: it plans again when it is back */ }
  }

  /** The listed fans' read (at once, then every six hours) and the planner. */
  start({ plannerFile, plannerMemoryMb, fork, env } = {}) {
    const run = () => { this.listed.tick().catch(() => undefined); };
    const first = setTimeout(run, MIN); const every = setInterval(run, 6 * HOUR); first.unref(); every.unref();
    this.tidy(); const tidy = setInterval(() => this.tidy(), HOUR); tidy.unref();
    this.timers.push(() => clearTimeout(first), () => clearInterval(every), () => clearInterval(tidy));
    if (plannerFile) this.startPlanner({ file: plannerFile, memoryMb: plannerMemoryMb, ...(fork ? { fork } : {}), ...(env ? { env } : {}) });
  }
  stop() { this.planner.stopped = true; try { this.planner.child?.kill(); } catch { /* gone */ } for (const t of this.timers) t(); this.timers = []; }
}

/** The rate as the handover carried it: its times as lengths, set here against this clock. */
function carriedRate(json, now) {
  let c; try { c = JSON.parse(json); } catch { return null; }
  if (!c || typeof c !== "object") return null;
  const { pauseLeftMs, sinceLastCallMs, sinceLastStepMs, ...rest } = c;
  for (const k of ["floorMs", "pausedUntil", "lastCallAt", "lastStepAt"]) delete rest[k];   // times of the Mac's clock, and its floor
  return RateController.from({ ...rest, pausedUntil: pauseLeftMs > 0 ? now + pauseLeftMs : 0, lastCallAt: Number.isFinite(sinceLastCallMs) ? now - sinceLastCallMs : null, lastStepAt: Number.isFinite(sinceLastStepMs) ? now - sinceLastStepMs : null });
}

/**
 * The crawl, or null when it is off. On: `BANDPASS_CRAWL=on` and a worker's key of its own. The first time, the handover id
 * must be named (`BANDPASS_CRAWL_FROM`) and be the highest id the archive holds: one writer of ids at any moment (AC-19).
 * From then on the file remembers it, and no upload may go above it.
 */
export function openCrawl({ env, db, archive, state, dataDir = null, now = Date.now, log = console.log }) {
  const key = env.BANDPASS_WORKER_KEY;
  if (env.BANDPASS_CRAWL !== "on") return null;
  if (typeof key !== "string" || key.length < 32 || key === env.BANDPASS_UPLOAD_KEY) { log("crawl is off: the worker's key is missing, shorter than 32 characters, or the operator's own"); return null; }
  db.exec("create table if not exists kv(k text primary key, v text not null)");
  const kv = (k) => { const r = db.prepare("select v from kv where k = ?").get(k); return r ? JSON.parse(r.v) : null; };
  let from = kv("crawl_from"); let rate = null;
  if (from === null) {
    const named = /^\d+$/.test(env.BANDPASS_CRAWL_FROM ?? "") ? Number(env.BANDPASS_CRAWL_FROM) : null;
    const highest = archive.status().maxId;
    if (named === null || named !== highest) { log(`crawl is off: the handover id named (${named ?? "none"}) is not the highest id stored (${highest})`); return null; }
    from = named;
    rate = env.BANDPASS_CRAWL_RATE ? carriedRate(env.BANDPASS_CRAWL_RATE, now()) : null;
  } else { const saved = kv("rate"); rate = saved ? RateController.from(saved) : null; }
  rate ??= new RateController();
  rate.floorMs = new RateController().floorMs;   // the code's own, whatever was saved or carried
  const free = dataDir ? () => { const s = fs.statfsSync(dataDir); return s.bavail * s.bsize; } : null;
  const crawl = new Crawl({ db, archive, state, rate, now, log, free, keyNo: Number(env.BANDPASS_WORKER_KEY_NO) || 0, minFree: (Number(env.BANDPASS_CRAWL_MIN_FREE_GB) || 5) * GIB });
  crawl.setKv("crawl_from", from); crawl.saveRate();
  archive.ceiling = from;
  return crawl;
}
