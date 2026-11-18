// The Bandpass server (spec 006). Slice A: the crawl's archive behind the upload key. `node:http` and `node:sqlite`,
// as ml/crawler/server.mjs; no framework. The server never calls Bandcamp (AC-1) and sends no CORS header: the
// extension's worker needs none with a host permission, and no web page can then read an answer.
// Run: BANDPASS_UPLOAD_KEY=... DATA_DIR=/data node server/main.mjs   (PORT=8080)
import http from "node:http";
import path from "node:path";
import { createHash, timingSafeEqual } from "node:crypto";
import { pathToFileURL } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { Archive, ArchiveError } from "./archive.mjs";

const MAX_UPLOAD = 8 * 1024 * 1024;
const SQLITE_FULL = 13;

class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }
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

/** Every route there is. GET and POST only: nothing here updates or removes a stored answer (AC-5), and a test walks this list. */
export const ROUTES = [
  { method: "GET", path: "/health", open: true, run: () => ({ ok: true }) },
  { method: "GET", path: "/crawl/status", run: ({ archive }) => archive.status() },
  { method: "POST", path: "/crawl/responses", limit: MAX_UPLOAD, run: ({ archive }, body, note) => {
    if (!body || !Array.isArray(body.rows)) throw new HttpError(400, "rows");
    note(`rows=${body.rows.length}`);
    return archive.store(body.rows);
  } },
];

/** The request handler. Its log lines hold the route, the status, the time and counts: never a body, a key or a name (BP-6). */
export function createApp({ archive, uploadKey, log = console.log }) {
  if (typeof uploadKey !== "string" || uploadKey.length < 32) throw new Error("the upload key is missing or shorter than 32 characters");
  const ctx = { archive };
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
      if (!route.open) {
        const given = /^Bearer (.+)$/.exec(req.headers.authorization ?? "")?.[1];
        if (!given || !same(given, uploadKey)) throw new HttpError(401, "key");
      }
      const body = route.limit ? await readJson(req, route.limit) : undefined;
      out = await route.run(ctx, body, (n) => notes.push(n));
      status = 200;
    } catch (e) {
      if (e instanceof HttpError || e instanceof ArchiveError) { status = e.status; out = { error: e.message }; }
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
  const app = createApp({ archive: new Archive(db), uploadKey: process.env.BANDPASS_UPLOAD_KEY });
  const port = Number(process.env.PORT ?? 8080);
  http.createServer(app).listen(port, "::", () => console.log(`bandpass server on :${port}`));
}
