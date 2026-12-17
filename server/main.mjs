// The Bandpass server (spec 006). Slice A: the crawl's archive behind the upload key. Slice B: a fan's token and their heard record. `node:http` and `node:sqlite`,
// as ml/crawler/server.mjs; no framework. The server never calls Bandcamp (AC-1) and sends no CORS header: the
// extension's worker needs none with a host permission, and no web page can then read an answer.
// Run: BANDPASS_UPLOAD_KEY=... DATA_DIR=/data node server/main.mjs   (PORT=8080)
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { createHash, timingSafeEqual } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { Archive } from "./archive.mjs";
import { State } from "./state.mjs";
import { Take } from "./take.mjs";
import { Ask } from "./ask.mjs";
import { fromEnv } from "./bucket.mjs";
import { Scrub } from "./scrub.mjs";
import { Links } from "./serve.mjs";
import { Seal } from "./seal.mjs";
import { Refused } from "./wire.mjs";
import { Like, likeBody } from "./like.mjs";
import { Taste, tasteBody } from "./taste.mjs";
import { Picks, picksBody } from "./picks.mjs";
import { Atlas } from "./scenes.mjs";
import { MAX_RESULT, openCrawl } from "./crawl.mjs";
import { Remote } from "./remote.mjs";
import { HEADERS as OPS_HEADERS, Ops, file as opsFile } from "./ops.mjs";

const OPS_ACTIONS = ["pause", "resume", "faster", "slower", "reset", "reset_ceiling", "set", "auto"];
const MAX_LIKE = 64 * 1024;
const LIKES_A_MINUTE = 30;        // per fan (spec 020 AC-7a)
const SUPPLIED_A_DAY = 100;       // per fan, of requests that supply buyers
const LIKE_MS = 4_000;            // the server's own deadline, a second inside the device's five
const TASTE_KEYS_A_DAY = 200_000; // per fan (026 AC-11): a 20,000-item collection is ten asks of 2,000
const TASTE_A_FAN = 2;            // in flight a fan: each device asks one run at a time, and the reads are on the one thread the syncs are answered on
const SCENES_A_FAN = 2;           // in flight a fan, shared across /scenes/album and /scenes/radio (spec 031, matching /taste's)
const OPEN_A_MINUTE = 60;         // of the routes with no token, from one address (spec 037 AC-9)
const OPEN_FOR_ALL = 600;         // and from everyone
const LIKE_A_FAN = 3;             // in flight a fan (027 AC-9; 020 allowed one)
const LIKE_WALKS = 4;             // at once, whoever asks: each walk holds its own arrays (about 18 MB at 1.75 M entities)
const DAY = 86_400_000;
const MAX_UPLOAD = 8 * 1024 * 1024;
const MAX_SYNC = 1024 * 1024;
const MAX_REMOTE = 2 * 1024 * 1024;       // 5,000 tracks with their words (038)
const REMOTE_STATES_A_MINUTE = 240;   // per fan, apart from the syncs' writes (038 AC-30)
const REMOTE_PRESSES_A_MINUTE = 120;
const HELD_LIMIT = 4 * 1024 * 1024;   // a reader that lets this much wait is closed
const MAX_PLAYLISTS = 4 * 1024 * 1024;   // five thousand tracks with their titles
const SQLITE_FULL = 13;
const MINUTE = 60_000;
const WRONG_TOKENS = 10;          // in a minute, from one address
const CLOSED_MS = 10 * MINUTE;
const WRITES_A_MINUTE = 60;       // per fan
const READS_A_MINUTE = 30;        // per fan, of the list files (megabytes each)
const RESULTS_A_MINUTE = 300;     // from the crawl's worker (spec 024)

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
 * The night's report (ml/dataset/night_report.py), for the operator's dashboard: the jobs' last run whole, what is running there,
 * and a line a night for the sixty before it, the server's own past nights among them. Times, sizes, counts and distributions; no fan, no title.
 */
const quiet = (f) => { try { return f(); } catch { return null; } };
const LATE_MS = 26 * 3_600_000;   // AC-25
async function nightReport({ dataDir, seal, take, scrub, now }) {
  const parse = (t) => { try { return JSON.parse(t); } catch { return null; } };
  // The nights the server ran itself before spec 022 slice D: history only.
  const own = (await fs.promises.readFile(path.join(dataDir ?? "", "night", "history.jsonl"), "utf8").catch(() => "")).split("\n").map(parse).filter(Boolean);
  // The archive's copy in the bucket (spec 022 AC-6), as it says of itself; its failure is not the page's.
  const copy = () => quiet(() => ({ ...seal.state(), ...(scrub ? { scrub: quiet(() => scrub.state()) } : {}) }));
  const m = take ? quiet(() => take.page()) : null;
  const history = [...own, ...(m?.history ?? [])].sort((a, b) => (a.finished_at ?? 0) - (b.finished_at ?? 0)).slice(-60);
  const latest = m?.latest ?? null;
  const ok = Math.max(0, ...history.filter((h) => h.outcome === "ok" && h.kind !== "train").map((h) => h.finished_at ?? 0), latest?.outcome === "ok" ? latest.finished_at ?? 0 : 0);
  return { latest, running: m?.running ?? null, history, late: now() - ok > LATE_MS, ...(seal ? { copy: copy() } : {}), ...(take ? { modal: m } : {}) };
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

/** The one answer the handler neither ends nor hangs up on (spec 038): `open(res)` is called once the head is out, and its log line is written at the close. */
class Held { constructor(open) { this.open = open; } }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** The asking device: a random id it made, and its kind as the system gives it (AC-4). */
function deviceOf(req) {
  const device = req.headers["x-device"], name = req.headers["x-device-name"];
  if (!UUID.test(device ?? "") || !/^[\x20-\x7e]{1,40}$/.test(name ?? "")) throw new HttpError(400, "x-device and x-device-name");
  return { device: device.toLowerCase(), name };
}
function remoteLive({ remote }, note, fanId, req) {
  const { device, name } = deviceOf(req);
  if (!remote.canOpen(fanId, device)) throw new HttpError(503, "busy");
  const token = /^Bearer (.+)$/.exec(req.headers.authorization)[1];
  note(`devices=${(remote.fans.get(fanId)?.conns.size ?? 0) + 1}`);
  return new Held((res) => {
    const conn = { fan: fanId, device, name, token,
      send: (e) => { if (res.destroyed || res.writableEnded) return; res.write(`data: ${JSON.stringify(e)}\n\n`); if (res.writableLength > HELD_LIMIT) { remote.drop(conn); res.destroy(); } },
      close: () => res.end() };
    res.on("close", () => remote.drop(conn));
    remote.live(conn);
  });
}
/** A device's post or press. */
const remoteCall = (apply) => ({ remote }, body, note, fanId, req) => {
  const { device, name } = deviceOf(req);
  return apply(remote, fanId, device, name, body, note);
};

/** The crawl (spec 024), or a 409: with it off, its routes say so and do nothing (AC-17). */
const crawlOf = (ctx) => { if (!ctx.crawl) throw new HttpError(409, "the crawl is off"); return ctx.crawl; };
const query = (req) => Object.fromEntries(new URL(req.url, "http://server").searchParams);

// ---- spec 031: the scenes atlas ----
/** The fan's own cut (the same file GET /scenes serves), as a Set of node ids; no file yet is an empty cut, not a 404. */
function fanCutSet(dataDir, fanId) {
  if (!dataDir) return new Set();
  try {
    const j = JSON.parse(fs.readFileSync(path.join(dataDir, "scenes", `${fanId}.json`), "utf8"));
    return new Set(Array.isArray(j?.nodes) ? j.nodes.map((n) => n?.id).filter(Number.isInteger) : []);
  } catch { return new Set(); }
}
// ---- the operator's page, hosted (spec 028) ----
/**
 * The page's sign-in, or a 404: without a password hash and a signing secret set, no /ops address exists (AC-4). The server
 * speaks plain http behind the host's edge; where the edge says a request came in over http, nothing of /ops is served and
 * no password is taken.
 */
const opsOf = (ctx, req) => {
  if (!ctx.ops) throw new HttpError(404, "not found");
  if ((req.headers["x-forwarded-proto"] ?? "https") !== "https") throw new HttpError(400, "https only");
  return ctx.ops;
};
/** The same, signed in: the cookie is the only thing that opens the page's data and its actions (AC-3). */
const signedIn = (ctx, req) => { const ops = opsOf(ctx, req); if (!ops.valid(req.headers.cookie)) throw new HttpError(401, "sign in"); return ops; };
/** A request that changes something is this site's own: the cookie is not sent on another site's, and an Origin that is not this server's is refused all the same. */
const sameSite = (req) => { const origin = req.headers.origin; if (!origin) return; let host = null; try { host = new URL(origin).host; } catch { /* not an address */ } if (host !== req.headers.host) throw new HttpError(403, "origin"); };
/** Who is asking, for the count of wrong passwords: the address the edge names, else the connection's. */
const clientOf = (req) => String(req.headers["x-real-ip"] ?? req.socket.remoteAddress ?? "-").slice(0, 64);
/** A route with no token (spec 037): counted before the atlas is read. A refused ask spends nothing of what everyone shares. */
const openTo = ({ opens, now }, req) => {
  const from = clientOf(req);
  if (opens.count(from, now()) >= OPEN_A_MINUTE || opens.count("", now()) >= OPEN_FOR_ALL) throw new HttpError(429, "too many asks this minute");
  opens.add(from, now()); opens.add("", now());
};
function sceneNames(atlas, note, req) {
  if (!atlas) throw new HttpError(404, "none");
  const out = atlas.names();
  if (req.headers["if-none-match"] === out.etag) return new Raw(304, { ETag: out.etag });
  note(`scenes=${out.count}`);
  const zip = /\bgzip\b/.test(req.headers["accept-encoding"] ?? "");
  return new Raw(200, { "Content-Type": "application/json; charset=utf-8", ETag: out.etag, Vary: "Accept-Encoding", ...(zip ? { "Content-Encoding": "gzip" } : {}) }, zip ? out.gz : out.body);
}
/** `open`: asked with no token, so only a radio the list names is answered, never another part of the atlas. */
function sceneRadio(atlas, body, note, open = false) {
  const id = body && typeof body === "object" ? body.id : undefined;
  if (!Number.isInteger(id)) throw new HttpError(400, "id");
  if (!atlas || (open && !atlas.lists(id))) throw new HttpError(404, "none");
  const out = atlas.radio(id);
  note(`albums=${out.albums.length} dropped=${out.dropped}`);
  return out;
}
const opsJson = (body, headers = {}) => new Raw(200, { "Content-Type": "application/json", ...OPS_HEADERS, ...headers }, JSON.stringify(body));
const opsStatic = (name) => ({ method: "GET", path: `/ops/${name}`, quiet: true, run: (ctx, _, __, ___, req) => { opsOf(ctx, req); const f = opsFile(name); return new Raw(200, { "Content-Type": f.type, ...OPS_HEADERS }, f.body); } });
const OPS_ROUTES = [
  { method: "GET", path: "/ops", quiet: true, run: (ctx, _, __, ___, req) => {
    if (!opsOf(ctx, req).valid(req.headers.cookie)) return new Raw(302, { Location: "/ops/login", ...OPS_HEADERS });
    const f = opsFile("index.html"); return new Raw(200, { "Content-Type": f.type, ...OPS_HEADERS }, f.body);
  } },
  { method: "GET", path: "/ops/login", quiet: true, run: (ctx, _, __, ___, req) => { opsOf(ctx, req); const f = opsFile("login.html"); return new Raw(200, { "Content-Type": f.type, ...OPS_HEADERS }, f.body); } },
  ...["app.js", "app.css", "login.js", "fonts/Inter.woff2", "fonts/InterTight-600.woff2"].map(opsStatic),
  { method: "POST", path: "/ops/api/login", limit: 4_096, run: async (ctx, body, _, __, req) => {
    const ops = opsOf(ctx, req);
    if (!body || typeof body.password !== "string" || body.password.length === 0 || body.password.length > 1_000) throw new HttpError(400, "password");
    const value = await ops.signIn(body.password, clientOf(req));
    if (!value) throw new HttpError(401, "no");
    return opsJson({ ok: true }, { "Set-Cookie": ops.setCookie(value) });
  } },
  { method: "POST", path: "/ops/api/logout", limit: 1_024, run: (ctx, _, __, ___, req) => { const ops = signedIn(ctx, req); sameSite(req); return opsJson({ ok: true }, { "Set-Cookie": ops.clearCookie() }); } },
  // What the server already reports, together: counts, times, sizes and outcomes; no fan, no title, no key (AC-7).
  { method: "GET", path: "/ops/api/summary", quiet: true, run: async (ctx, _, __, ___, req) => { signedIn(ctx, req); return opsJson({ now: ctx.now(), night: await nightReport(ctx), crawl: ctx.crawl ? ctx.crawl.state() : null }); } },
  // The page's actions (AC-6): pause, resume and the speed knobs; the rate's own clamp keeps the ramp's floor and a ceiling.
  { method: "POST", path: "/ops/api/crawl", limit: 1_024, run: (ctx, body, note, ___, req) => {
    signedIn(ctx, req); sameSite(req);
    if (!OPS_ACTIONS.includes(body?.action)) throw new HttpError(400, "action");
    // An exact speed is a call every 1 to 30 s (the ramp's floor to the backoff's end); auto takes a boolean.
    if (body.action === "set" && !(Number.isFinite(body.ms) && body.ms >= 1_000 && body.ms <= 30_000)) throw new HttpError(400, "ms");
    if (body.action === "auto" && typeof body.on !== "boolean") throw new HttpError(400, "on");
    const out = crawlOf(ctx).rateAct({ action: body.action, ms: body.ms, on: body.on });
    note(`action=${body.action}`);
    return opsJson({ ok: true, ...out });
  } },
];

/**
 * Every route there is. GET and POST only: nothing here updates or removes a stored answer (AC-5), and a test walks this list.
 * `auth` says whose credential opens it: the upload key (the operator's: the Mac's crawl service and its page), a fan's
 * token, or the crawl worker's key (spec 024). None opens another's routes, and a fan route gets its fan from the token alone (SEC-2).
 */
export const ROUTES = [
  { method: "GET", path: "/health", run: () => ({ ok: true }) },
  { method: "GET", path: "/crawl/status", auth: "upload", run: ({ archive, scrub, state, mode }) => ({ ...archive.status(), ...(mode === "serve" ? { jobs: state.jobRuns() } : {}), ...(scrub ? { check: quiet(() => scrub.figure()) } : {}) }) },
  // The listed fans, as ids, for the Mac's daily read of their public pages (AC-21).
  { method: "GET", path: "/crawl/fans", auth: "upload", run: ({ state }) => state.fans().map((f) => f.fanId) },
  { method: "GET", path: "/night", auth: "upload", run: (ctx) => nightReport(ctx) },
  { method: "GET", path: "/recs", auth: "fan", metered: true, run: (ctx, _, __, fanId, req) => fanFile(ctx, "recs", fanId, req) },
  { method: "GET", path: "/scenes", auth: "fan", metered: true, run: (ctx, _, __, fanId, req) => fanFile(ctx, "scenes", fanId, req) },
  // Spec 032: the atlas's search index, the same for every fan; the phone searches it itself, so nothing typed is sent.
  // Made once a night, gzipped for a client that takes it; a 304 costs nothing.
  { method: "GET", path: "/scenes/names", auth: "fan", metered: true, run: ({ atlas }, _, note, __, req) => sceneNames(atlas, note, req) },
  // Spec 037: Radio without a login. The two answers that are the same for everyone, and nothing else, with no token: metered by address
  // and for everyone together, and neither is logged but as the counts the fan routes log.
  { method: "GET", path: "/open/scenes/names", run: (ctx, _, note, __, req) => { openTo(ctx, req); return sceneNames(ctx.atlas, note, req); } },
  { method: "POST", path: "/open/scenes/radio", limit: 1024, run: (ctx, body, note, _, req) => { openTo(ctx, req); return sceneRadio(ctx.atlas, body, note, true); } },
  { method: "POST", path: "/crawl/responses", auth: "upload", limit: MAX_UPLOAD, run: ({ archive }, body, note) => {
    if (!body || !Array.isArray(body.rows)) throw new HttpError(400, "rows");
    note(`rows=${body.rows.length}`);
    return archive.store(body.rows);
  } },
  // Spec 024: the crawl's queue. A worker asks for a job and hands in its answer; it can do nothing else here (AC-10).
  // `quiet`: an ask that hands out nothing writes no log line. Counts and outcomes are noted, never a param or an answer's text (AC-16).
  { method: "GET", path: "/crawl/next", auth: "worker", quiet: true, run: (ctx, _, note, __, req) => {
    if (!ctx.crawl) return { waitMs: 60_000 };
    const n = ctx.crawl.next(query(req).start === "1");
    if (n.job) note("job=1");
    return n;
  } },
  { method: "POST", path: "/crawl/result", auth: "worker", limit: MAX_RESULT + 4_096, run: (ctx, body, note) => {
    // The rate's fastest is four calls a second; more answers than that a minute are not a worker working.
    if (ctx.results.add("worker", ctx.now()) > RESULTS_A_MINUTE) throw new HttpError(429, "too many answers this minute");
    const r = crawlOf(ctx).result(body);
    note(`outcome=${r.outcome} stored=${r.stored ? 1 : 0}`);
    return { ok: true };
  } },
  { method: "GET", path: "/crawl/state", auth: "upload", run: (ctx) => crawlOf(ctx).state() },
  { method: "GET", path: "/crawl/jobs", auth: "upload", run: (ctx, _, __, ___, req) => crawlOf(ctx).jobs(query(req)) },
  { method: "POST", path: "/crawl/jobs", auth: "upload", limit: MAX_SYNC, run: (ctx, body, note) => { const ids = crawlOf(ctx).enqueue(body); note(`jobs=${ids.length}`); return { ids }; } },
  { method: "GET", path: "/crawl/job", auth: "upload", run: (ctx, _, __, ___, req) => crawlOf(ctx).job(Number(query(req).id)) },
  { method: "GET", path: "/crawl/policy", auth: "upload", run: (ctx) => crawlOf(ctx).policy() },
  { method: "POST", path: "/crawl/policy", auth: "upload", limit: 64 * 1024, run: (ctx, body) => crawlOf(ctx).setPolicy(body) },
  { method: "GET", path: "/crawl/users", auth: "upload", run: (ctx) => crawlOf(ctx).users() },
  { method: "POST", path: "/crawl/users", auth: "upload", limit: 1_024, run: (ctx, body) => crawlOf(ctx).setUser(body) },
  { method: "POST", path: "/crawl/rate", auth: "upload", limit: 1_024, run: (ctx, body) => crawlOf(ctx).rateAct(body) },
  ...OPS_ROUTES,
  // Spec 038: remote control. A held event stream a device keeps while it has a reason to, and the two posts; nothing is stored (AC-29), and the log holds counts and a press's kind.
  { method: "GET", path: "/remote/live", auth: "fan", run: (ctx, _, note, fanId, req) => remoteLive(ctx, note, fanId, req) },
  { method: "POST", path: "/remote/state", auth: "fan", own: ["rstates", REMOTE_STATES_A_MINUTE], quiet: true, limit: MAX_REMOTE, run: remoteCall((remote, fan, device, name, body, note) => {
    const out = remote.state(fan, device, name, body);
    if (Array.isArray(body.queue)) note(`rows=${body.queue.length}`);
    return out.conflict ? new Raw(409, { "Content-Type": "application/json" }, JSON.stringify(out.conflict)) : out;
  }) },
  { method: "POST", path: "/remote/press", auth: "fan", own: ["rpresses", REMOTE_PRESSES_A_MINUTE], limit: MAX_REMOTE, run: remoteCall((remote, fan, device, name, body, note) => {
    const out = remote.press(fan, device, name, body);
    note(`press=${body.press}`); const rows = body.queue?.items ?? body.refs; if (Array.isArray(rows)) note(`rows=${rows.length}`);
    return out;
  }) },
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
  // Spec 034 AC-7: what does not belong in a radio, sent and never read back.
  { method: "POST", path: "/sync/misfits", auth: "fan", limit: MAX_SYNC, run: ({ state }, body, note, fanId) => {
    if (!body || typeof body !== "object") throw new HttpError(400, "body");
    const out = state.misfitsAdd(fanId, body.rows);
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
  { method: "POST", path: "/like", auth: "fan", limit: MAX_LIKE, run: async ({ like, likes, asking, supplied, now, taste }, body, note, fanId, req) => {
    if (likes.add(fanId, now()) > LIKES_A_MINUTE) throw new HttpError(429, "too many requests this minute");
    const ask = likeBody(body);
    if (!like) throw new HttpError(404, "none");
    // 027 AC-9: three in flight a fan (the web and the phone, or two tabs restored together), and LIKE_WALKS in all: the total counts
    // walks, not fans, so the memory ceiling 020 stated still holds. shortcut: one fan can hold three of the four; make it fair
    // between fans when a second person is listed.
    const mine = asking.get(fanId) ?? 0;
    if (mine >= LIKE_A_FAN) throw new HttpError(409, "three requests are already running");
    let walks = 0; for (const n of asking.values()) walks += n;
    if (walks >= LIKE_WALKS) throw new HttpError(503, "busy");
    if (ask.buyers) {
      // shortcut: lost on a restart; move to state.db if the daily limit is ever seen to matter.
      const day = Math.floor(now() / DAY); const had = supplied.get(fanId);
      const n = had?.day === day ? had.n + 1 : 1;
      if (n > SUPPLIED_A_DAY) throw new HttpError(429, "too many requests with buyers today");
      supplied.set(fanId, { day, n });
    }
    asking.set(fanId, mine + 1);
    try {
      // 027 slice C: Nearby albums reads the night's vectors file beside the index, through the same counters as a walk (AC-19).
      const out = await like.ask(ask, { deadline: Date.now() + LIKE_MS, closed: () => req.socket.destroyed, near: taste ?? undefined });
      // Not the seed's buyer count: beside the index, that number names the album asked about (AC-7). The engine's word and nothing of the seed.
      note(ask.engine === "near" ? `engine=near list=${out.items.length ? 1 : 0}` : `list=${out.items.length ? 1 : 0} thin=${out.thin ? 1 : 0}`);
      return out;
    } finally { const left = asking.get(fanId) - 1; if (left > 0) asking.set(fanId, left); else asking.delete(fanId); }
  } },
  // Spec 026: the asking fan's score for each album of a list it is sorting. The fan is the token's (SEC-2); the body holds keys and
  // nothing else that is read. It is a fan's POST, so it counts against the minute's writes with the syncs and has no minute cap of its own.
  // Nothing is stored, and the log holds two counts (BP-6).
  { method: "POST", path: "/taste", auth: "fan", limit: MAX_LIKE, run: async ({ taste, tasted, tasting, now }, body, note, fanId, req) => {
    const { keys } = tasteBody(body);
    if (!taste) throw new HttpError(404, "none");
    const mine = tasting.get(fanId) ?? 0;
    if (mine >= TASTE_A_FAN) throw new HttpError(409, "two requests are already running");
    // The day's cap is on the keys sent, whatever comes of the ask: counted before it, so one that fails or is cut off is not free.
    // shortcut: lost on a restart, as /like's `supplied`; move to state.db when a second person is listed.
    const day = Math.floor(now() / DAY); const had = tasted.get(fanId);
    const n = (had?.day === day ? had.n : 0) + keys.length;
    if (n > TASTE_KEYS_A_DAY) throw new HttpError(429, "too many keys today");
    tasted.set(fanId, { day, n }); tasting.set(fanId, mine + 1);
    try {
      const out = await taste.ask(fanId, keys, { deadline: Date.now() + LIKE_MS, closed: () => req.socket.destroyed });
      // No vector for this fan (listed today, or the night has made none yet): the same answer as no file.
      if (!out) throw new HttpError(404, "none");
      note(`asked=${keys.length} scored=${out.scores.length}`);
      return out;
    } finally { const left = tasting.get(fanId) - 1; if (left > 0) tasting.set(fanId, left); else tasting.delete(fanId); }
  } },
  // Spec 036: the track each album of a list starts on, by what the list is about. The fan is the token's (AC-13): the body holds keys, a word,
  // and the seeds or radio that word needs. Its own two in flight and its own day's keys, apart from /taste's (a list asks for both). The log holds counts and the word.
  { method: "POST", path: "/picks", auth: "fan", limit: MAX_LIKE, run: async ({ picks, picked, picking, now }, body, note, fanId, req) => {
    const ask = picksBody(body);
    if (!picks) throw new HttpError(404, "none");
    const mine = picking.get(fanId) ?? 0;
    if (mine >= TASTE_A_FAN) throw new HttpError(409, "two requests are already running");
    const day = Math.floor(now() / DAY); const had = picked.get(fanId);
    const n = (had?.day === day ? had.n : 0) + ask.keys.length;
    if (n > TASTE_KEYS_A_DAY) throw new HttpError(429, "too many keys today");
    picked.set(fanId, { day, n }); picking.set(fanId, mine + 1);
    try {
      const out = await picks.ask(ask, fanId, { deadline: Date.now() + LIKE_MS, closed: () => req.socket.destroyed });
      if (!out) throw new HttpError(404, "none");
      note(`asked=${ask.keys.length} answered=${out.picks.length} by=${ask.by}`);
      return out;
    } finally { const left = picking.get(fanId) - 1; if (left > 0) picking.set(fanId, left); else picking.delete(fanId); }
  } },
  // Spec 031: the fan's cut of the scenes atlas (GET /scenes, unchanged above) plus membership for list filters, search over
  // names and aliases, and a scene's radio list. A POST so every key, word or id travels in the body (AC-11); nothing of an
  // ask is stored, and the log holds counts only (BP-6). The three share one in-flight cap, as /taste's.
  { method: "POST", path: "/scenes/album", auth: "fan", limit: MAX_LIKE, run: async ({ atlas, scenesAsking, dataDir }, body, note, fanId, req) => {
    const { keys } = tasteBody(body);
    if (!atlas) throw new HttpError(404, "none");
    const mine = scenesAsking.get(fanId) ?? 0;
    if (mine >= SCENES_A_FAN) throw new HttpError(409, "two requests are already running");
    scenesAsking.set(fanId, mine + 1);
    try {
      const out = await atlas.membership(keys, fanCutSet(dataDir, fanId), { deadline: Date.now() + LIKE_MS, closed: () => req.socket.destroyed });
      note(`keys=${keys.length} placed=${out.keys.filter((k) => k.status === "placed").length}`);
      return out;
    } finally { const left = scenesAsking.get(fanId) - 1; if (left > 0) scenesAsking.set(fanId, left); else scenesAsking.delete(fanId); }
  } },
  { method: "POST", path: "/scenes/radio", auth: "fan", limit: MAX_LIKE, run: ({ atlas, scenesAsking }, body, note, fanId) => {
    const mine = scenesAsking.get(fanId) ?? 0;
    if (mine >= SCENES_A_FAN) throw new HttpError(409, "two requests are already running");
    scenesAsking.set(fanId, mine + 1);
    try { return sceneRadio(atlas, body, note); } finally { const left = scenesAsking.get(fanId) - 1; if (left > 0) scenesAsking.set(fanId, left); else scenesAsking.delete(fanId); }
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
export function createApp({ archive, state, uploadKey, workerKey = null, crawl = null, ops = null, log = console.log, now = Date.now, dataDir = null, seal = null, take = null, scrub = null, mode = "off", like = dataDir ? new Like(path.join(dataDir, "like", "index.db")) : null, taste = dataDir ? new Taste(path.join(dataDir, "vectors", "vectors.db")) : null, atlas = dataDir ? new Atlas(path.join(dataDir, "scenes2", "atlas.db"), path.join(dataDir, "like", "index.db")) : null, picks = dataDir ? new Picks(path.join(dataDir, "picks", "picks.db"), path.join(dataDir, "like", "index.db")) : null, remote = new Remote({ now, valid: (c) => state.fanOf(c.token) === c.fan }) }) {
  if (typeof uploadKey !== "string" || uploadKey.length < 32) throw new Error("the upload key is missing or shorter than 32 characters");
  // No worker's key, or one that is the operator's own: nothing opens the worker's routes.
  const keys = { upload: uploadKey, worker: typeof workerKey === "string" && workerKey.length >= 32 && workerKey !== uploadKey ? workerKey : null };
  const ctx = { archive, state, crawl, ops, dataDir, seal, take, scrub, mode, like, now, likes: new Minute(), results: new Minute(), opens: new Minute(), asking: new Map(), supplied: new Map(), taste, tasted: new Map(), tasting: new Map(), atlas, scenesAsking: new Map(), picks, picked: new Map(), picking: new Map(), remote, rstates: new Minute(), rpresses: new Minute() };
  const wrong = new Minute(); const writes = new Minute(); const reads = new Minute(); const closed = new Map();
  return async (req, res) => {
    const t0 = Date.now(); const notes = [];
    let pathname = "-"; let status = 500; let out = { error: "server" }; let quiet = false;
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
        if (route.auth === "fan" ? fanId === null : !given || !keys[route.auth] || !same(given, keys[route.auth])) {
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
          // A route with a count of its own (038) is apart from the syncs', and refused as they are, before its body is read.
          const [seen, cap] = route.own ? [ctx[route.own[0]], route.own[1]] : [writes, WRITES_A_MINUTE];
          if (req.method === "POST" && seen.add(fanId, now()) > cap) throw new HttpError(429, "too many writes this minute");
          if (route.metered && reads.add(fanId, now()) > READS_A_MINUTE) throw new HttpError(429, "too many reads this minute");
        }
      }
      const body = route.limit ? await readJson(req, route.limit) : undefined;
      out = await route.run(ctx, body, (n) => notes.push(n), fanId, req);
      status = out instanceof Raw ? out.status : 200;
      quiet = Boolean(route.quiet) && (notes.length === 0 || (status === 200 && notes.every((n) => n.startsWith("fan="))));
    } catch (e) {
      if (e instanceof Refused) { status = e.status; out = { error: e.message }; }
      else if (e?.errcode === SQLITE_FULL) { status = 507; out = { error: "the volume is full" }; }
      else notes.push(`err=${String(e?.code ?? e?.name ?? "unknown").slice(0, 40)}`);
    }
    if (out instanceof Held) {
      res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "X-Accel-Buffering": "no" }); res.flushHeaders();
      res.on("close", () => log([req.method, pathname, 200, `${Date.now() - t0}ms`, ...notes].join(" ")));
      try { out.open(res); } catch { res.destroy(); }      // nothing of one connection may end the process
      return;
    }
    // A body this server did not read to its end (no key, no such route, too large) is not read at all: answer and hang up.
    const hangUp = !req.complete;
    const raw = out instanceof Raw ? out : null;
    // An /ops answer that refuses carries what one that serves does: no framing, nothing from elsewhere.
    res.writeHead(status, { ...(raw ? raw.headers : { "Content-Type": "application/json", ...(pathname === "/ops" || pathname.startsWith("/ops/") ? OPS_HEADERS : {}) }), "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...(hangUp ? { Connection: "close" } : {}) });
    res.end(raw ? raw.body ?? undefined : JSON.stringify(out), () => { if (hangUp) req.destroy(); });
    if (!quiet) log([req.method, pathname, status, `${Date.now() - t0}ms`, ...notes].join(" "));
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const DATA = process.env.DATA_DIR ?? "/data";
  const db = new DatabaseSync(path.join(DATA, "archive.db"));
  // synchronous = full: an acknowledged batch is on disk. The Mac records the acknowledgement and will one day let go of its copy on it.
  db.exec("pragma journal_mode = wal; pragma synchronous = full;");
  const stateDb = new DatabaseSync(path.join(DATA, "state.db"));
  stateDb.exec("pragma journal_mode = wal; pragma synchronous = full;");
  const state = new State(stateDb);
  const archive = new Archive(db);
  // Spec 022 slice A: the archive's copy in the bucket, a chunk a minute at most; without a bucket set there is none.
  const bucket = fromEnv(process.env, process.env.BANDPASS_R2_ARCHIVE ?? "bandpass-archive");
  const seal = bucket ? new Seal({ archive, bucket, dir: path.join(DATA, "seal") }) : null;
  // What is at rest, read again over and over (AC-33): a file a minute while any is unread, then each within thirty days.
  const scrub = seal ? new Scrub({ archive, bucket, db: stateDb, dir: path.join(DATA, "scrub"), sealed: () => seal.state().lastId }) : null;
  if (seal) setInterval(() => { seal.tick(); scrub.tick(); }, 60_000);
  // Spec 022: BANDPASS_JOBS=serve puts the jobs' lists, scenes and index in service; anything else, or no bucket, is off, and
  // nothing is asked or taken. The server builds nothing itself since slice D.
  const work = fromEnv(process.env, process.env.BANDPASS_R2_WORK ?? "bandpass-work");
  const mode = bucket && work && process.env.BANDPASS_JOBS === "serve" ? "serve" : "off";
  const ask = mode !== "off" ? new Ask({ state, archive: bucket, work, dataDir: DATA, mode }) : null;
  const links = new Links(DATA); links.migrate();
  const take = ask ? new Take({ state, work, releases: fromEnv(process.env, process.env.BANDPASS_R2_RELEASES ?? "bandpass-releases"), links, dataDir: DATA, mode }) : null;
  links.start(mode, (kind) => take.order(kind));
  if (ask) setInterval(() => { ask.tick(); take.tick(); }, 60_000);
  // Spec 024: the crawl's queue, the planner and the listed fans' read; null unless switched on at the handover id.
  const crawl = openCrawl({ env: process.env, db, archive, state, dataDir: DATA });
  if (crawl) {
    crawl.start({ plannerFile: fileURLToPath(new URL("./planner-run.mjs", import.meta.url)), plannerMemoryMb: Number(process.env.BANDPASS_PLANNER_MB) || 3_000 });
    console.log(`crawl: on from answer ${archive.ceiling}`);
  }
  // The Like index's weights are read at start and again when a night has put a new file there (looked for every ten minutes).
  const like = new Like(path.join(DATA, "like", "index.db")); like.warm(); setInterval(() => like.warm(), 600_000).unref();
  const remote = new Remote({ valid: (c) => state.fanOf(c.token) === c.fan });
  setInterval(() => { try { remote.tick(); } catch (e) { console.log(`remote tick err=${String(e?.code ?? e?.name).slice(0, 40)}`); } }, 1_000).unref();      // a busy database must not end the server
  const app = createApp({ archive, state, uploadKey: process.env.BANDPASS_UPLOAD_KEY, workerKey: process.env.BANDPASS_WORKER_KEY, crawl, ops: Ops.fromEnv(process.env), dataDir: DATA, seal, take, scrub, mode, like, remote });
  const port = Number(process.env.PORT ?? 8080);
  http.createServer(app).listen(port, "::", () => console.log(`bandpass server on :${port}`));
}
