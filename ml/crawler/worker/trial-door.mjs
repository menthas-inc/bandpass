// The trial's door (spec 024 slice 0), run on the Mac: the tunnel from Whatbox ends here, not at the crawl service itself.
// The service (ml/crawler/server.mjs) trusts whoever can reach it, and behind it are the whole archive's answers, the rate
// and the job list; a worker needs two of its routes. Gone with the trial: the server's own routes take a key.
// Run: node ml/crawler/worker/trial-door.mjs   (listens on 127.0.0.1:8788, passes to 127.0.0.1:8787)
import http from "node:http";
import { pathToFileURL } from "node:url";

const MAX_BODY = 8 * 1024 * 1024;   // one raw answer
const ROUTES = { "/api/next": "GET", "/api/result": "POST" };

/** A handler that passes `GET /api/next` and `POST /api/result` to the service and answers 404 to anything else. */
export function door(service) {
  return async (req, res) => {
    const end = (status, body = "{}") => { res.writeHead(status, { "Content-Type": "application/json" }); res.end(body); };
    try {
      const u = new URL(req.url, "http://door");
      if (ROUTES[u.pathname] !== req.method) return end(404);
      let body;
      if (req.method === "POST") {
        const chunks = []; let n = 0;
        for await (const c of req) { n += c.length; if (n > MAX_BODY) return end(413); chunks.push(c); }
        body = Buffer.concat(chunks);
      }
      const r = await fetch(service + u.pathname + u.search, { method: req.method, redirect: "error", signal: AbortSignal.timeout(60_000), ...(body ? { headers: { "Content-Type": "application/json" }, body } : {}) });
      end(r.status, await r.text());
    } catch { end(502); }
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  // SERVICE and DOOR_PORT are for trial.sh's smoke check, which points the door at a stand-in.
  const port = Number(process.env.DOOR_PORT ?? 8788);
  http.createServer(door(process.env.SERVICE ?? "http://127.0.0.1:8787")).listen(port, "127.0.0.1", () => console.log(`the trial's door on http://127.0.0.1:${port}`));
}
