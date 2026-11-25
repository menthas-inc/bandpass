// The Bandpass server (spec 006). Slice A: the crawl's archive behind the upload key. Slice B: a fan's token and their heard record. `node:http` and `node:sqlite`,
// as ml/crawler/server.mjs; no framework. The server never calls Bandcamp (AC-1) and sends no CORS header: the
// extension's worker needs none with a host permission, and no web page can then read an answer.
// Run: BANDPASS_UPLOAD_KEY=... DATA_DIR=/data node server/main.mjs   (PORT=8080)
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { pipeline } from "node:stream";
import { createHash, timingSafeEqual } from "node:crypto";
import { pathToFileURL } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { Archive } from "./archive.mjs";
import { State } from "./state.mjs";
import { Take } from "./take.mjs";
import { Ask } from "./ask.mjs";
import { Nightly } from "./nightly.mjs";
import { fromEnv } from "./bucket.mjs";
import { Scrub } from "./scrub.mjs";
import { Links } from "./serve.mjs";
import { Seal } from "./seal.mjs";
import { Refused } from "./wire.mjs";
import { Like, likeBody } from "./like.mjs";

const MAX_LIKE = 64 * 1024;
const LIKES_A_MINUTE = 30;        // per fan (spec 020 AC-7a)
const SUPPLIED_A_DAY = 100;       // per fan, of requests that supply buyers
const LIKE_MS = 4_000;            // the server's own deadline, a second inside the device's five
const LIKE_WALKS = 4;             // at once, whoever asks: each walk holds its own arrays (about 18 MB at 1.75 M entities)
const DAY = 86_400_000;
const MAX_UPLOAD = 8 * 1024 * 1024;
const MAX_SYNC = 1024 * 1024;
const MAX_PLAYLISTS = 4 * 1024 * 1024;   // five thousand tracks with their titles
const SQLITE_FULL = 13;
const MINUTE = 60_000;
const WRONG_TOKENS = 10;          // in a minute, from one address
const CLOSED_MS = 10 * MINUTE;
const WRITES_A_MINUTE = 60;       // per fan
const READS_A_MINUTE = 30;        // per fan, of the list files (megabytes each)
const RELEASE_IDLE_MS = 120_000;  // a release download that moves nothing for this long is hung up on

const HttpError = Refused;
/** An answer that is not this server's JSON: a file as the nightly wrote it, or no body at all. */
class Raw { constructor(status, headers, body = null) { Object.assign(this, { status, headers, body }); } }

/** A fan's own file from the nightly (AC-23): `<data>/<kind>/<fanId>.json`, the fan from the token. 304 to the tag it was given. */
async function fanFile({ dataDir }, kind, fanId, req) {
  if (!dataDir) throw new HttpError(404, "no list yet");
  // A link is not followed: nothing placed in this folder can make a fan's route serve another file.
  let fh; try { fh = await fs.promises.open(path.join(dataDir, kind, `${fanId}.json`), fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW); } catch { throw new HttpError(404, "no list yet"); }
  try {
    const stat = await fh.stat();
    if (!stat.isFile()) throw new HttpError(404, "no list yet");
    const etag = `"${stat.size}-${Math.floor(stat.mtimeMs)}"`;
    if (req.headers["if-none-match"] === etag) return new Raw(304, { ETag: etag });
    return new Raw(200, { "Content-Type": "application/json; charset=utf-8", ETag: etag }, await fh.readFile());
  } finally { await fh.close(); }
}
/**
 * The night's own report (ml/dataset/night_report.py), for the operator's dashboard: the last night whole and a line a
 * night for the sixty before it. Times, sizes, counts and distributions; no fan, no title (the report's own test).
 */
const NIGHT_LIMIT_MS = 6 * 3_600_000;   // server/nightly.mjs LIMIT_MS
const quiet = (f) => { try { return f(); } catch { return null; } };
const LATE_MS = 26 * 3_600_000;   // AC-25
async function nightReport({ dataDir, seal, take, scrub, mode, now }) {
  const read = async (name) => { try { return await fs.promises.readFile(path.join(dataDir ?? "", "night", name), "utf8"); } catch { return ""; } };
  const parse = (t) => { try { return JSON.parse(t); } catch { return null; } };
  const latest = parse(await read("latest.json"));
  // A night that started after the last report is running (2026-11-20: the page showed nothing while one ran), or, past the
  // scheduler's six-hour limit, stopped without writing one: a deploy or the memory cap kills it before its own trap can.
  const rows = (await read("steps.jsonl")).split("\n").map(parse).filter(Boolean);
  const started = rows.find((r) => typeof r.started_at === "number")?.started_at;
  const running = started && started > (latest?.started_at ?? 0) ? {
    started_at: started, steps: rows.filter((r) => typeof r.name === "string"),
    ...((c) => (c ? { current: c } : {}))(parse(await read("current.json"))),
    ...(Date.now() - started > NIGHT_LIMIT_MS ? { abandoned: true } : {}),
  } : null;
  // The archive's copy in the bucket (spec 022 AC-6), as it says of itself; its failure is not the page's.
  const copy = () => quiet(() => ({ ...seal.state(), ...(scrub ? { scrub: quiet(() => scrub.state()) } : {}) }));
  // The runs on the jobs' side (022 slice B), apart, so that the server's own night reads as it always did.
  const modal = () => quiet(() => take.page());
  const history = (await read("history.jsonl")).split("\n").map(parse).filter(Boolean).slice(-60);
  const m = take ? modal() : null;
  // In serve the night is the jobs' run: its report and its progress are the page's, and its lines follow the server's in one history.
  const night = mode === "serve" && m ? { latest: m.latest, running: m.running, history: [...history, ...(m.history ?? [])].sort((a, b) => (a.finished_at ?? 0) - (b.finished_at ?? 0)).slice(-60) } : { latest, running, history };
  const ok = Math.max(0, ...night.history.filter((h) => h.outcome === "ok" && h.kind !== "train").map((h) => h.finished_at ?? 0), night.latest?.outcome === "ok" ? night.latest.finished_at ?? 0 : 0);
  return { ...night, late: now() - ok > LATE_MS, ...(seal ? { copy: copy() } : {}), ...(take ? { modal: m } : {}) };
}
/**
 * The newest dataset release whole (`<data>/dataset/vN`, the highest N whose manifest is written), as one tar stream: what
 * the Mac's research reads once its own copy of the answers is gone (AC-35). The Mac checks every file against the manifest.
 */
async function latestRelease(ctx, req) {
  const { dataDir } = ctx;
  if (ctx.mode === "serve") throw new HttpError(410, "the release has moved to its own bucket (spec 022)");
  const root = path.join(dataDir ?? "", "dataset");
  const names = dataDir ? await fs.promises.readdir(root).catch(() => []) : [];
  const v = names.filter((n) => /^v\d+$/.test(n) && fs.existsSync(path.join(root, n, "manifest.json"))).sort((a, b) => b.slice(1) - a.slice(1))[0];
  if (!v) throw new HttpError(404, "no release yet");
  // One at a time (a release is over a gigabyte), and a caller that stops reading is hung up on, which ends its tar.
  if (ctx.releasing) throw new HttpError(429, "a release is already being sent");
  ctx.releasing = true;
  req.socket.setTimeout(RELEASE_IDLE_MS, () => req.socket.destroy());
  const tar = spawn("tar", ["-cf", "-", "-C", root, v], { stdio: ["ignore", "pipe", "ignore"] });
  tar.on("error", () => { ctx.releasing = false; });   // no tar in the image: an empty archive, which the Mac refuses
  tar.on("close", () => { ctx.releasing = false; });
  return new Raw(200, { "Content-Type": "application/x-tar", "Content-Disposition": `attachment; filename="${v}.tar"` }, tar.stdout);
}
const digest = (s) => createHash("sha256").update(s).digest();
/** Compared as digests, so the time taken says nothing about the key or its length. */
const same = (a, b) => timingSafeEqual(digest(a), digest(b));

/** The body as JSON. Past the limit nothing more is kept; the rest is read and dropped so the 413 can be answered, up to four times the limit. */
function readJson(req, limit) {
  return new Promise((resolve, reject) => {
    if (!/^application\/json/.test(req.headers["content-type"] ?? "")) return reject(new HttpError(415, "content-type must be application/json"));
    let n = 0; const chunks = [];
    req.on("data", (c) => { n += c.length; if (n <= limit) chunks.push(c); else { chunks.length = 0; if (n > 4 * limit) reject(new HttpError(413, "too large")); } });
    // A caller that goes away mid-body: settle, so the handler answers (to nobody) and logs. A no-op once the body has ended.
    req.on("error", () => reject(new HttpError(400, "cut off")));
    req.on("close", () => reject(new HttpError(400, "cut off")));
    req.on("end", () => {
      if (n > limit) return reject(new HttpError(413, "too large"));
      try { resolve(JSON.parse(Buffer.concat(chunks).toString("utf8"))); } catch { reject(new HttpError(400, "not JSON")); }
    });
  });
}

/**
 * Every route there is. GET and POST only: nothing here updates or removes a stored answer (AC-5), and a test walks this list.
 * `auth` says whose credential opens it: the upload key (the Mac's crawl service) or a fan's token. Neither opens the other's
 * routes, and a fan route gets its fan from the token alone (SEC-2).
 */
export const ROUTES = [
  { method: "GET", path: "/health", run: () => ({ ok: true }) },
  { method: "GET", path: "/crawl/status", auth: "upload", run: ({ archive, jobs, scrub, state, mode }) => ({ ...archive.status(), ...(jobs ? { jobs: jobs.runs() } : mode === "serve" ? { jobs: state.jobRuns() } : {}), ...(scrub ? { check: quiet(() => scrub.figure()) } : {}) }) },
  // The listed fans, as ids, for the Mac's daily read of their public pages (AC-21).
  { method: "GET", path: "/crawl/fans", auth: "upload", run: ({ state }) => state.fans().map((f) => f.fanId) },
  { method: "GET", path: "/night", auth: "upload", run: (ctx) => nightReport(ctx) },
  { method: "GET", path: "/dataset/latest", auth: "upload", run: (ctx, _, __, ___, req) => latestRelease(ctx, req) },
  { method: "GET", path: "/recs", auth: "fan", metered: true, run: (ctx, _, __, fanId, req) => fanFile(ctx, "recs", fanId, req) },
  { method: "GET", path: "/scenes", auth: "fan", metered: true, run: (ctx, _, __, fanId, req) => fanFile(ctx, "scenes", fanId, req) },
  { method: "POST", path: "/crawl/responses", auth: "upload", limit: MAX_UPLOAD, run: ({ archive }, body, note) => {
    if (!body || !Array.isArray(body.rows)) throw new HttpError(400, "rows");
    note(`rows=${body.rows.length}`);
    return archive.store(body.rows);
  } },
  { method: "GET", path: "/me", auth: "fan", run: (_, __, ___, fanId) => ({ fanId }) },
  { method: "POST", path: "/sync/heard", auth: "fan", limit: MAX_SYNC, run: ({ state }, body, note, fanId) => {
    if (!body || typeof body !== "object") throw new HttpError(400, "body");
    const out = state.heardSync(fanId, body.since, body.add);
    note(`in=${body.add.length} out=${out.add.length}`);
    return out;
  } },
  // Slice D. Counts go to the log; what is in a body never does (AC-31).
  { method: "POST", path: "/sync/negatives", auth: "fan", limit: MAX_SYNC, run: ({ state }, body, note, fanId) => {
    const out = state.negativesSync(fanId, body);
    note(`in=${body.add.length + body.remove.length} set=${out.set ? out.set.length : "same"}`);
    return out;
  } },
  { method: "POST", path: "/sync/listens", auth: "fan", limit: MAX_SYNC, run: ({ state }, body, note, fanId) => {
    if (!body || typeof body !== "object") throw new HttpError(400, "body");
    const out = state.listensAdd(fanId, body.rows);
    note(`in=${body.rows.length} stored=${out.stored}`);
    return out;
  } },
  { method: "POST", path: "/sync/actions", auth: "fan", limit: MAX_SYNC, run: ({ state }, body, note, fanId) => {
    if (!body || typeof body !== "object") throw new HttpError(400, "body");
    const out = state.actionsAdd(fanId, body.rows);
    note(`in=${body.rows.length} stored=${out.stored}`);
    return out;
  } },
  { method: "POST", path: "/sync/playlists", auth: "fan", limit: MAX_PLAYLISTS, run: ({ state }, body, note, fanId) => {
    const out = state.playlistsSync(fanId, body);
    note(`in=${body.playlists.length + body.tracks.length} out=${out.playlists.length + out.tracks.length}`);
    return out;
  } },
  // Spec 020: music like a seed, walked over the night's index. A POST so that every id travels in the body; nothing of
  // it is kept or logged (AC-7), and the counts below live in memory only.
  { method: "POST", path: "/like", auth: "fan", limit: MAX_LIKE, run: async ({ like, likes, asking, supplied, now }, body, note, fanId, req) => {
    if (likes.add(fanId, now()) > LIKES_A_MINUTE) throw new HttpError(429, "too many requests this minute");
    const ask = likeBody(body);
    if (!like) throw new HttpError(404, "none");
    if (asking.has(fanId)) throw new HttpError(409, "a request is already running");
    if (asking.size >= LIKE_WALKS) throw new HttpError(503, "busy");
    if (ask.buyers) {
      // shortcut: lost on a restart; move to state.db if the daily limit is ever seen to matter.
      const day = Math.floor(now() / DAY); const had = supplied.get(fanId);
      const n = had?.day === day ? had.n + 1 : 1;
      if (n > SUPPLIED_A_DAY) throw new HttpError(429, "too many requests with buyers today");
      supplied.set(fanId, { day, n });
    }
    asking.add(fanId);
    try {
      const out = await like.ask(ask, { deadline: Date.now() + LIKE_MS, closed: () => req.socket.destroyed });
      // Not the seed's buyer count: beside the index, that number names the album asked about (AC-7).
      note(`list=${out.items.length ? 1 : 0} thin=${out.thin ? 1 : 0}`);
      return out;
    } finally { asking.delete(fanId); }
  } },
];

/** Counts inside a rolling minute, per key. shortcut: in memory, so a deploy forgets them; move to state.db when a second person is listed. */
export class Minute {
  constructor(cap = 10_000) { this.at = new Map(); this.cap = cap; }
  add(key, now) {
    const t = (this.at.get(key) ?? []).filter((x) => now - x < MINUTE); t.push(now); this.at.set(key, t);
    // Past the cap, what has expired goes; what is still counting never does.
    if (this.at.size > this.cap) for (const [k, v] of this.at) if (now - v.at(-1) >= MINUTE) this.at.delete(k);
    return t.length;
  }
  count(key, now) { return (this.at.get(key) ?? []).filter((x) => now - x < MINUTE).length; }
}

/** The request handler. Its log lines hold the route, the status, the time, a fan id and counts: never a body, a key or a name (BP-6). */
export function createApp({ archive, state, uploadKey, log = console.log, now = Date.now, dataDir = null, jobs = null, seal = null, take = null, scrub = null, mode = "off", like = dataDir ? new Like(path.join(dataDir, "like", "index.db")) : null }) {
  if (typeof uploadKey !== "string" || uploadKey.length < 32) throw new Error("the upload key is missing or shorter than 32 characters");
  const ctx = { archive, state, dataDir, jobs, seal, take, scrub, mode, like, now, likes: new Minute(), asking: new Set(), supplied: new Map() };
  const wrong = new Minute(); const writes = new Minute(); const reads = new Minute(); const closed = new Map();
  return async (req, res) => {
    const t0 = Date.now(); const notes = [];
    let pathname = "-"; let status = 500; let out = { error: "server" };
    res.on("error", () => {});   // a caller that hung up is not this process's error
    try {
      try { pathname = new URL(req.url, "http://server").pathname.slice(0, 80); } catch { throw new HttpError(400, "target"); }
      const here = ROUTES.filter((r) => r.path === pathname);
      const route = here.find((r) => r.method === req.method);
      if (!here.length) throw new HttpError(404, "not found");
      if (!route) throw new HttpError(405, "method");
      let fanId = null;
      if (route.auth) {
        const given = /^Bearer (.+)$/.exec(req.headers.authorization ?? "")?.[1];
        if (route.auth === "fan") fanId = state.fanOf(given);
        if (route.auth === "upload" ? !given || !same(given, uploadKey) : fanId === null) {
          // Wrong tokens are slowed, then refused (AC-10). Keyed on the connection and on no header: a caller cannot claim another
          // address, and behind the host's edge, where every caller arrives from the edge, this is one count for all of them.
          // That harms nobody, because a right token always passes: a fan cannot be locked out by someone else's guessing.
          const from = String(req.socket.remoteAddress ?? "-");
          if ((closed.get(from) ?? 0) > now()) throw new HttpError(429, "too many wrong tokens from this address");
          closed.delete(from);
          if (wrong.add(from, now()) >= WRONG_TOKENS) { closed.set(from, now() + CLOSED_MS); wrong.at.delete(from); }
          throw new HttpError(401, "key");
        }
        if (fanId !== null) {
          notes.push(`fan=${fanId}`);
          if (req.method === "POST" && writes.add(fanId, now()) > WRITES_A_MINUTE) throw new HttpError(429, "too many writes this minute");
          if (route.metered && reads.add(fanId, now()) > READS_A_MINUTE) throw new HttpError(429, "too many reads this minute");
        }
      }
      const body = route.limit ? await readJson(req, route.limit) : undefined;
      out = await route.run(ctx, body, (n) => notes.push(n), fanId, req);
      status = out instanceof Raw ? out.status : 200;
    } catch (e) {
      if (e instanceof Refused) { status = e.status; out = { error: e.message }; }
      else if (e?.errcode === SQLITE_FULL) { status = 507; out = { error: "the volume is full" }; }
      else notes.push(`err=${String(e?.code ?? e?.name ?? "unknown").slice(0, 40)}`);
    }
    // A body this server did not read to its end (no key, no such route, too large) is not read at all: answer and hang up.
    const hangUp = !req.complete;
    const raw = out instanceof Raw ? out : null;
    res.writeHead(status, { ...(raw ? raw.headers : { "Content-Type": "application/json" }), "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...(hangUp ? { Connection: "close" } : {}) });
    // A stream (the release): a caller that goes away ends its source too.
    if (raw?.body?.pipe) pipeline(raw.body, res, () => {});
    else res.end(raw ? raw.body ?? undefined : JSON.stringify(out), () => { if (hangUp) req.destroy(); });
    log([req.method, pathname, status, `${Date.now() - t0}ms`, ...notes].join(" "));
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const DATA = process.env.DATA_DIR ?? "/data";
  const db = new DatabaseSync(path.join(DATA, "archive.db"));
  // synchronous = full: an acknowledged batch is on disk. The Mac records the acknowledgement and will one day let go of its copy on it.
  db.exec("pragma journal_mode = wal; pragma synchronous = full;");
  const stateDb = new DatabaseSync(path.join(DATA, "state.db"));
  stateDb.exec("pragma journal_mode = wal; pragma synchronous = full;");
  // The nightly (slice C): BANDPASS_NIGHTLY is its command; without one this server builds nothing.
  const state = new State(stateDb);
  const archive = new Archive(db);
  // Spec 022 slice A: the archive's copy in the bucket, a chunk a minute at most; without a bucket set there is none.
  const bucket = fromEnv(process.env, process.env.BANDPASS_R2_ARCHIVE ?? "bandpass-archive");
  const seal = bucket ? new Seal({ archive, bucket, dir: path.join(DATA, "seal") }) : null;
  // What is at rest, read again over and over (AC-33): a file a minute while any is unread, then each within thirty days.
  const scrub = seal ? new Scrub({ archive, bucket, db: stateDb, dir: path.join(DATA, "scrub"), sealed: () => seal.state().lastId }) : null;
  if (seal) setInterval(() => { seal.tick(); scrub.tick(); }, 60_000);
  // Slices B and C: BANDPASS_JOBS = shadow (the jobs beside the server's own night) or serve (their lists in service, the own
  // night off); anything else, or no bucket, is off. Read at start: setting it back to shadow or off brings the own night back (AC-29).
  const work = fromEnv(process.env, process.env.BANDPASS_R2_WORK ?? "bandpass-work");
  const mode = bucket && work && ["shadow", "serve"].includes(process.env.BANDPASS_JOBS) ? process.env.BANDPASS_JOBS : "off";
  const ask = mode !== "off" ? new Ask({ state, archive: bucket, work, dataDir: DATA, mode }) : null;
  const links = new Links(DATA); links.migrate();
  const take = ask ? new Take({ state, work, releases: fromEnv(process.env, process.env.BANDPASS_R2_RELEASES ?? "bandpass-releases"), links, dataDir: DATA, mode }) : null;
  links.start(mode, (kind) => take.order(kind));
  if (ask) setInterval(() => { ask.tick(); take.tick(); }, 60_000);
  // The nightly (006 slice C): BANDPASS_NIGHTLY is its command. Never in serve: the folders it writes are not the ones served.
  const jobs = process.env.BANDPASS_NIGHTLY && mode !== "serve" ? new Nightly({ db: stateDb, command: process.env.BANDPASS_NIGHTLY, hourUtc: Number(process.env.BANDPASS_NIGHTLY_HOUR_UTC ?? 9), ask: () => ask?.today() ?? null }) : null;
  if (jobs) setInterval(() => jobs.tick(), 60_000);
  const app = createApp({ archive, state, uploadKey: process.env.BANDPASS_UPLOAD_KEY, dataDir: DATA, jobs, seal, take, scrub, mode });
  const port = Number(process.env.PORT ?? 8080);
  http.createServer(app).listen(port, "::", () => console.log(`bandpass server on :${port}`));
}
