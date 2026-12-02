// The crawl queue on SQLite: jobs by priority, every answer kept (the dataset; trimmed and deflated since 2026-10-19, ml/AFTER-R3.md), a fresh answer reused
// without a call, pages followed by the answer's own cursor, a one-minute lease on a job in flight, one call in flight, and
// the rate gate in front of every call. A worker asks `next()` and reports `result()`; the planner and the operator
// `enqueue()`. Nothing here talks to Bandcamp.
// Two homes (spec 024): on the server, given an `archive`, it stores each answer through it under the next id and holds a
// worker to the lease it was handed; on the Mac, given none, it keeps its own answers table as it always has, until the handover.
import { randomBytes, timingSafeEqual } from "node:crypto";
import { deflateSync, inflateSync } from "node:zlib";
import { FAN_PAGES, unclean } from "./guard.mjs";

const DAY_S = 86_400;
const LEASE_MS = 60_000;
const MAX_ATTEMPTS = 3;
const TURN_WAIT_MS = 250;   // asked while a call is out
const MAX_BATCH = 1_000;
const DIRTY_PAUSE_MS = 24 * 3_600_000;
const LOW_SPACE_WAIT_MS = 60_000;
const SPENT_MS = 5 * 60_000;

const id = (v) => Number.isSafeInteger(v) && v >= 0;
const token = (v) => typeof v === "string" && v.length > 0 && v.length <= 200;
const type = (v) => v === "a" || v === "t";
const strings = (v) => Array.isArray(v) && v.length <= 5 && v.every((s) => typeof s === "string" && s.length <= 64);
const fan = { fan_id: id, older_than_token: token };
/** The endpoints the fetcher may call, and the params each takes. The extension maps a name to its request (src/host/research.ts). */
export const ENDPOINTS = {
  collection_items: fan, wishlist_items: fan, following_fans: fan, followers: fan, following_bands: fan,
  collectors: { tralbum_type: type, tralbum_id: id, token },
  tralbum_details: { band_id: id, tralbum_type: type, tralbum_id: id },
  band_details: { band_id: id },
  discover: { tag_norm_names: strings, slice: (v) => ["top", "new", "rand"].includes(v), category_id: id, geoname_id: id, time_facet_id: id, cursor: token },
};
const REQUIRED = { collection_items: ["fan_id"], wishlist_items: ["fan_id"], following_fans: ["fan_id"], followers: ["fan_id"], following_bands: ["fan_id"], collectors: ["tralbum_type", "tralbum_id"], tralbum_details: ["band_id", "tralbum_type", "tralbum_id"], band_details: ["band_id"], discover: [] };

export function validate(endpoint, params) {
  const spec = ENDPOINTS[endpoint];
  if (!spec) throw new Error(`unknown endpoint ${endpoint}`);
  if (!params || typeof params !== "object" || Array.isArray(params)) throw new Error("params must be an object");
  for (const [k, v] of Object.entries(params)) { if (!spec[k]) throw new Error(`${endpoint} takes no ${k}`); if (!spec[k](v)) throw new Error(`${endpoint}: bad ${k}`); }
  for (const k of REQUIRED[endpoint]) if (params[k] === undefined) throw new Error(`${endpoint} needs ${k}`);
}
export const keyOf = (endpoint, params) => `${endpoint} ${JSON.stringify(Object.fromEntries(Object.entries(params).sort(([a], [b]) => (a < b ? -1 : 1))))}`;

/** ok | client (an answer, e.g. 404) | server | network | rate | challenge. */
export function classify(status, body) {
  if (!status) return "network";
  if (status === 429) return "rate";
  if (/Client Challenge|_fs-ch-|cf-chl|challenge-platform/i.test(body.slice(0, 4_000))) return "challenge";
  if (status >= 500) return "server";
  if (status >= 400) return "client";
  return "ok";
}

// What a stored answer keeps (ml/AFTER-R3.md, the person's call, 2026-10-19): training fields and what a list needs to draw
// itself. Price, stock, streams and the login are fetched live by whatever shows the data; third parties' gift notes and
// review text are never kept.
const ITEM_KEEP = new Set(["fan_id", "item_type", "item_id", "tralbum_type", "tralbum_id", "album_id", "band_id", "label_id", "label", "genre_id",
  "purchased", "added", "updated", "also_collected_count", "token", "hidden", "is_private", "index", "item_title", "album_title", "band_name",
  "band_location", "item_url", "band_url", "item_art_id", "band_image_id", "featured_track", "featured_track_number", "featured_track_is_custom",
  "num_streamable_tracks", "is_purchasable", "sale_item_id", "sale_item_type"]);
const TRACK_KEEP = ["id", "track_number", "duration"];
const FAN_KEEP = new Set(["fan_id", "username", "url", "name", "image_id", "mod_date", "token", "item_type", "item_id", "featured_track_id"]);
const pick = (o, keep) => Object.fromEntries(Object.entries(o ?? {}).filter(([k]) => keep.has(k)));

/** A stored body as text: answers are stored deflated since 2026-10-19 (ml/AFTER-R3.md); older rows are plain text. */
export const readBody = (b) => (typeof b === "string" ? b : inflateSync(b).toString("utf8"));

/** The answer as stored: fan pages and buyer lists trimmed to what is kept; anything else, or anything not JSON, as is. */
export function trim(endpoint, body) {
  if (!FAN_PAGES.has(endpoint) && endpoint !== "collectors") return body;
  let b; try { b = JSON.parse(body); } catch { return body; }
  if (!b || typeof b !== "object" || Array.isArray(b)) return body;
  if (FAN_PAGES.has(endpoint)) {
    const out = { items: (b.items ?? []).map((it) => pick(it, ITEM_KEEP)), more_available: b.more_available, last_token: b.last_token };
    if (b.tracklists) out.tracklists = Object.fromEntries(Object.entries(b.tracklists).map(([k, tl]) => [k, Array.isArray(tl) ? tl.map((t) => Object.fromEntries(TRACK_KEEP.filter((f) => f in (t ?? {})).map((f) => [f, t[f]]))) : tl]));
    return JSON.stringify(out);
  }
  const out = {};
  for (const [k, v] of Object.entries(b)) {
    if (k === "thumbs" || k === "results") out[k] = Array.isArray(v) ? v.map((t) => pick(t, FAN_KEEP)) : v;
    else if (k === "reviews") out[k] = Array.isArray(v) ? v.map((r) => ({ fan_id: r?.fan_id })) : v;   // the count, not the text
    else if (k.startsWith("more_")) out[k] = v;
  }
  return JSON.stringify(out);
}

/** The answer as it is saved: trimmed, and a release's details without their prose (the person, 2026-11-24: dates and tags, no text). Here and not in
 *  `trim`: the uploader and let-go.mjs recompute an older answer's checksum through `trim`, and those were sent with their prose. */
export function toStore(endpoint, body) {
  if (endpoint !== "tralbum_details") return trim(endpoint, body);
  try { const b = JSON.parse(body); delete b.about; delete b.credits; return JSON.stringify(b); } catch { return body; }
}

/** The next page's params from an answer, or null. */
export function nextPage(endpoint, params, body) {
  let b; try { b = JSON.parse(body); } catch { return null; }
  // last_token points at the twentieth item whatever the count (src/host/fan.ts, 2026-10-15): page from the last item's own token.
  if (ENDPOINTS[endpoint] === fan) { const t = (Array.isArray(b.items) ? b.items.at(-1)?.token : null) || b.last_token; return b.more_available && token(t) ? { ...params, older_than_token: t } : null; }
  if (endpoint === "collectors") {
    const list = params.token ? b.results : b.thumbs; const more = params.token ? b.more_available : b.more_thumbs_available;
    const t = Array.isArray(list) ? list.at(-1)?.token : null;
    return more && t ? { ...params, token: t } : null;
  }
  if (endpoint === "discover") return b.cursor && Array.isArray(b.results) && b.results.length ? { ...params, cursor: b.cursor } : null;
  return null;
}

// The next page's cursor, kept beside the answer so a paged read can carry on once the body is gone (006 slice E, AC-33):
// the token alone, '' when the read ends there, null when nobody has computed it (a row from before the column).
const cursorKey = (endpoint) => (ENDPOINTS[endpoint] === fan ? "older_than_token" : endpoint === "collectors" ? "token" : "cursor");
export const cursorOf = (endpoint, next) => (next ? next[cursorKey(endpoint)] : "");
const fromCursor = (endpoint, params, cursor) => (cursor ? { ...params, [cursorKey(endpoint)]: cursor } : null);

const JOBS = `
create table if not exists jobs(id integer primary key, endpoint text not null, params text not null, key text not null, priority integer not null default 0,
  requester text, pages_left integer not null default 0, max_age_s integer not null, parent integer, state text not null default 'queued',
  attempts integer not null default 0, created_at integer not null, started_at integer, done_at integer, error text, response_id integer);
create index if not exists jobs_queue on jobs(state, priority desc, id);
create index if not exists jobs_requester on jobs(requester, state);
create table if not exists calls(at integer not null, outcome text not null, status integer not null, ms integer not null);
create index if not exists calls_at on calls(at);
create table if not exists kv(k text primary key, v text not null);
`;
// The Mac's own answers. Never made on the server: there the table is the archive's, with its checksum, and one made here
// first on an empty volume would be the wrong one for good.
const LEGACY = `
create table if not exists responses(id integer primary key, endpoint text not null, key text not null, params text not null, fetched_at integer not null,
  status integer not null, ms integer not null, outcome text not null, body text not null, next text);
create index if not exists responses_key on responses(key, fetched_at);
create index if not exists responses_endpoint on responses(endpoint, fetched_at);
create table if not exists agents(id text primary key, name text, round integer, direction text, state text, message text, started_at integer, updated_at integer);
`;

// Beside the archive, never sealed: which job each answer of the server's own crawl answered, and under which worker's key
// (a number the operator raises when the key is replaced), so what came in under a key can be named (024 AC-12).
const SERVED = "create table if not exists answer_job(response_id integer primary key, job_id integer not null, key_no integer not null, at integer not null);";

export class Queue {
  /** `o.archive`: the server's store (`add`). `o.free`, `o.minFree`: free space on the volume and what to keep of it. */
  constructor(db, rate, o = {}) { this.db = db; this.rate = rate; this.now = o.now ?? Date.now;
    this.archive = o.archive ?? null; this.free = o.free ?? null; this.minFree = o.minFree ?? 0;
    // shortcut: leases live in memory, so one handed out before a restart is refused after it and its job goes out again
    // when its minute is up; a column on `jobs` if a restart is ever seen to cost more than that one call.
    this.leases = new Map();
    // A lease that ended without its answer, for five minutes: that answer, if it still comes, is told to the rate once.
    this.spent = new Map(); this.unleased = 0;
    db.exec(JOBS + (this.archive ? SERVED : LEGACY));
    // A database from before the column is used as it is: adding it is a write to crawl.db the person runs by hand (cursor-fill.mjs).
    // The archive has no such column: its bodies never leave it, so a cursor is always worked out from the answer.
    this.cursors = !this.archive && db.prepare("pragma table_info(responses)").all().some((c) => c.name === "next");
  }

  /** Jobs in, ids out. A fresh answer completes a job at once (and pages on from it); `pages` counts the first. */
  enqueue(...specs) {
    const all = specs.flat();
    if (all.length > MAX_BATCH) throw new Error("a batch is a thousand jobs at most");
    for (const s of all) validate(s.endpoint, s.params);
    // One transaction a batch: whole or not at all, and one sync of the disk where each write is synced.
    const ids = [];
    this.db.exec("begin immediate");
    try {
      for (const s of all) {
        const pages = Math.min(Math.max(1, Math.trunc(s.pages ?? 1)), 10_000);
        ids.push(this.insert(s.endpoint, s.params, { priority: Math.trunc(s.priority ?? 0), requester: String(s.requester ?? "").slice(0, 80) || null, pagesLeft: pages - 1, maxAgeS: Math.trunc(s.max_age_s ?? 7 * DAY_S), parent: null }));
      }
      this.db.exec("commit");
    } catch (e) { this.db.exec("rollback"); throw e; }
    return ids;
  }
  insert(endpoint, params, o) {
    const key = keyOf(endpoint, params); const now = this.now();
    const { lastInsertRowid } = this.db.prepare("insert into jobs(endpoint, params, key, priority, requester, pages_left, max_age_s, parent, created_at) values (?,?,?,?,?,?,?,?,?)")
      .run(endpoint, JSON.stringify(params), key, o.priority, o.requester, o.pagesLeft, o.maxAgeS, o.parent, now);
    const jobId = Number(lastInsertRowid);
    // An answer whose body is gone (slice E) and whose cursor nobody kept cannot say where the read goes on: it is not an answer to reuse.
    const cached = this.db.prepare(`select id, body, ${this.cursors ? "next" : "null next"} from responses where key = ? and outcome in ('ok','client') and fetched_at >= ?
      and (${this.cursors ? "next is not null or " : ""}length(body) > 0) order by fetched_at desc limit 1`).get(key, now - o.maxAgeS * 1_000);
    if (cached) { this.finish(jobId, "done", cached.id); this.pageOn(jobId, endpoint, cached.next === null ? nextPage(endpoint, params, readBody(cached.body)) : fromCursor(endpoint, params, cached.next)); }
    return jobId;
  }
  pageOn(jobId, endpoint, next) {
    const j = this.job(jobId); if (!j || j.pages_left <= 0) return;
    // The next page's params come out of an answer: checked like a job anyone asks for, and a cursor that is not one queues nothing.
    if (next) try { validate(endpoint, next); } catch { return; }
    if (next) this.insert(endpoint, next, { priority: j.priority, requester: j.requester, pagesLeft: j.pages_left - 1, maxAgeS: j.max_age_s, parent: jobId });
  }
  finish(jobId, state, responseId = null, error = null) { this.leases.delete(jobId); this.db.prepare("update jobs set state = ?, done_at = ?, response_id = coalesce(?, response_id), error = ? where id = ?").run(state, this.now(), responseId, error, jobId); }
  job(jobId) { const j = this.db.prepare("select * from jobs where id = ?").get(jobId); return j ? { ...j, params: JSON.parse(j.params) } : null; }

  /**
   * A worker's ask: the next job when the rate allows and no call is out, else how long to wait. One call in flight,
   * whoever asks (024 AC-7). On the server the job carries a one-time lease and the server's time, which makes a first
   * page's cursor: a worker's clock chooses nothing.
   */
  next() {
    const now = this.now();
    for (const [lease, s] of this.spent) if (now - s.at > SPENT_MS) this.spent.delete(lease);
    for (const stale of this.db.prepare("select id, attempts from jobs where state = 'running' and started_at < ?").all(now - LEASE_MS)) {
      const lease = this.leases.get(stale.id); if (lease) this.spent.set(lease, { id: stale.id, at: now });
      this.leases.delete(stale.id);
      if (stale.attempts >= MAX_ATTEMPTS) this.finish(stale.id, "failed", null, "no answer"); else this.db.prepare("update jobs set state = 'queued' where id = ?").run(stale.id);
    }
    if (this.free && this.free() < this.minFree) return { waitMs: LOW_SPACE_WAIT_MS };
    this.rate.tick(now);
    const wait = this.rate.dueIn(now);
    if (wait > 0) return { waitMs: wait };
    if (this.db.prepare("select 1 from jobs where state = 'running' limit 1").get()) return { waitMs: TURN_WAIT_MS };
    const j = this.db.prepare("select * from jobs where state = 'queued' order by priority desc, id limit 1").get();
    if (!j) return { waitMs: 2_000 };
    this.db.prepare("update jobs set state = 'running', started_at = ?, attempts = attempts + 1 where id = ?").run(now, j.id);
    this.rate.began(now);
    const job = { id: j.id, endpoint: j.endpoint, params: JSON.parse(j.params) };
    if (this.archive) { job.lease = randomBytes(16).toString("hex"); job.now = now; this.leases.set(j.id, job.lease); }
    return { job };
  }
  leased(jobId, lease) {
    const have = this.leases.get(jobId);
    return typeof lease === "string" && have !== undefined && lease.length === have.length && timingSafeEqual(Buffer.from(lease), Buffer.from(have));
  }

  /**
   * A worker's answer: its status, its time and its text, and nothing else of it is read (024 AC-12). `{ outcome, stored }`.
   * On the server it counts only under a lease this queue gave: the job's own, or one that ended in the last five minutes,
   * whose answer is then told to the rate and not stored, so a 429 or a challenge that arrives late still pauses the crawl
   * (AC-9). Under any other lease it is nothing at all: a worker's key is no lever on the rate. On the Mac, as it always
   * was: an answer for a job that is not out is dropped.
   */
  result(r, { keyNo = 0 } = {}) {
    const now = this.now(); const j = this.job(r.id);
    const out = j !== null && j.state === "running";
    let held = out;
    if (this.archive) {
      held = out && this.leased(j.id, r.lease);
      const late = !held && typeof r.lease === "string" && this.spent.get(r.lease)?.id === r.id;
      if (!held && !late) { this.unleased++; return { outcome: "unleased", stored: false }; }
      if (late) this.spent.delete(r.lease);   // counted once
    } else if (!out) return { outcome: "late", stored: false };
    const body = typeof r.body === "string" ? r.body : "";
    let outcome = classify(r.status, body);
    this.db.prepare("insert into calls(at, outcome, status, ms) values (?,?,?,?)").run(now, outcome, r.status, r.ms);
    const events = this.rate.events.length;
    this.rate.record({ outcome, ms: r.ms, retryAfterMs: r.retryAfterMs }, now);
    if (this.rate.events.length > events) this.rate.events.at(-1).windows = this.windows(now);
    let stored = false;
    try {
      if (!held) return { outcome, stored };
      if (outcome === "ok" || outcome === "client") {
        if (!this.archive) {
          const text = outcome === "ok" ? toStore(j.endpoint, body) : body;
          const next = nextPage(j.endpoint, j.params, body);
          const { lastInsertRowid } = this.db.prepare(`insert into responses(endpoint, key, params, fetched_at, status, ms, outcome, body${this.cursors ? ", next" : ""}) values (?,?,?,?,?,?,?,?${this.cursors ? ",?" : ""})`)
            .run(j.endpoint, j.key, JSON.stringify(j.params), now, r.status, r.ms, outcome, deflateSync(text), ...(this.cursors ? [cursorOf(j.endpoint, next)] : []));
          this.finish(j.id, "done", Number(lastInsertRowid));
          if (outcome === "ok") this.pageOn(j.id, j.endpoint, next);
          stored = true;
        } else {
          // What a worker hands in is read like anything from outside: a text too deep to walk fails its job and nothing more.
          let text, next, why;
          try { text = outcome === "ok" ? toStore(j.endpoint, body) : body; next = nextPage(j.endpoint, j.params, body); why = unclean(j.endpoint, text); }
          catch { this.finish(j.id, "failed", null, "unreadable"); return { outcome: "unreadable", stored }; }
          if (why) {
            // The worker strips before it sends (BP-3). What still holds a stream address is not repaired here: it is refused,
            // and the crawl waits for a person, since the next answer would likely hold one too.
            this.finish(j.id, "failed", null, "dirty");
            this.rate.pause(now, DIRTY_PAUSE_MS); this.rate.events.push({ at: now, type: "dirty", job: j.id });
            outcome = "dirty";
          } else {
            // The answer, whose it is, and its job's end: one step or none.
            this.db.exec("begin immediate");
            try {
              const id = this.archive.add({ endpoint: j.endpoint, key: j.key, params: JSON.stringify(j.params), fetched_at: now, status: r.status, ms: r.ms, outcome, requesters: j.requester ? [j.requester] : [], priority: j.priority, text });
              this.db.prepare("insert into answer_job(response_id, job_id, key_no, at) values (?,?,?,?)").run(id, j.id, keyNo, now);
              this.finish(j.id, "done", id);
              if (outcome === "ok") this.pageOn(j.id, j.endpoint, next);
              this.db.exec("commit"); stored = true;
            } catch (e) { this.db.exec("rollback"); this.leases.set(j.id, r.lease); throw e; }
          }
        }
      } else if (j.attempts >= MAX_ATTEMPTS) this.finish(j.id, "failed", null, outcome);
      else { this.leases.delete(j.id); this.db.prepare("update jobs set state = 'queued', error = ? where id = ?").run(outcome, j.id); }
      return { outcome, stored };
    } finally {
      this.db.prepare("insert into kv(k, v) values ('rate', ?) on conflict(k) do update set v = excluded.v").run(JSON.stringify(this.rate.toJSON()));
    }
  }

  /** A job with its answer, for the dashboard and the agents. A body the Mac let go of (006 slice E) is null, and the answer says where it is. */
  detail(jobId) {
    const j = this.job(jobId); if (!j) return null;
    const r = j.response_id ? this.db.prepare("select status, outcome, fetched_at, body from responses where id = ?").get(j.response_id) : null;
    if (!r) return { ...j, response: null };
    if (!r.body.length) return { ...j, response: { ...r, body: null, gone: "the body is on the Bandpass server: this Mac let it go" } };
    const t = readBody(r.body); let body; try { body = JSON.parse(t); } catch { body = t.slice(0, 500); }
    return { ...j, response: { ...r, body } };
  }

  /** Stored answers after an id, oldest first, bodies parsed (null when gone or not JSON): how the planner learns of every answer, whoever asked (006 slice E). */
  answers(after, limit) {
    const parsed = (b) => { try { return JSON.parse(readBody(b)); } catch { return null; } };
    return this.db.prepare("select id, endpoint, params, fetched_at, outcome, body from responses where id > ? order by id limit ?").all(after, limit)
      .map((r) => ({ ...r, params: JSON.parse(r.params), body: parsed(r.body) }));
  }

  /** Calls in the last minute, hour and day: which window Bandcamp counts in shows when trouble comes. */
  windows(now) { const c = (ms) => this.db.prepare("select count(*) n from calls where at > ?").get(now - ms).n; return { minute: c(60_000), hour: c(3_600_000), day: c(86_400_000) }; }
}
