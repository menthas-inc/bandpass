// The research crawl service: the queue and its adaptive rate on SQLite (ml/data/crawl.db), an API for the
// agents and for the extension's research fetcher, and the dashboard. Listens on 127.0.0.1 only; makes no
// Bandcamp call itself (Bandcamp challenges anything that is not a browser; the dev extension fetches).
// Run: node ml/crawler/server.mjs   (PORT=8787)
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import { DatabaseSync } from "node:sqlite";
import { Queue } from "../../server/queue.mjs";
import { RateController } from "../../server/rate.mjs";
import { snapshot } from "./snapshot.mjs";
import { Agreement, call, openReadOnly, readConfig, startUploader } from "./upload.mjs";
import { startListed } from "../../server/listed.mjs";
import { after, readMarker } from "./after.mjs";

const ML = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
// BANDPASS_CRAWL_DATA: another data folder, for the tests that start this service on a scratch one.
const DATA = process.env.BANDPASS_CRAWL_DATA ?? path.join(ML, "data");
const PORT = Number(process.env.PORT ?? 8787);
// Spec 024: after the handover the queue is on the Bandpass server. This service then writes nothing to crawl.db, starts no
// queue, no uploader and no listed fans' read, and is the operator's page (after.mjs).
const handedOver = readMarker(DATA);
if (handedOver === null) fs.mkdirSync(path.join(DATA, "snapshots"), { recursive: true });

// After the handover nothing here reads the crawl's database (every route that did is answered by after.mjs), so it is not
// opened at all: the Mac's copy may be gone (the person deleted it on 2026-12-02, once the server and the bucket held it).
const db = handedOver === null ? new DatabaseSync(path.join(DATA, "crawl.db")) : null;
if (handedOver === null) db.exec("pragma journal_mode = wal; pragma synchronous = normal;");
const saved = handedOver !== null ? null : (() => { try { db.exec("create table if not exists kv(k text primary key, v text not null)"); const r = db.prepare("select v from kv where k = 'rate'").get(); return r ? JSON.parse(r.v) : null; } catch { return null; } })();
const rate = saved ? RateController.from(saved) : new RateController();
// A state saved before the floor moved keeps its old floor: adopt the current default either way.
rate.floorMs = new RateController().floorMs;
const queue = handedOver === null ? new Queue(db, rate) : null;
// 006 slice A: every answer also goes to the Bandpass server, from a read-only handle of its own. Null until a server is set
// (~/.config/bandpass/upload.env), and then the crawl runs exactly as before.
const serverCfg = readConfig();
const uploader = handedOver === null ? startUploader(DATA, serverCfg) : null;
const afterHandover = handedOver === null ? null : after({ cfg: serverCfg, call, from: handedOver });
// 022 AC-33: once a day, the ledger beside what the server has read of its own answers.
const agreement = serverCfg && handedOver === null ? new Agreement({ ledger: openReadOnly(path.join(DATA, "upload.db")), status: async () => { const r = await call(serverCfg, "GET", "/crawl/status"); if (r.status !== 200) throw new Error("no status"); return r.body; } }) : null;
if (agreement) setInterval(() => agreement.tick(), 60_000);
// 006 slice C: the listed fans' public pages, asked of this queue once a day (ml/crawler/listed.mjs).
if (serverCfg && handedOver === null) startListed({ queue, db, fetchFans: async () => { const r = await call(serverCfg, "GET", "/crawl/fans"); if (r.status !== 200) throw new Error("no list"); return r.body; } });
let lastPollAt = 0;

const kvGet = (k) => { const r = db.prepare("select v from kv where k = ?").get(k); return r ? JSON.parse(r.v) : null; };
const kvSet = (k, v) => db.prepare("insert into kv(k, v) values (?, ?) on conflict(k) do update set v = excluded.v").run(k, JSON.stringify(v));
const saveRate = () => kvSet("rate", rate.toJSON());
// The background policy's levers (ml/policies/ring1/run.py LEVERS), set from the dashboard, read by the policy each cycle.
const LEVER_RANGE = { depth_share: [0, 1], depth_max: [1, 10_000], frontier_min: [0, 1_000_000], refresh_days: [0, 3_650], queue: [60, 20_000], sample_day: [0, 100_000] };
const ARM_NAMES = ["R1U", "R1O", "R2", "D"];
const num = (v, [lo, hi]) => { const x = Number(v); if (!Number.isFinite(x) || x < lo || x > hi) throw new Error(`lever out of range: ${v}`); return x; };
function setLevers(b) {
  const out = {};
  for (const [k, r] of Object.entries(LEVER_RANGE)) if (b?.[k] !== undefined) out[k] = num(b[k], r);
  if (b?.arms !== undefined) out.arms = Object.fromEntries(ARM_NAMES.map((a) => [a, num(b.arms?.[a] ?? 0, [0, 10])]));
  const lv = { ...(kvGet("policy") ?? {}), ...out }; kvSet("policy", lv); return lv;
}
// What a job is, for the mix: a buyer list, a fan's first page, or a deeper page of a fan already read.
const KIND = "case when endpoint = 'collectors' then 'buyer list' when params like '%older_than_token%' then 'deeper page' when endpoint = 'collection_items' then 'first page' when endpoint = 'tralbum_details' then 'details' else endpoint end";

function state() {
  const now = Date.now(); const q = (sql, ...a) => db.prepare(sql).all(...a);
  const since = now - 15 * 60_000;
  const recent = q("select outcome, count(*) n, avg(ms) ms from calls where at > ? group by outcome", since);
  const total = recent.reduce((t, r) => t + r.n, 0);
  const trouble = recent.filter((r) => !["ok", "client"].includes(r.outcome)).reduce((t, r) => t + r.n, 0);
  const p50 = db.prepare("select ms from calls where at > ? and outcome = 'ok' order by ms limit 1 offset (select count(*) / 2 from calls where at > ? and outcome = 'ok')").get(since, since)?.ms ?? null;
  const perMinute = q("select (at / 60000) m, sum(outcome in ('ok','client')) ok, sum(outcome not in ('ok','client')) bad from calls where at > ? group by m order by m", now - 60 * 60_000);
  const count = (sql, ...a) => db.prepare(sql).get(...a).n;
  return {
    now,
    fetcher: { connected: now - lastPollAt < 15_000, lastPollAt, fetchers: [] },   // one call in flight since spec 024: no turns to show
    rate: { intervalMs: rate.intervalMs, floorMs: rate.floorMs, ceilingMs: rate.ceilingMs, pausedUntil: rate.pausedUntil > now ? rate.pausedUntil : null, nextRampAt: rate.lastStepAt === null ? null : rate.lastStepAt + rate.stepMs, callsLastMinute: count("select count(*) n from calls where at > ?", now - 60_000) },
    health: { calls15m: total, troubleRate: total ? trouble / total : 0, p50ms: p50, byOutcome: Object.fromEntries(recent.map((r) => [r.outcome, r.n])) },
    queue: {
      queued: count("select count(*) n from jobs where state = 'queued'"), running: count("select count(*) n from jobs where state = 'running'"),
      doneHour: count("select count(*) n from jobs where state = 'done' and done_at > ?", now - 3_600_000), failedHour: count("select count(*) n from jobs where state = 'failed' and done_at > ?", now - 3_600_000),
      byRequester: q("select coalesce(requester, '(none)') requester, count(*) n from jobs where state = 'queued' group by requester order by n desc limit 12"),
      byKind: q(`select ${KIND} kind, count(*) n from jobs where state = 'queued' group by kind order by n desc`),
      doneHourByKind: q(`select ${KIND} kind, count(*) n from jobs where state = 'done' and done_at > ? group by kind order by n desc`, now - 3_600_000),
    },
    dataset: { responses: count("select count(*) n from responses"), byEndpoint: q("select endpoint, count(*) n from responses group by endpoint order by n desc"), bytes: fs.statSync(path.join(DATA, "crawl.db")).size },
    perMinute, events: rate.events.slice(-15).reverse(),
    policy: { levers: kvGet("policy"), status: kvGet("policy_status") },
    upload: uploader ? { ...uploader.state(), agrees: agreement?.state() ?? null } : null,
  };
}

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
    const url = new URL(req.url, `http://127.0.0.1:${PORT}`); const p = url.pathname; const now = Date.now();
    if (afterHandover) {
      const gone = await afterHandover(req.method, p, url.search, req.method === "POST" && (p.startsWith("/api/rate") || p.startsWith("/api/policy") || p.startsWith("/api/jobs")) ? await readJson(req) : undefined);
      if (gone) return send(res, gone.status, gone.body);
    }
    if (req.method === "GET" && (p === "/" || p === "/index.html")) return send(res, 200, fs.readFileSync(path.join(ML, "dashboard", "index.html")), "text/html; charset=utf-8");
    if (req.method === "GET" && p === "/graph") return send(res, 200, fs.readFileSync(path.join(ML, "dashboard", "graph.html")), "text/html; charset=utf-8");
    // The server's nights, as the server reports them (GET /night, GET /crawl/status): asked here with the upload key, so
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
    if (req.method === "GET" && p === "/api/state") return send(res, 200, state());
    if (req.method === "GET" && p === "/api/policy") return send(res, 200, kvGet("policy") ?? {});
    if (req.method === "POST" && p === "/api/policy") return send(res, 200, setLevers(await readJson(req)));
    if (req.method === "POST" && p === "/api/policy/status") { kvSet("policy_status", await readJson(req, 64 * 1024)); return send(res, 200, { ok: true }); }
    if (req.method === "GET" && p === "/api/next") { lastPollAt = now; const n = queue.next(); saveRate(); return send(res, 200, n); }
    if (req.method === "POST" && p === "/api/result") { queue.result(await readJson(req)); return send(res, 200, { ok: true }); }
    if (req.method === "POST" && p === "/api/jobs") { const body = await readJson(req); return send(res, 200, { ids: queue.enqueue(Array.isArray(body) ? body : [body]) }); }
    if (req.method === "GET" && p === "/api/jobs") {
      const where = []; const args = [];
      for (const k of ["requester", "state", "endpoint"]) if (url.searchParams.get(k)) { where.push(`${k} = ?`); args.push(url.searchParams.get(k)); }
      const rows = db.prepare(`select id, endpoint, params, state, priority, requester, attempts, created_at, done_at, response_id, parent from jobs ${where.length ? `where ${where.join(" and ")}` : ""} order by id desc limit ?`).all(...args, Math.min(Number(url.searchParams.get("limit") ?? 100), 5_000));
      return send(res, 200, rows);
    }
    const m = p.match(/^\/api\/jobs\/(\d+)$/);
    if (req.method === "GET" && m) {
      const d = queue.detail(Number(m[1]));
      return d ? send(res, 200, d) : send(res, 404, { error: "no such job" });
    }
    // Every stored answer after an id, whoever asked: the planner keeps its own state from these and reads no snapshot (006 slice E).
    if (req.method === "GET" && p === "/api/answers") return send(res, 200, queue.answers(Number(url.searchParams.get("after")) || 0, Math.max(1, Math.min(Number(url.searchParams.get("limit")) || 200, 500))));
    if (req.method === "POST" && p === "/api/rate") {
      const { action, ms } = await readJson(req);
      if (action === "reset") rate.set(1_000, now); else if (action === "faster") rate.faster(now); else if (action === "slower") rate.slower(now); else if (action === "set") rate.set(Number(ms), now);
      else if (action === "pause") rate.pause(now, Number(ms) || 60 * 60_000); else if (action === "resume") rate.resume(now); else if (action === "reset_ceiling") rate.resetCeiling(now);
      else return send(res, 400, { error: "action" });
      saveRate(); return send(res, 200, { intervalMs: rate.intervalMs });
    }
    if (req.method === "POST" && p === "/api/snapshot") {
      // A copy the agents analyse (in Docker or not) while the crawl keeps writing the live file.
      const file = path.join(DATA, "snapshots", `crawl-${new Date(now).toISOString().replace(/[-:]/g, "").slice(0, 15)}.db`);
      snapshot(db, path.join(DATA, "crawl.db"), file);
      return send(res, 200, { path: path.relative(ML, file) });
    }
    if (req.method === "POST" && p === "/api/agents") {
      const a = await readJson(req); if (!a?.id) return send(res, 400, { error: "id" });
      db.prepare(`insert into agents(id, name, round, direction, state, message, started_at, updated_at) values (?,?,?,?,?,?,?,?)
        on conflict(id) do update set name = coalesce(excluded.name, name), round = coalesce(excluded.round, round), direction = coalesce(excluded.direction, direction),
        state = coalesce(excluded.state, state), message = coalesce(excluded.message, message), updated_at = excluded.updated_at`)
        .run(String(a.id).slice(0, 80), a.name ?? null, a.round ?? null, a.direction ?? null, a.state ?? null, a.message ? String(a.message).slice(0, 2_000) : null, now, now);
      return send(res, 200, { ok: true });
    }
    if (req.method === "POST" && p === "/api/run") { const r = await readJson(req); kvSet("run", { ...(kvGet("run") ?? {}), ...r, updatedAt: now }); return send(res, 200, { ok: true }); }
    return send(res, 404, { error: "not found" });
  } catch (e) { return send(res, 400, { error: String(e.message ?? e) }); }
});
server.listen(PORT, "127.0.0.1", () => console.log(`research crawl service on http://127.0.0.1:${PORT}`));
