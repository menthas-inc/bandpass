// The Bandpass server (spec 006). Slice A: the crawl's archive behind the upload key. Slice B: a fan's token and their heard record. `node:http` and `node:sqlite`,
// as ml/crawler/server.mjs; no framework. The server never calls Bandcamp (AC-1) and sends no CORS header: the
// extension's worker needs none with a host permission, and no web page can then read an answer.
// Run: BANDPASS_UPLOAD_KEY=... DATA_DIR=/data node server/main.mjs   (PORT=8080)
import http from "node:http";
import path from "node:path";
import { createHash, timingSafeEqual } from "node:crypto";
import { pathToFileURL } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { Archive } from "./archive.mjs";
import { State } from "./state.mjs";
import { Refused } from "./wire.mjs";

const MAX_UPLOAD = 8 * 1024 * 1024;
const MAX_SYNC = 1024 * 1024;
const SQLITE_FULL = 13;
const MINUTE = 60_000;
const WRONG_TOKENS = 10;          // in a minute, from one address
const CLOSED_MS = 10 * MINUTE;
const WRITES_A_MINUTE = 60;       // per fan

const HttpError = Refused;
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
  { method: "GET", path: "/crawl/status", auth: "upload", run: ({ archive }) => archive.status() },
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
export function createApp({ archive, state, uploadKey, log = console.log, now = Date.now }) {
  if (typeof uploadKey !== "string" || uploadKey.length < 32) throw new Error("the upload key is missing or shorter than 32 characters");
  const ctx = { archive, state };
  const wrong = new Minute(); const writes = new Minute(); const closed = new Map();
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
        }
      }
      const body = route.limit ? await readJson(req, route.limit) : undefined;
      out = await route.run(ctx, body, (n) => notes.push(n), fanId);
      status = 200;
    } catch (e) {
      if (e instanceof Refused) { status = e.status; out = { error: e.message }; }
      else if (e?.errcode === SQLITE_FULL) { status = 507; out = { error: "the volume is full" }; }
      else notes.push(`err=${String(e?.code ?? e?.name ?? "unknown").slice(0, 40)}`);
    }
    // A body this server did not read to its end (no key, no such route, too large) is not read at all: answer and hang up.
    const hangUp = !req.complete;
    res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store", ...(hangUp ? { Connection: "close" } : {}) });
    res.end(JSON.stringify(out), () => { if (hangUp) req.destroy(); });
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
  const app = createApp({ archive: new Archive(db), state: new State(stateDb), uploadKey: process.env.BANDPASS_UPLOAD_KEY });
  const port = Number(process.env.PORT ?? 8080);
  http.createServer(app).listen(port, "::", () => console.log(`bandpass server on :${port}`));
}
