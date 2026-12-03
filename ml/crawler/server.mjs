// The Mac's local service: the operator's own page for the crawl, and a few files the development extension and the
// graph page read from this machine. It holds no queue, no rate and no database, on any machine: since spec 024 the crawl's
// queue is on the Bandpass server and its worker on the Whatbox slot. The page's asks (state, pause, speed, levers, jobs) pass
// through to the server with the operator's key (after.mjs), which never reaches a page. Listens on 127.0.0.1 only.
// Not kept running since 2026-12-03 (the hosted page is /ops on the server). By hand: node ml/crawler/server.mjs   (PORT=8787)
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import { call, readConfig } from "./upload.mjs";
import { after, readMarker } from "./after.mjs";

const ML = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
// BANDPASS_CRAWL_DATA: another data folder, for the tests that start this service on a scratch one.
const DATA = process.env.BANDPASS_CRAWL_DATA ?? path.join(ML, "data");
const PORT = Number(process.env.PORT ?? 8787);
const serverCfg = readConfig();
// Every route that once read or drove the Mac's own queue: gone, or passed through to the server. `from` is the answer the
// Mac handed over at (ml/data/HANDED_OVER), where this machine is the one that did.
const passThrough = after({ cfg: serverCfg, call, from: readMarker(DATA) });

const send = (res, code, body, type = "application/json") => { res.writeHead(code, { "Content-Type": type, "Cache-Control": "no-store" }); res.end(type === "application/json" ? JSON.stringify(body) : body); };
const readJson = (req, limit = 25 * 1024 * 1024) => new Promise((resolve, reject) => {
  // A web page cannot send application/json here without a preflight this server never answers.
  if (!/^application\/json/.test(req.headers["content-type"] ?? "")) return reject(new Error("content-type must be application/json"));
  let n = 0; const chunks = [];
  req.on("data", (c) => { n += c.length; if (n > limit) { reject(new Error("too large")); req.destroy(); } else chunks.push(c); });
  req.on("end", () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString("utf8") || "null")); } catch (e) { reject(e); } });
});
// The graph view's build (ml/graph/build.py in the research image), one at a time; its log's tail for the page.
const graphBuild = { running: false, startedAt: null, finishedAt: null, exit: null, tail: [] };
function buildGraph() {
  if (graphBuild.running) return;
  Object.assign(graphBuild, { running: true, startedAt: Date.now(), finishedAt: null, exit: null, tail: [] });
  // The extract reads the newest dataset release, not this service's file (006 slice E; graph/extract.py).
  const child = spawn("sh", ["-c", "bin/py graph/extract.py && bin/py --heavy graph/build.py && node graph/layout.mjs && bin/py graph/scenes_layer.py"], { cwd: ML });
  const keep = (d) => { graphBuild.tail.push(...String(d).split("\n").filter(Boolean)); graphBuild.tail = graphBuild.tail.slice(-12); };
  child.stdout.on("data", keep); child.stderr.on("data", keep);
  child.on("close", (code) => Object.assign(graphBuild, { running: false, finishedAt: Date.now(), exit: code }));
}
const ALLOWED_ORIGIN = (o) => !o || o === `http://127.0.0.1:${PORT}` || o === `http://localhost:${PORT}` || o.startsWith("chrome-extension://");

const server = http.createServer(async (req, res) => {
  try {
    if (!ALLOWED_ORIGIN(req.headers.origin)) return send(res, 403, { error: "origin" });
    const url = new URL(req.url, `http://127.0.0.1:${PORT}`); const p = url.pathname;
    const through = await passThrough(req.method, p, url.search, req.method === "POST" && /^\/api\/(rate|policy|jobs)$/.test(p) ? await readJson(req) : undefined);
    if (through) return send(res, through.status, through.body);
    if (req.method === "GET" && (p === "/" || p === "/index.html")) return send(res, 200, fs.readFileSync(path.join(ML, "dashboard", "index.html")), "text/html; charset=utf-8");
    if (req.method === "GET" && p === "/graph") return send(res, 200, fs.readFileSync(path.join(ML, "dashboard", "graph.html")), "text/html; charset=utf-8");
    // The server's nights, as the server reports them (GET /night, GET /crawl/status): asked here with the operator's key, so
    // the key never reaches the page.
    if (req.method === "GET" && p === "/nights") return send(res, 200, fs.readFileSync(path.join(ML, "dashboard", "nights.html")), "text/html; charset=utf-8");
    if (req.method === "GET" && p === "/api/nights") {
      if (!serverCfg) return send(res, 404, { error: "no server is set" });
      try {
        const [night, status] = await Promise.all([call(serverCfg, "GET", "/night"), call(serverCfg, "GET", "/crawl/status")]);
        return night.status === 200 ? send(res, 200, { ...night.body, jobs: status.body?.jobs ?? [] }) : send(res, 502, { error: "the server did not answer" });
      } catch { return send(res, 502, { error: "the server did not answer" }); }
    }
    if (req.method === "GET" && p === "/api/graph") { const f = path.join(DATA, "graph", "graph.json"); return fs.existsSync(f) ? send(res, 200, fs.readFileSync(f), "application/json; charset=utf-8") : send(res, 404, { error: "no graph yet" }); }
    // The local recommendations (ml/local/recs.py predict, nightly): the person's list, for the dev extension's Local source.
    if (req.method === "GET" && p === "/api/recs") { const f = path.join(DATA, "recs", "latest.json"); return fs.existsSync(f) ? send(res, 200, fs.readFileSync(f), "application/json; charset=utf-8") : send(res, 404, { error: "no recommendations yet" }); }
    // The person's scene scores (ml/research/lead/scenes): each album's percentile, for the dev extension's "Your scenes" sort (spec 016).
    if (req.method === "GET" && p === "/api/scenes") { const f = path.join(DATA, "scenes", "scores.json"); return fs.existsSync(f) ? send(res, 200, fs.readFileSync(f), "application/json; charset=utf-8") : send(res, 404, { error: "no scenes yet" }); }
    if (req.method === "GET" && p === "/api/graph/status") return send(res, 200, graphBuild);
    // The development extension's worker and offscreen lines (src/dev/remoteLog.ts), appended for reading after a stall.
    if (req.method === "POST" && p === "/api/devlog") {
      const rows = await readJson(req, 1024 * 1024);
      const lines = (Array.isArray(rows) ? rows : []).map((r) => `${new Date(Number(r?.t) || 0).toISOString()} ${String(r?.src).slice(0, 20)} ${String(r?.level).slice(0, 8)} ${String(r?.msg).slice(0, 2000).replace(/\n/g, " ")}`);
      if (lines.length) fs.appendFileSync(path.join(DATA, "logs", "ext.log"), lines.join("\n") + "\n");
      return send(res, 200, { ok: true });
    }
    if (req.method === "POST" && p === "/api/graph/build") { await readJson(req); buildGraph(); return send(res, 200, graphBuild); }
    // Bandpass's own fonts, from the extension's bundle.
    const font = p.match(/^\/fonts\/([A-Za-z0-9-]+\.woff2)$/);
    if (req.method === "GET" && font) { res.writeHead(200, { "Content-Type": "font/woff2", "Cache-Control": "max-age=86400" }); return res.end(fs.readFileSync(path.join(ML, "..", "public", "fonts", font[1]))); }
    return send(res, 404, { error: "not found" });
  } catch (e) { return send(res, 400, { error: String(e.message ?? e) }); }
});
server.listen(PORT, "127.0.0.1", () => console.log(`the crawl's local page on http://127.0.0.1:${PORT}`));
