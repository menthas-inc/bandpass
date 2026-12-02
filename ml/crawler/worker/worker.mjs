// The crawl's worker (spec 024): beside a real Chrome with one page open, it asks a queue for the next job, has the page
// make that one call, strips the answer and hands it in. It decides nothing: no call without a job just handed to it, none
// on its own timer, no retry, and nothing that changes how Chrome describes itself. Which request a job becomes is the host
// adapter's word (src/host/research.ts), given to `serve` by main.mjs; no Bandcamp path lives here (BP-4).
import http from "node:http";
import https from "node:https";

/** The one page the calls are made from, same-origin. */
export const PAGE = "https://bandcamp.com/";
/**
 * How Chrome is started, whole (AC-2): the library's defaults, over a pipe so no debugging port exists on a shared host.
 * Nothing here may hide automation or change a header; worker.test.mjs holds what is passed to exactly this.
 */
export const LAUNCH = Object.freeze({ pipe: true, args: Object.freeze([]) });
export const launch = (puppeteer, profileDir) => puppeteer.launch({ ...LAUNCH, args: [...LAUNCH.args], userDataDir: profileDir });

// A job's lease on the queue is a minute. Opening the page (the first job only) and the call end inside it, together.
const NAV_MS = 20_000;
const GIVE_UP_MS = 30_000;       // the page's own give-up on its fetch
const CALL_MS = 35_000;          // ours on the page, for one that no longer answers at all
const DOWN_MS = 10_000;
const MIN_WAIT_MS = 50;
const MAX_WAIT_MS = 5_000;
const UNREACHABLE_MS = 30 * 60_000;
const MAX_ANSWER = 1024 * 1024;  // of the queue's own answers: a job or a wait
const ASK_MS = 90_000;
const NO_ANSWER = { status: 0, ms: 0, body: "" };
const TEXT_KEEP = 4_000;         // of an answer that is not JSON: what the queue reads to tell a challenge page

/**
 * The queue's client: `(method, path, body?) => { status, body }`. https with the key, or `unix:<path>` for the trial, where
 * the Mac's service is behind a door at the end of a tunnel and takes no key. One fixed origin; node's client follows no redirect.
 */
export function client(queue, key) {
  const unix = queue.startsWith("unix:");
  let to;
  if (unix) to = { socketPath: queue.slice(5) };
  else {
    const u = new URL(queue);
    if (u.protocol !== "https:") throw new Error("the queue is reached over https, or a unix socket");
    if (typeof key !== "string" || key.length < 32) throw new Error("the worker's key is missing or shorter than 32 characters");
    to = { host: u.hostname, port: u.port || 443 };
  }
  return (method, path, body) => new Promise((resolve, reject) => {
    const data = body === undefined ? null : JSON.stringify(body);
    const req = (unix ? http : https).request({ ...to, method, path, timeout: 60_000,
      headers: { ...(key ? { Authorization: `Bearer ${key}` } : {}), ...(data ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(data) } : {}) } }, (res) => {
      const chunks = []; let n = 0;
      res.on("data", (c) => { n += c.length; if (n > MAX_ANSWER) req.destroy(new Error("the queue's answer is too large")); else chunks.push(c); });
      res.on("error", reject);
      res.on("end", () => { let b = null; try { b = JSON.parse(Buffer.concat(chunks).toString("utf8")); } catch { /* not JSON: no body */ } resolve({ status: res.statusCode, body: b }); });
    });
    const deadline = setTimeout(() => req.destroy(new Error("timeout")), ASK_MS);   // `timeout` above is idle time only
    req.on("close", () => clearTimeout(deadline));
    req.on("timeout", () => req.destroy(new Error("timeout"))); req.on("error", reject);
    req.end(data ?? undefined);
  });
}

/** One request made by the page itself. `timedOut` when the page gave it up; status 0 when there was no answer. */
export const pageCall = (page) => (req) => page.evaluate(async (r, giveUpMs) => {
  const t0 = performance.now(); const ms = () => Math.round(performance.now() - t0);
  try {
    const res = await fetch(r.path, { method: r.method, credentials: "same-origin", signal: AbortSignal.timeout(giveUpMs), ...(r.json ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(r.json) } : {}) });
    const body = await res.text();
    return { status: res.status, ms: ms(), body, retryAfter: res.headers.get("retry-after") };
  } catch (e) { return { status: 0, ms: ms(), body: "", timedOut: e?.name === "TimeoutError" }; }
}, req, GIVE_UP_MS);

/**
 * The page, opened when the first job needs it (a worker with nothing to do never visits) and kept: `call(req)` for `serve`.
 * - A load that is refused (a 429, a challenge served as an error) is that job's answer, whole, and no call is made from it.
 * - A load that fails, or lands off the apex, is no answer.
 * - A page that hangs is given up (`timedOut`, never handed in); one that hangs or throws is closed, and the next job opens another.
 * Nothing here tries anything twice: what follows a failure is the queue's next job, at the queue's rate.
 */
export function session(browser, { navMs = NAV_MS, callMs = CALL_MS, now = Date.now } = {}) {
  let page = null;
  const drop = (p) => { if (page === p) page = null; p.close().catch(() => undefined); };
  return async (req) => {
    if (!page) {
      const p = await browser.newPage(); const t0 = now();
      let res; try { res = await p.goto(PAGE, { waitUntil: "domcontentloaded", timeout: navMs }); } catch { drop(p); return { ...NO_ANSWER, ms: now() - t0 }; }
      if (!p.url().startsWith(PAGE)) { drop(p); return { ...NO_ANSWER, ms: now() - t0 }; }
      if (res.status() !== 200) {
        const body = await res.text().catch(() => ""); const retryAfter = res.headers()["retry-after"];
        drop(p);
        return { status: res.status(), ms: now() - t0, body, ...(retryAfter ? { retryAfter } : {}) };
      }
      page = p;
    }
    const p = page;
    if (!p.url().startsWith(PAGE)) { drop(p); return NO_ANSWER; }   // the page went somewhere else: a call from it would not be Bandcamp's
    let timer;
    try {
      const gaveUp = new Promise((r) => { timer = setTimeout(() => r(null), callMs); });
      const raw = await Promise.race([pageCall(p)(req), gaveUp]);
      if (raw === null) { drop(p); return { timedOut: true }; }
      return raw;
    } catch (e) { drop(p); throw e; } finally { clearTimeout(timer); }
  };
}

/**
 * What of an answer leaves. JSON: without what the strip removes (server/guard.mjs), and not at all (null) if the guard
 * still finds a stream address in it, as the upload refuses one. Anything else, a challenge page above all: its first
 * few thousand characters, which is all the queue reads of it, without any address the guard names.
 */
function leaving({ strip, guard }, endpoint, body) {
  let b; try { b = JSON.parse(body); } catch { b = undefined; }
  if (b && typeof b === "object") {
    const out = strip(endpoint, b) ? JSON.stringify(b) : body;
    return guard.test(out) ? null : out;
  }
  return body.slice(0, TEXT_KEEP).replace(new RegExp(`\\S*(?:${guard.source})\\S*`, "g"), "");
}

/**
 * The loop, until `signal` aborts or the queue has been unreachable for thirty minutes (returns "unreachable"; whatever
 * started the worker starts it again). `ask` is the queue's client, `call` the page's (`session`).
 * `ownClock`: the trial's queue (the Mac's service) sends no time with a job; only there may the worker's clock make a cursor.
 */
export async function serve({ ask, call, toRequest, toAnswer, strip, guard, prefix, ownClock = false, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), now = Date.now, signal, log = console.log }) {
  let first = true; let downSince = null;
  while (!signal?.aborted) {
    let next;
    try {
      const r = await ask("GET", `${prefix}/next${first ? "?start=1" : ""}`);
      if (r.status !== 200) throw new Error("the queue did not answer");
      next = r.body; first = false; downSince = null;
    } catch {
      downSince ??= now();
      if (now() - downSince >= UNREACHABLE_MS) return "unreachable";
      await sleep(DOWN_MS); continue;
    }
    const job = next?.job;
    if (!job) { const w = Number.isFinite(next?.waitMs) ? next.waitMs : MAX_WAIT_MS; await sleep(Math.min(Math.max(w, MIN_WAIT_MS), MAX_WAIT_MS)); continue; }
    let answer = NO_ANSWER;
    let req = null;
    const at = Number.isFinite(job.now) ? job.now : ownClock ? now() : null;
    // A job the adapter refuses, or one with no time of its own: no call.
    if (at !== null) try { req = toRequest(job.endpoint, job.params, at); } catch { req = null; }
    if (req) {
      let raw; try { raw = await call(req); } catch { raw = null; }
      if (raw?.timedOut) continue;   // given up: its lease ends and the queue asks again
      if (raw) {
        const a = toAnswer(raw); const body = leaving({ strip, guard }, job.endpoint, a.body);
        if (body === null) { log(`a stream address was left in a ${job.endpoint} answer: not handed in`); continue; }
        answer = { ...a, body };
      }
    }
    // Once. An answer that cannot be handed in is dropped: the lease ends and the job is asked for again.
    try { await ask("POST", `${prefix}/result`, { id: job.id, ...(job.lease ? { lease: job.lease } : {}), ...answer }); } catch { /* dropped */ }
  }
}
