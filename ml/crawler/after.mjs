// The Mac's crawl service after the handover (spec 024 AC-20, AC-27): the queue is on the Bandpass server, and this service
// is the operator's page. The marker is a file beside the data, `HANDED_OVER`, holding the last answer id the Mac stored;
// with it present the service opens crawl.db read-only and starts no queue (server.mjs), and the routes below answer here.
import fs from "node:fs";
import path from "node:path";

/** The handover's last id, or null when there was none. A marker that cannot be read throws: the service must not start a queue on a guess. */
export function readMarker(dataDir) {
  const file = path.join(dataDir, "HANDED_OVER");
  if (!fs.existsSync(file)) return null;
  const text = fs.readFileSync(file, "utf8").trim();
  if (!/^\d+$/.test(text)) throw new Error(`${file} does not hold an answer id`);
  return Number(text);
}

// The worker's routes, and the ones that read or copied the Mac's own answers: gone with the queue.
const GONE = new Set(["GET /api/next", "POST /api/result", "GET /api/answers", "POST /api/snapshot", "POST /api/policy/status", "POST /api/agents", "POST /api/run"]);
// The page's routes, and the server's they pass through to.
const THROUGH = { "GET /api/state": "/crawl/state", "POST /api/rate": "/crawl/rate", "GET /api/policy": "/crawl/policy", "POST /api/policy": "/crawl/policy", "GET /api/jobs": "/crawl/jobs", "POST /api/jobs": "/crawl/jobs" };

/**
 * `(method, pathname, search, body) => { status, body }`, or null for a route that is still the service's own (the pages,
 * the nights, the graph, the fonts, the development log). `call` is upload.mjs's: https, the operator's key in a header,
 * so the key never reaches a page.
 */
export function after({ cfg, call, from }) {
  return async (method, pathname, search, body) => {
    const route = `${method} ${pathname}`;
    if (GONE.has(route)) return { status: 410, body: { error: `the queue is on the Bandpass server${from === null ? "" : ` since the handover (answer ${from})`}` } };
    const one = method === "GET" ? /^\/api\/jobs\/(\d+)$/.exec(pathname) : null;
    const to = one ? `/crawl/job?id=${one[1]}` : THROUGH[route] ? THROUGH[route] + (method === "GET" ? search : "") : null;
    if (!to) return null;
    if (!cfg) return { status: 404, body: { error: "no server is set" } };
    let r; try { r = await call(cfg, method, to, method === "POST" ? body : undefined); } catch { return { status: 502, body: { error: "the server did not answer" } }; }
    return { status: r.status, body: route === "GET /api/state" && r.status === 200 && r.body ? { ...r.body, handedOver: from } : r.body };
  };
}
