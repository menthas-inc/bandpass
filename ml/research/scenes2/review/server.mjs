// The scenes round's review page, served from this Mac (task 6; PLAN.md "The review page"; QUEUE S1: local now, /ops
// later). A set is a JSON file I write into the sets folder; the person answers with the keyboard; every answer is one
// line appended to <set>.answers.jsonl beside it, as given, so a page closed halfway keeps what was said. Nothing
// leaves this machine but the page's own embeds of Bandcamp's player and art.
//
//   node ml/research/scenes2/review/server.mjs [sets folder]     then open http://127.0.0.1:8787/review/
//
// Port 8787 is the one the development build's manifest already names (the old local crawl page's): not both at once.
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const NAME = /^[a-z0-9-]{1,80}$/;
const TARGET = /^(node|item):[a-z]?\d{1,12}(:[at]\d{1,12})?$/;
const short = (s) => typeof s === "string" && s.length >= 1 && s.length <= 200;

function readSet(dir, name) {
  if (!NAME.test(name)) return null;
  try { return JSON.parse(fs.readFileSync(path.join(dir, `${name}.json`), "utf8")); } catch { return null; }
}

function answers(dir, name) {
  const last = {};
  let text = "";
  try { text = fs.readFileSync(path.join(dir, `${name}.answers.jsonl`), "utf8"); } catch { return last; }
  for (const line of text.split("\n")) {
    if (!line) continue;
    try { const a = JSON.parse(line); last[a.target] = a; } catch { /* a torn last line is skipped, not fatal */ }
  }
  return last;
}

const nextOf = (set, a) => { const i = set.nodes.findIndex((n) => !a[`node:${n.id}`]); return i < 0 ? set.nodes.length : i; };

function send(res, status, body, type = "application/json") {
  res.writeHead(status, { "content-type": `${type}; charset=utf-8`, "cache-control": "no-store" });
  res.end(type === "application/json" ? JSON.stringify(body) : body);
}

// A page on another site may post to this machine; only this page (or no page at all, a script of mine) may answer.
function fromHere(req) {
  const o = req.headers.origin;
  return !o || o === `http://${req.headers.host}`;
}

export function createReview(dir) {
  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, "http://x");
      if (req.method === "GET" && (url.pathname === "/review/" || url.pathname === "/review"))
        return send(res, 200, fs.readFileSync(path.join(HERE, "page.html"), "utf8"), "text/html");
      if (req.method === "GET" && url.pathname === "/review/api/sets") {
        const names = fs.readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5)).filter((n) => NAME.test(n)).sort();
        return send(res, 200, names.map((name) => [name, readSet(dir, name)]).filter(([, s]) => s?.nodes).map(([name, s]) => {
          const a = answers(dir, name);
          return { name, title: s.title, minutes: s.minutes, nodes: s.nodes.length, done: s.nodes.filter((n) => a[`node:${n.id}`]).length };
        }));
      }
      const m = /^\/review\/api\/sets\/([^/]+)(\/answers)?$/.exec(url.pathname);
      const set = m ? readSet(dir, decodeURIComponent(m[1])) : null;
      if (!m || !set) return send(res, 404, { error: "no such set" });
      const name = decodeURIComponent(m[1]);
      if (req.method === "GET" && !m[2]) { const a = answers(dir, name); return send(res, 200, { set, answers: a, next: nextOf(set, a) }); }
      if (req.method === "POST" && m[2]) {
        if (!fromHere(req)) return send(res, 403, { error: "another site" });
        let raw = "";
        for await (const c of req) { raw += c; if (raw.length > 4096) return send(res, 400, { error: "too long" }); }
        let b; try { b = JSON.parse(raw); } catch { return send(res, 400, { error: "not json" }); }
        if (!TARGET.test(b?.target ?? "") || !short(b.answer) || (b.name !== undefined && !short(b.name))) return send(res, 400, { error: "shape" });
        const line = { at: Date.now(), set: name, target: b.target, answer: b.answer, ...(b.name !== undefined ? { name: b.name } : {}) };
        fs.appendFileSync(path.join(dir, `${name}.answers.jsonl`), JSON.stringify(line) + "\n");
        return send(res, 200, { ok: true });
      }
      return send(res, 405, { error: "method" });
    } catch (e) {
      return send(res, 500, { error: String(e?.message ?? e).slice(0, 200) });
    }
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const dir = path.resolve(process.argv[2] ?? path.join(HERE, "sets"));
  fs.mkdirSync(dir, { recursive: true });
  createReview(dir).listen(8787, "127.0.0.1", () => console.log(`review: http://127.0.0.1:8787/review/  (sets in ${dir})`));
}
