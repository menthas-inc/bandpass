// The crawl's worker (spec 024 slice 0): one call a job and only for a job, the answer stripped and handed in once,
// nothing done on its own clock or its own initiative. Chrome and the queue are faked; the bundle is built for real.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import { pathToFileURL } from "node:url";
import { execFileSync } from "node:child_process";
import { GUARD, strip } from "../../../server/guard.mjs";
import { trim } from "../../../server/queue.mjs";
import { CHROME_PORT, LAUNCH, PAGE, browserFor, client, host, launch, pageCall, serve, session } from "./worker.mjs";
import { door } from "./trial-door.mjs";

const HERE = path.dirname(new URL(import.meta.url).pathname);
const fixture = JSON.parse(fs.readFileSync(path.join(HERE, "../../../src/host/__fixtures__/research-requests.json"), "utf8"));

/** A queue that answers from a script, then stops the loop; a page that answers what it is told. Everything asked is kept. */
function rig(script, { answer = { status: 200, ms: 7, body: "{}" }, toRequest = (endpoint, params, now) => ({ endpoint, params, now }), ownClock = false } = {}) {
  const stop = new AbortController(); const asks = []; const calls = []; const sleeps = []; let t = 0;
  const ask = async (method, p, body) => {
    asks.push({ method, path: p, body });
    if (method === "POST") { if (script.failHandIn) throw new Error("down"); return { status: 200, body: { ok: true } }; }
    const next = script.next.shift();
    if (!script.next.length) stop.abort();
    if (next instanceof Error) throw next;
    return next;
  };
  const call = async (req) => { calls.push(req); return typeof answer === "function" ? answer(req) : answer; };
  const logs = [];
  const run = () => serve({ ask, call, toRequest, toAnswer: (r) => ({ status: r.status, ms: r.ms, body: r.body }), strip, trim, guard: GUARD, prefix: "/crawl", ownClock,
    sleep: async (ms) => { sleeps.push(ms); t += ms; }, now: () => t, signal: stop.signal, log: (m) => logs.push(m) });
  return { run, asks, calls, sleeps, logs };
}
const job = (o = {}) => ({ status: 200, body: { job: { id: 5, lease: "L", endpoint: "band_details", params: { band_id: 3 }, now: 1_792_000_000_000, ...o } } });
const posts = (r) => r.asks.filter((a) => a.method === "POST");

test("one call for a job, and the answer handed in once with the job's id and lease", async () => {
  const r = rig({ next: [job(), { status: 200, body: { waitMs: 1 } }] });
  await r.run();
  assert.equal(r.calls.length, 1);
  assert.deepEqual(posts(r), [{ method: "POST", path: "/crawl/result", body: { id: 5, lease: "L", status: 200, ms: 7, body: "{}" } }]);
});

test("no job, no call: it waits what it is told, five seconds at most", async () => {
  const r = rig({ next: [{ status: 200, body: { waitMs: 700 } }, { status: 200, body: { waitMs: 60_000 } }, { status: 200, body: {} }] });
  await r.run();
  assert.equal(r.calls.length, 0);
  assert.deepEqual(r.sleeps.slice(0, 2), [700, 5_000]);
  const hot = rig({ next: [{ status: 200, body: { waitMs: -5 } }, { status: 200, body: { waitMs: 0 } }, { status: 200, body: { waitMs: "soon" } }, { status: 200, body: {} }] });
  await hot.run();
  assert.deepEqual(hot.sleeps.slice(0, 3), [50, 50, 5_000]);   // a queue cannot make it spin
});

test("a queue that errors or does not answer 200 gets no call; unreachable for thirty minutes, it stops", async () => {
  const r = rig({ next: [new Error("down"), { status: 500, body: null }, { status: 401, body: { error: "key" } }, { status: 200, body: { waitMs: 1 } }] });
  await r.run();
  assert.equal(r.calls.length, 0);
  assert.deepEqual(r.sleeps.slice(0, 3), [10_000, 10_000, 10_000]);
  const down = rig({ next: Array.from({ length: 500 }, () => new Error("down")) });
  assert.equal(await down.run(), "unreachable");
  assert.equal(down.asks.length, 181);   // thirty minutes of ten-second waits, and the ask that finds it over
  assert.equal(down.calls.length, 0);
});

test("a call it gave up on is never handed in", async () => {
  const r = rig({ next: [job(), { status: 200, body: { waitMs: 1 } }] }, { answer: { status: 0, ms: 45_000, body: "", timedOut: true } });
  await r.run();
  assert.equal(r.calls.length, 1);
  assert.equal(posts(r).length, 0);
});

test("a page that throws is a call with no answer: status 0, handed in", async () => {
  const r = rig({ next: [job(), { status: 200, body: { waitMs: 1 } }] }, { answer: () => { throw new Error("detached"); } });
  await r.run();
  assert.deepEqual(posts(r)[0].body, { id: 5, lease: "L", status: 0, ms: 0, body: "" });
});

test("a stream address is stripped before the answer leaves; a challenge page and a clean answer leave as they came", async () => {
  const dirty = JSON.stringify({ tracks: [{ id: 1, streaming_url: { "mp3-128": "https://t4.bcbits.com/stream/abc" } }] });
  const a = rig({ next: [job({ endpoint: "tralbum_details" }), { status: 200, body: { waitMs: 1 } }] }, { answer: { status: 200, ms: 1, body: dirty } });
  await a.run();
  assert.equal(posts(a)[0].body.body, JSON.stringify({ tracks: [{ id: 1 }] }));
  const page = "<html><title>Client Challenge</title></html>";
  const b = rig({ next: [job(), { status: 200, body: { waitMs: 1 } }] }, { answer: { status: 200, ms: 1, body: page } });
  await b.run();
  assert.equal(posts(b)[0].body.body, page);
  const clean = '{ "name" : "x" }';   // not re-serialised when nothing went
  const c = rig({ next: [job(), { status: 200, body: { waitMs: 1 } }] }, { answer: { status: 200, ms: 1, body: clean } });
  await c.run();
  assert.equal(posts(c)[0].body.body, clean);
});

test("the request is the mapping's, made from the job's own time, never the worker's clock", async () => {
  const r = rig({ next: [job(), { status: 200, body: { waitMs: 1 } }] });
  await r.run();
  assert.deepEqual(r.calls[0], { endpoint: "band_details", params: { band_id: 3 }, now: 1_792_000_000_000 });
});

test("a job with no time of its own is not called on the worker's clock, except for the trial's queue", async () => {
  const j = () => { const x = job(); delete x.body.job.now; return x; };
  const r = rig({ next: [j(), { status: 200, body: { waitMs: 1 } }] });
  await r.run();
  assert.equal(r.calls.length, 0);
  assert.deepEqual(posts(r)[0].body, { id: 5, lease: "L", status: 0, ms: 0, body: "" });
  const trial = rig({ next: [j(), { status: 200, body: { waitMs: 1 } }] }, { ownClock: true });
  await trial.run();
  assert.equal(trial.calls.length, 1);
});

test("a stream address the strip cannot reach never leaves: a JSON answer is not handed in, other text loses it", async () => {
  const bio = JSON.stringify({ bio: "listen at https://t4.bcbits.com/stream/abc/mp3-128/1?p=0&sig=ff today" });
  const a = rig({ next: [job(), { status: 200, body: { waitMs: 1 } }] }, { answer: { status: 200, ms: 1, body: bio } });
  await a.run();
  assert.equal(posts(a).length, 0);
  assert.deepEqual(a.logs, ["a band_details answer still held what the guard names (bcbits.com/stream): not handed in"]);   // which pattern, never the text
  const html = `<title>Client Challenge</title> <a href="https://t4.bcbits.com/stream/abc?sig=ff">x</a> ${"y".repeat(9_000)}`;
  const b = rig({ next: [job(), { status: 200, body: { waitMs: 1 } }] }, { answer: { status: 200, ms: 1, body: html } });
  await b.run();
  const sent = posts(b)[0].body.body;
  assert.match(sent, /Client Challenge/);
  assert.doesNotMatch(sent, GUARD);
  assert.ok(sent.length <= 4_000);
});

// The trial's first hour (2026-12-02): every collection page was called and then dropped, 642 times, because a raw page
// holds addresses in fields the stored form never keeps. The answer is trimmed to the stored form first, as the upload does.
test("a collection page with a signed address in a field the stored form does not keep is handed in, trimmed to what is stored", async () => {
  // The captured page (scrubbed of such addresses, like every fixture) with one put back where a raw page has them.
  const page = JSON.parse(fs.readFileSync(path.join(HERE, "../../../src/host/__fixtures__/fan-collection-100.json"), "utf8")).ok;
  page.items[0].download_url = "https://example.test/download?id=1&sig=abc"; page.purchase_infos = { p1: { url: "https://example.test/x?sig=abc" } };
  const raw = JSON.stringify(page);
  assert.match(raw, GUARD);
  const r = rig({ next: [job({ endpoint: "collection_items", params: { fan_id: 7 } }), { status: 200, body: { waitMs: 1 } }] }, { answer: { status: 200, ms: 1, body: raw } });
  await r.run();
  assert.equal(posts(r).length, 1);
  const sent = posts(r)[0].body.body;
  assert.doesNotMatch(sent, GUARD);
  // The loop strips with what it is given: here the upload's own strip, which takes private and hidden items. main.mjs gives
  // it the keeping one (spec 024 change 6), which server/guard.test.mjs holds.
  assert.equal(JSON.parse(sent).items.length, page.items.filter((i) => !(i.is_private || i.hidden)).length);
  assert.equal(JSON.parse(sent).items[0].download_url, undefined);
  assert.equal(trim("collection_items", sent), sent);   // already the stored form: the queue's own trim changes nothing
});

test("five answers in a row that cannot leave, and the worker stops rather than call for nothing", async () => {
  const bio = JSON.stringify({ bio: "listen at https://t4.bcbits.com/stream/abc" });   // inside a sentence: the strip takes only a value that is an address
  const r = rig({ next: Array.from({ length: 50 }, (_, i) => job({ id: i })) }, { answer: { status: 200, ms: 1, body: bio } });
  assert.equal(await r.run(), "handing in nothing: five answers in a row held what the guard names");
  assert.equal(r.calls.length, 5);
  const mixed = rig({ next: [...Array.from({ length: 4 }, (_, i) => job({ id: i })), job({ id: 9, endpoint: "tralbum_details" }), ...Array.from({ length: 4 }, (_, i) => job({ id: 10 + i })), { status: 200, body: { waitMs: 1 } }] },
    { answer: (req) => ({ status: 200, ms: 1, body: req.endpoint === "tralbum_details" ? "{}" : bio }) });
  assert.equal(await mixed.run(), undefined);   // a clean answer between them starts the count again
});

test("a job the mapping refuses makes no call and is handed in as no answer", async () => {
  const r = rig({ next: [job({ endpoint: "cart_add" }), { status: 200, body: { waitMs: 1 } }] }, { toRequest: () => { throw new Error("unknown endpoint"); } });
  await r.run();
  assert.equal(r.calls.length, 0);
  assert.deepEqual(posts(r)[0].body, { id: 5, lease: "L", status: 0, ms: 0, body: "" });
});

test("the first ask says it is a start, the later ones do not", async () => {
  const r = rig({ next: [{ status: 200, body: { waitMs: 1 } }, { status: 200, body: { waitMs: 1 } }, { status: 200, body: { waitMs: 1 } }] });
  await r.run();
  assert.deepEqual(r.asks.map((a) => a.path), ["/crawl/next?start=1", "/crawl/next", "/crawl/next"]);
});

test("an answer that cannot be handed in is not tried again; the next ask follows", async () => {
  const r = rig({ next: [job(), job({ id: 6 }), { status: 200, body: { waitMs: 1 } }], failHandIn: true });
  await r.run();
  assert.deepEqual(posts(r).map((p) => p.body.id), [5, 6]);
});

// AC-2: Chrome as the automation library starts it, and nothing added. 0.3 may add what its sandbox needs here, and only here.
test("Chrome is launched with exactly this list, and the worker names Bandcamp once", () => {
  assert.deepEqual(LAUNCH, { pipe: true, args: [] });
  assert.ok(Object.isFrozen(LAUNCH) && Object.isFrozen(LAUNCH.args));
  assert.equal(PAGE, "https://bandcamp.com/");
  // What is really passed, not what a constant says.
  const passed = []; launch({ launch: (o) => { passed.push(o); return "browser"; } }, "/profile");
  assert.deepEqual(passed, [{ pipe: true, args: [], userDataDir: "/profile" }]);
  for (const f of ["worker.mjs", "main.mjs", "run.sh", "trial-door.mjs"]) {
    const src = fs.readFileSync(path.join(HERE, f), "utf8");
    assert.equal((src.match(/bandcamp\.com/g) ?? []).length, f === "worker.mjs" ? 1 : 0, `${f} names bandcamp.com`);
    assert.doesNotMatch(src, /\/api\/(fancollection|tralbumcollectors|mobile|discover)|setUserAgent|setExtraHTTPHeaders|user-agent|AutomationControlled|webdriver|stealth|no-sandbox|disable-/i, f);
  }
});

// Hardening (spec 024, after the security review): on the slot Chrome runs in a container of its own, which holds no key;
// the worker, in another, reaches it over the loopback the two share and nobody else has. A break-out of Chrome's sandbox
// then finds no key to read.
test("alone in its container Chrome is started as before, plus one loopback port for the worker; the worker attaches to it and waits while it comes up", async () => {
  const passed = []; await host({ launch: async (o) => { passed.push(o); return "browser"; } }, "/profile");
  assert.deepEqual(passed, [{ args: [`--remote-debugging-port=${CHROME_PORT}`], userDataDir: "/profile" }]);
  assert.equal(CHROME_PORT, 9222);
  // Attaching: Chrome may still be starting.
  const tries = []; const sleeps = [];
  const pp = { connect: async (o) => { tries.push(o); if (tries.length < 3) throw new Error("ECONNREFUSED"); return "attached"; }, launch: async () => { throw new Error("the worker launches no browser of its own when it is given one"); } };
  assert.equal(await browserFor(pp, { CHROME: "http://127.0.0.1:9222" }, { sleep: async (ms) => { sleeps.push(ms); } }), "attached");
  assert.deepEqual(tries, Array(3).fill({ browserURL: "http://127.0.0.1:9222" }));
  assert.deepEqual(sleeps, [2_000, 2_000]);
  // Only a loopback address is a browser to attach to: never one across a network.
  for (const bad of ["http://chrome.example:9222", "https://127.0.0.1:9222", "http://10.0.0.5:9222", "ws://127.0.0.1:9222"]) await assert.rejects(browserFor(pp, { CHROME: bad }, { sleep: async () => {} }), /loopback/, bad);
  // A browser that never comes up is given up on after a minute.
  const never = { connect: async () => { throw new Error("ECONNREFUSED"); } }; let waited = 0;
  await assert.rejects(browserFor(never, { CHROME: "http://127.0.0.1:9222" }, { sleep: async (ms) => { waited += ms; } }), /did not come up/);
  assert.equal(waited, 60_000);
  // With no browser given, it launches its own over a pipe, as on the Mac and in the trial.
  const own = []; assert.equal(await browserFor({ launch: async (o) => { own.push(o); return "own"; } }, { PROFILE_DIR: "/p" }, {}), "own");
  assert.deepEqual(own, [{ pipe: true, args: [], userDataDir: "/p" }]);
});

test("the slot's script keeps the key out of Chrome's container", () => {
  const sh = fs.readFileSync(path.join(HERE, "run.sh"), "utf8");
  const run = (name) => { const m = new RegExp(`podman run[^\\n]*--name "?\\$?\\{?${name}\\}?"?[\\s\\S]*?node worker\\.mjs`).exec(sh); assert.ok(m, `no podman run for ${name}`); return m[0]; };
  const chrome = run("CHROME"); const worker = run("NAME");
  assert.doesNotMatch(chrome, /secret|KEY_FILE|QUEUE|\/q\b/);
  assert.match(chrome, /ROLE=chrome/);
  assert.match(worker, /--network "?container:\$\{?CHROME\}?"?/);
  assert.match(worker, /CHROME=http:\/\/127\.0\.0\.1:9222/);
  assert.doesNotMatch(sh, /-p |--publish/);   // no port of either is published to the slot
});

// The one function that talks to the page, run here as the page would run it (fetch, performance and AbortSignal are Node's too).
test("the page's call is the adapter's request made same-origin, and says so when it gave up", async () => {
  const page = { evaluate: (fn, ...args) => fn(...args) }; const real = globalThis.fetch; const seen = [];
  try {
    globalThis.fetch = async (url, init) => { seen.push({ url, ...init, signal: init.signal instanceof AbortSignal }); return new Response("slow down", { status: 429, headers: { "retry-after": "120" } }); };
    const a = await pageCall(page)({ method: "POST", path: "/api/x", json: { fan_id: 7 } });
    assert.deepEqual(seen, [{ url: "/api/x", method: "POST", credentials: "same-origin", signal: true, headers: { "Content-Type": "application/json" }, body: '{"fan_id":7}' }]);
    assert.deepEqual({ ...a, ms: 0 }, { status: 429, ms: 0, body: "slow down", retryAfter: "120" });
    await pageCall(page)({ method: "GET", path: "/api/y" });
    assert.deepEqual(Object.keys(seen[1]).sort(), ["credentials", "method", "signal", "url"]);   // a GET sends no header and no body of ours
    globalThis.fetch = async () => { throw new DOMException("gave up", "TimeoutError"); };
    assert.deepEqual({ ...(await pageCall(page)({ method: "GET", path: "/api/y" })), ms: 0 }, { status: 0, ms: 0, body: "", timedOut: true });
    globalThis.fetch = async () => { throw new TypeError("offline"); };
    assert.deepEqual({ ...(await pageCall(page)({ method: "GET", path: "/api/y" })), ms: 0 }, { status: 0, ms: 0, body: "", timedOut: false });
  } finally { globalThis.fetch = real; }
});

/** A browser whose pages open as told and answer as told; what was done to each is kept. */
function chrome(pages) {
  const made = [];
  return { made, newPage: async () => {
    const o = pages.shift() ?? {}; const p = { gotos: 0, evals: 0, closed: false };
    made.push(p);
    return { goto: async (url, opts) => { p.gotos++; p.url = url; p.opts = opts; if (o.gotoThrows) throw new Error("net"); return { status: () => o.status ?? 200, text: async () => o.text ?? "<html>", headers: () => o.headers ?? {} }; },
      url: () => o.at ?? "https://bandcamp.com/", close: async () => { p.closed = true; },
      evaluate: async () => { p.evals++; if (o.hang) return new Promise(() => {}); if (o.evalThrows) throw new Error("detached"); return { status: 200, ms: 3, body: "{}" }; } };
  } };
}
const REQ = { method: "GET", path: "/api/y" };

test("the page is opened once, on the first job, and used for every call after it", async () => {
  const b = chrome([{}]); const call = session(b);
  assert.equal(b.made.length, 0);   // nothing is opened before a job asks for a call
  assert.deepEqual(await call(REQ), { status: 200, ms: 3, body: "{}" });
  await call(REQ);
  assert.deepEqual(b.made.map((p) => [p.gotos, p.evals]), [[1, 2]]);
  assert.equal(b.made[0].url, PAGE);
});

test("a page load that is refused is the job's answer, whole, and no call is made from it", async () => {
  const b = chrome([{ status: 429, text: "<title>Client Challenge</title>", headers: { "retry-after": "60" } }, {}]); const call = session(b);
  assert.deepEqual({ ...(await call(REQ)), ms: 0 }, { status: 429, ms: 0, body: "<title>Client Challenge</title>", retryAfter: "60" });
  assert.deepEqual([b.made[0].evals, b.made[0].closed], [0, true]);
  await call(REQ);   // the next job opens the page again; nothing retried in between
  assert.deepEqual(b.made.map((p) => [p.gotos, p.evals]), [[1, 0], [1, 1]]);
});

test("a page that did not load, or landed somewhere else, makes no call: no answer", async () => {
  const b = chrome([{ gotoThrows: true }, { at: "https://elsewhere.test/" }]); const call = session(b);
  assert.deepEqual({ ...(await call(REQ)), ms: 0 }, { status: 0, ms: 0, body: "" });
  assert.deepEqual({ ...(await call(REQ)), ms: 0 }, { status: 0, ms: 0, body: "" });
  assert.deepEqual(b.made.map((p) => [p.evals, p.closed]), [[0, true], [0, true]]);
});

test("a page that hangs or breaks is given up, closed, and replaced at the next job", async () => {
  const b = chrome([{ hang: true }, { evalThrows: true }, {}]); const call = session(b, { callMs: 20 });
  assert.deepEqual(await call(REQ), { timedOut: true });
  assert.equal(b.made[0].closed, true);
  await assert.rejects(call(REQ), /detached/);
  assert.equal(b.made[1].closed, true);
  assert.deepEqual(await call(REQ), { status: 200, ms: 3, body: "{}" });
  assert.equal(b.made.length, 3);
});

test("opening the page and the call together end before a job's one-minute lease", () => {
  const b = chrome([{}]); const call = session(b);
  return call(REQ).then(() => assert.ok(b.made[0].opts.timeout + 35_000 < 60_000));
});


// 0.5: the trial's queue is the Mac's service at the end of a tunnel, as a socket only this user can open.
test("the queue's client speaks JSON over a unix socket, with the key when there is one", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bpw-")); const sock = path.join(dir, "q.sock"); const seen = [];
  const server = http.createServer((req, res) => {
    const chunks = []; req.on("data", (c) => chunks.push(c));
    req.on("end", () => { seen.push({ method: req.method, url: req.url, auth: req.headers.authorization ?? null, type: req.headers["content-type"] ?? null, body: Buffer.concat(chunks).toString("utf8") }); res.writeHead(200, { "Content-Type": "application/json" }); res.end('{"waitMs":3}'); });
  });
  await new Promise((r) => server.listen(sock, r));
  try {
    assert.deepEqual(await client(`unix:${sock}`)("GET", "/api/next"), { status: 200, body: { waitMs: 3 } });
    await client(`unix:${sock}`, "k".repeat(32))("POST", "/api/result", { id: 1 });
    assert.deepEqual(seen, [{ method: "GET", url: "/api/next", auth: null, type: null, body: "" },
      { method: "POST", url: "/api/result", auth: `Bearer ${"k".repeat(32)}`, type: "application/json", body: '{"id":1}' }]);
  } finally { server.close(); fs.rmSync(dir, { recursive: true }); }
});

test("the queue's client reads no more than a megabyte of an answer", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bpw-")); const sock = path.join(dir, "q.sock");
  const server = http.createServer((req, res) => { res.writeHead(200); res.end("x".repeat(2 * 1024 * 1024)); });
  await new Promise((r) => server.listen(sock, r));
  try { await assert.rejects(client(`unix:${sock}`)("GET", "/api/next"), /too large/); } finally { server.close(); fs.rmSync(dir, { recursive: true }); }
});

// The trial's door: the tunnel reaches this, not the Mac's whole crawl service (which trusts whoever can reach it).
test("the trial's door passes the worker's two routes to the crawl service and nothing else", async () => {
  const seen = [];
  const service = http.createServer((req, res) => { const c = []; req.on("data", (d) => c.push(d)); req.on("end", () => { seen.push(`${req.method} ${req.url} ${Buffer.concat(c).toString("utf8")}`); res.writeHead(200, { "Content-Type": "application/json" }); res.end('{"waitMs":9}'); }); });
  await new Promise((r) => service.listen(0, "127.0.0.1", r));
  const d = http.createServer(door(`http://127.0.0.1:${service.address().port}`));
  await new Promise((r) => d.listen(0, "127.0.0.1", r));
  const at = `http://127.0.0.1:${d.address().port}`; const json = { method: "POST", headers: { "Content-Type": "application/json" }, body: '{"id":1}' };
  try {
    assert.deepEqual(await (await fetch(`${at}/api/next?start=1`)).json(), { waitMs: 9 });
    assert.equal((await fetch(`${at}/api/result`, json)).status, 200);
    for (const [p, init] of [["/api/answers?after=0", {}], ["/api/rate", json], ["/api/jobs", json], ["/api/snapshot", json], ["/api/next", json], ["/api/result", {}], ["/api/next/../rate", json], ["/", {}]])
      assert.equal((await fetch(at + p, init)).status, 404, p);
    assert.deepEqual(seen, ["GET /api/next?start=1 ", 'POST /api/result {"id":1}']);
  } finally { service.close(); d.close(); }
});

test("the queue's client takes https or a socket, nothing else, and needs a key over https", () => {
  assert.throws(() => client("http://example.test"), /https/);
  assert.throws(() => client("https://example.test"), /key/);
  assert.throws(() => client("https://example.test", "short"), /key/);
  assert.equal(typeof client("https://example.test", "k".repeat(32)), "function");
});

// AC-3: the worker ships the host adapter's mapping, not a copy; and only that leaf of it.
test("the bundle maps the shared fixture's nine names as the adapter does, and stays small", async () => {
  const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "bpw-")), "worker.mjs");
  // The same command as `pnpm build:worker` (package.json), to another place.
  execFileSync(path.join(HERE, "../../../node_modules/.bin/esbuild"), [path.join(HERE, "main.mjs"), "--bundle", "--platform=node", "--format=esm", "--external:puppeteer", `--outfile=${out}`, "--log-level=error"]);
  assert.ok(fs.statSync(out).size < 20_000, `the bundle is ${fs.statSync(out).size} bytes`);
  assert.doesNotMatch(fs.readFileSync(out, "utf8"), /zod|fanpage|crumb|chrome\./, "the bundle took in more of the host adapters than the mapping");
  const { researchRequest } = await import(pathToFileURL(out).href);
  assert.equal(new Set(fixture.cases.map((c) => c.endpoint)).size, 9);
  for (const c of fixture.cases) assert.deepEqual(researchRequest(c.endpoint, c.params, fixture.now), c.request);
  fs.rmSync(path.dirname(out), { recursive: true });
});
