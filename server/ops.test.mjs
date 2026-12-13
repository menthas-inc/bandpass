// The operator's page, hosted (spec 028): one password, a signed cookie, and nothing behind it but what the server already reports.
// Run: node --test "server/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { DatabaseSync } from "node:sqlite";
import { Archive } from "./archive.mjs";
import { State } from "./state.mjs";
import { RateController } from "./rate.mjs";
import { Crawl } from "./crawl.mjs";
import { createApp } from "./main.mjs";
import { Ops, hashPassword } from "./ops.mjs";

const KEY = "k".repeat(43); const WORKER = "w".repeat(40); const SECRET = "s".repeat(40); const PASSWORD = "correct horse battery staple";
const HASH = hashPassword(PASSWORD);

test("the hash is not the password, differs each time, and only the right password matches it", async () => {
  assert.match(HASH, /^scrypt\$[0-9a-f]{32}\$[0-9a-f]{64}$/);
  assert.ok(!HASH.includes(PASSWORD));
  assert.notEqual(hashPassword(PASSWORD), HASH);
  const ops = new Ops({ hash: HASH, secret: SECRET });
  assert.equal(await ops.signIn("wrong"), null);
  assert.match(await ops.signIn(PASSWORD), /^\d+\.[0-9a-f]{64}$/);
});

test("a cookie is good until it expires, and one that is changed, or signed with another secret or for another password, is no cookie", async () => {
  let now = 1_800_000_000_000; const ops = new Ops({ hash: HASH, secret: SECRET, now: () => now });
  const value = await ops.signIn(PASSWORD);
  const cookie = (v) => `other=1; bp_ops=${v}; x=y`;
  assert.equal(ops.valid(cookie(value)), true);
  assert.equal(ops.valid(undefined), false);
  assert.equal(ops.valid("bp_ops="), false);
  const [exp, sig] = value.split(".");
  assert.equal(ops.valid(cookie(`${Number(exp) + 1}.${sig}`)), false);              // a later expiry under the old signature
  assert.equal(ops.valid(cookie(`${exp}.${sig.replace(/.$/, (c) => (c === "0" ? "1" : "0"))}`)), false);
  assert.equal(new Ops({ hash: HASH, secret: "t".repeat(40), now: () => now }).valid(cookie(value)), false);
  assert.equal(new Ops({ hash: hashPassword("another password"), secret: SECRET, now: () => now }).valid(cookie(value)), false);   // changing the password signs everyone out
  now += 30 * 86_400_000 - 1_000; assert.equal(ops.valid(cookie(value)), true);
  now += 2_000; assert.equal(ops.valid(cookie(value)), false);
});

test("ten wrong passwords a minute from one address close the sign-in to that address, and to no other: a stranger cannot lock the operator out", async () => {
  let now = 1_800_000_000_000; const ops = new Ops({ hash: HASH, secret: SECRET, now: () => now });
  for (let i = 0; i < 10; i++) assert.equal(await ops.signIn(`guess ${i}`, "203.0.113.9"), null);
  await assert.rejects(ops.signIn(PASSWORD, "203.0.113.9"), (e) => e.status === 429);
  assert.ok(await ops.signIn(PASSWORD, "198.51.100.7"));          // the operator, from elsewhere, while the stranger is shut out
  now += 61_000;
  assert.ok(await ops.signIn(PASSWORD, "203.0.113.9"));
});

test("the work of checking is bounded whoever asks: past 120 checks a minute the answer is to wait", async () => {
  let now = 1_800_000_000_000; const ops = new Ops({ hash: HASH, secret: SECRET, now: () => now, check: async () => false });   // the hashing itself stood in for: this is about the count
  for (let i = 0; i < 120; i++) assert.equal(await ops.signIn("x", `10.0.${i >> 4}.${i}`), null);
  await assert.rejects(ops.signIn("x", "10.9.9.9"), (e) => e.status === 429);
  now += 61_000;
  assert.equal(await ops.signIn("x", "10.9.9.9"), null);
});

test("it is not set up without a hash of the right shape and a secret of 32 characters", () => {
  assert.equal(Ops.fromEnv({}), null);
  assert.equal(Ops.fromEnv({ BANDPASS_OPS_PASSWORD: PASSWORD, BANDPASS_OPS_SECRET: SECRET }), null);   // a password where its hash belongs
  assert.equal(Ops.fromEnv({ BANDPASS_OPS_PASSWORD: HASH, BANDPASS_OPS_SECRET: "short" }), null);
  assert.ok(Ops.fromEnv({ BANDPASS_OPS_PASSWORD: HASH, BANDPASS_OPS_SECRET: SECRET }) instanceof Ops);
});

async function serve(t, { ops = true, crawl = true } = {}) {
  const db = new DatabaseSync(":memory:"); const archive = new Archive(db); const lines = []; const clock = { now: Date.UTC(2026, 11, 3) };
  const state = new State(new DatabaseSync(":memory:"), { now: () => clock.now }); state.addFan("secret-name", 987_654_321);
  const c = crawl ? new Crawl({ db, archive, state, rate: new RateController(), now: () => clock.now }) : null;
  if (c) c.enqueue({ endpoint: "collection_items", params: { fan_id: 987_654_321 }, requester: "bg-ring1" });
  const server = http.createServer(createApp({ archive, state, uploadKey: KEY, workerKey: WORKER, crawl: c, ops: ops ? new Ops({ hash: HASH, secret: SECRET, now: () => clock.now }) : null, log: (l) => lines.push(l), now: () => clock.now }));
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => new Promise((r) => { server.closeAllConnections(); server.close(r); }));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = (method, path, { body, cookie, headers = {} } = {}) => fetch(base + path, { method, redirect: "manual", headers: { ...(cookie ? { Cookie: cookie } : {}), ...(body !== undefined ? { "Content-Type": "application/json" } : {}), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
  const signIn = async () => { const r = await call("POST", "/ops/api/login", { body: { password: PASSWORD } }); return { r, cookie: (r.headers.get("set-cookie") ?? "").split(";")[0] }; };
  return { base, call, signIn, crawl: c, lines };
}

test("signing in sets a cookie scripts cannot read, sent only over https, only to /ops, and not on another site's request; a wrong password sets none", async (t) => {
  const { call, signIn } = await serve(t);
  const wrong = await call("POST", "/ops/api/login", { body: { password: "nope" } });
  assert.deepEqual([wrong.status, wrong.headers.get("set-cookie"), await wrong.json()], [401, null, { error: "no" }]);
  for (const body of [{}, { password: 5 }, { password: "x".repeat(2_000) }, []]) assert.equal((await call("POST", "/ops/api/login", { body })).status, 400);
  const { r } = await signIn();
  assert.equal(r.status, 200);
  const set = r.headers.get("set-cookie");
  assert.match(set, /^bp_ops=\d+\.[0-9a-f]{64}; /);
  for (const a of ["Path=/ops", "HttpOnly", "Secure", "SameSite=Strict", "Max-Age=2592000"]) assert.ok(set.split("; ").includes(a), a);
});

test("without the cookie the page sends you to the sign-in, and its data and its action are a 401; no other credential opens them", async (t) => {
  const { call, signIn } = await serve(t);
  const page = await call("GET", "/ops");
  assert.deepEqual([page.status, page.headers.get("location")], [302, "/ops/login"]);
  for (const [m, p] of [["GET", "/ops/api/summary"], ["POST", "/ops/api/crawl"]]) {
    assert.equal((await call(m, p, m === "POST" ? { body: { action: "pause" } } : {})).status, 401);
    for (const key of [KEY, WORKER]) assert.equal((await call(m, p, { headers: { Authorization: `Bearer ${key}` }, ...(m === "POST" ? { body: { action: "pause" } } : {}) })).status, 401);
    assert.equal((await call(m, p, { cookie: "bp_ops=1.abc", ...(m === "POST" ? { body: { action: "pause" } } : {}) })).status, 401);
  }
  const { cookie } = await signIn();
  assert.equal((await call("GET", "/ops", { cookie })).status, 200);
  // and the cookie opens nothing but /ops
  for (const p of ["/crawl/state", "/crawl/status", "/night", "/me", "/crawl/next"]) assert.equal((await call("GET", p, { cookie })).status, 401, p);
});

test("the summary is the night's report and the crawl's state, and holds nothing that names a fan", async (t) => {
  const { call, signIn } = await serve(t);
  const { cookie } = await signIn();
  const r = await call("GET", "/ops/api/summary", { cookie });
  assert.equal(r.status, 200);
  const text = await r.text(); const s = JSON.parse(text);
  assert.deepEqual(Object.keys(s).sort(), ["crawl", "night", "now"]);
  assert.deepEqual([s.crawl.queue.queued, typeof s.night.late, s.crawl.queue.byRequester[0].requester], [1, "boolean", "bg-ring1"]);
  assert.ok(!text.includes("987654321") && !text.includes("secret-name") && !text.includes(KEY) && !text.includes(WORKER) && !text.includes(SECRET));
  const off = await serve(t, { crawl: false }); const c2 = (await off.signIn()).cookie;
  assert.equal((await (await off.call("GET", "/ops/api/summary", { cookie: c2 })).json()).crawl, null);
});

test("the actions are pause, resume and the speed knobs; anything else is refused, and so is a request another site started", async (t) => {
  const { call, signIn, crawl, base } = await serve(t);
  const { cookie } = await signIn();
  const act = (body, headers) => call("POST", "/ops/api/crawl", { cookie, body, ...(headers ? { headers } : {}) });
  assert.equal((await act({ action: "pause" })).status, 200);
  assert.ok(crawl.rate.pausedUntil > 0);
  assert.equal((await act({ action: "resume" }, { Origin: base })).status, 200);
  assert.equal(crawl.rate.pausedUntil, 0);
  for (const body of [{ action: "set", ms: 250 }, { action: "set", ms: 31_000 }, { action: "set" }, { action: "auto" }, {}, { action: "drop" }]) assert.equal((await act(body)).status, 400, JSON.stringify(body));
  assert.equal(crawl.rate.intervalMs, 1_000);   // the refused ones never touched the pace
  // The knobs: slower, faster, and back to a call a second, which a ceiling holds until it is cleared.
  assert.deepEqual(await (await act({ action: "slower" })).json(), { ok: true, intervalMs: 1_250 });
  assert.equal((await act({ action: "faster" })).status, 200);
  assert.equal(crawl.rate.intervalMs, 1_000);
  crawl.rate.ceilingMs = 5_000; crawl.rate.intervalMs = 30_000;
  assert.equal((await (await act({ action: "reset" })).json()).intervalMs, 5_000);
  assert.equal((await act({ action: "reset_ceiling" })).status, 200);
  assert.equal(crawl.rate.ceilingMs, null);
  assert.equal((await (await act({ action: "reset" })).json()).intervalMs, 1_000);
  assert.equal((await act({ action: "faster" }, { Origin: "https://evil.example" })).status, 403);
  assert.equal(crawl.rate.intervalMs, 1_000);
});

test("an exact speed, and auto-adjust off lets the hand pass a failure's ceiling down to a call a second", async (t) => {
  const { call, signIn, crawl } = await serve(t);
  const { cookie } = await signIn();
  const act = (body) => call("POST", "/ops/api/crawl", { cookie, body });
  assert.deepEqual(await (await act({ action: "set", ms: 2_500 })).json(), { ok: true, intervalMs: 2_500 });
  crawl.rate.ceilingMs = 5_000;
  assert.equal((await (await act({ action: "set", ms: 2_500 })).json()).intervalMs, 5_000);   // auto on: the ceiling holds
  assert.equal((await act({ action: "auto", on: false })).status, 200);
  assert.equal(crawl.rate.auto, false);
  assert.equal((await (await act({ action: "set", ms: 2_500 })).json()).intervalMs, 2_500);
  assert.equal((await (await act({ action: "set", ms: 1_000 })).json()).intervalMs, 1_000);
  assert.equal(crawl.state().rate.auto, false); assert.equal(crawl.state().rate.floorMs, 1_000);
  assert.equal((await act({ action: "auto", on: true })).status, 200);
  assert.equal(crawl.rate.auto, true); assert.equal(crawl.rate.intervalMs, 5_000);   // the ceiling is back
});

test("signing out clears the cookie, and only the one signed in, from this site, can do it", async (t) => {
  const { call, signIn } = await serve(t);
  const { cookie } = await signIn();
  assert.equal((await call("POST", "/ops/api/logout", { body: {} })).status, 401);
  assert.equal((await call("POST", "/ops/api/logout", { cookie, body: {}, headers: { Origin: "https://evil.example" } })).status, 403);
  const out = await call("POST", "/ops/api/logout", { cookie, body: {} });
  assert.match(out.headers.get("set-cookie"), /^bp_ops=; .*Max-Age=0/);
});

test("an /ops answer that refuses carries the same headers as one that serves", async (t) => {
  const { call } = await serve(t);
  for (const r of [await call("GET", "/ops/api/summary"), await call("POST", "/ops/api/login", { body: {} }), await call("POST", "/ops/api/crawl", { body: {} })]) {
    assert.ok([400, 401].includes(r.status));
    assert.match(r.headers.get("content-security-policy") ?? "", /default-src 'none'/);
    assert.equal(r.headers.get("x-frame-options"), "DENY");
  }
  const other = await call("GET", "/crawl/status");   // and nothing outside /ops changes
  assert.equal(other.headers.get("content-security-policy"), null);
});

test("over plain http, as the edge reports it, nothing of /ops is served and no password is taken", async (t) => {
  const { call } = await serve(t); const http = { "X-Forwarded-Proto": "http" };
  for (const [m, p] of [["GET", "/ops"], ["GET", "/ops/login"], ["GET", "/ops/app.js"]]) assert.equal((await call(m, p, { headers: http })).status, 400, p);
  assert.equal((await call("POST", "/ops/api/login", { body: { password: PASSWORD }, headers: http })).status, 400);
  assert.equal((await call("POST", "/ops/api/login", { body: { password: PASSWORD }, headers: { "X-Forwarded-Proto": "https" } })).status, 200);
});

test("a wrong password counts against the address the edge names, not the edge's own", async (t) => {
  const { call } = await serve(t); const from = (ip) => ({ "X-Real-IP": ip });
  for (let i = 0; i < 10; i++) assert.equal((await call("POST", "/ops/api/login", { body: { password: `guess ${i}` }, headers: from("203.0.113.9") })).status, 401);
  assert.equal((await call("POST", "/ops/api/login", { body: { password: PASSWORD }, headers: from("203.0.113.9") })).status, 429);
  assert.equal((await call("POST", "/ops/api/login", { body: { password: PASSWORD }, headers: from("198.51.100.7") })).status, 200);
});

test("every /ops answer forbids framing, sniffing, storing and anything from another origin; the pages and their files are ours alone", async (t) => {
  const { call, signIn } = await serve(t);
  const { cookie } = await signIn();
  for (const [p, type] of [["/ops", "text/html"], ["/ops/login", "text/html"], ["/ops/app.js", "text/javascript"], ["/ops/login.js", "text/javascript"], ["/ops/app.css", "text/css"], ["/ops/fonts/Inter.woff2", "font/woff2"], ["/ops/fonts/InterTight-600.woff2", "font/woff2"], ["/ops/api/summary", "application/json"]]) {
    const r = await call("GET", p, { cookie });
    assert.equal(r.status, 200, p);
    assert.ok(r.headers.get("content-type").startsWith(type), p);
    const csp = r.headers.get("content-security-policy");
    assert.match(csp, /default-src 'none'/); assert.match(csp, /frame-ancestors 'none'/); assert.ok(!/unsafe|\*|https?:/.test(csp), csp);
    assert.deepEqual([r.headers.get("x-frame-options"), r.headers.get("x-content-type-options"), r.headers.get("referrer-policy"), r.headers.get("cache-control")], ["DENY", "nosniff", "no-referrer", "no-store"], p);
    const body = await r.text();
    if (type !== "font/woff2" && type !== "application/json") assert.ok(!/https?:\/\/(?!www\.w3\.org)/.test(body) && !/innerHTML|eval\(|document\.write/.test(body), `${p} reaches elsewhere or writes markup`);
  }
});

test("with no password set, every /ops address is a 404", async (t) => {
  const { call } = await serve(t, { ops: false });
  for (const [m, p] of [["GET", "/ops"], ["GET", "/ops/login"], ["GET", "/ops/app.js"], ["GET", "/ops/api/summary"], ["POST", "/ops/api/login"], ["POST", "/ops/api/crawl"]])
    assert.equal((await call(m, p, m === "POST" ? { body: { password: PASSWORD, action: "pause" } } : {})).status, 404, `${m} ${p}`);
});

test("the page's own asks, every twenty seconds, write no log line; a sign-in does, without the password", async (t) => {
  const { call, signIn, lines } = await serve(t);
  const { cookie } = await signIn();
  await call("GET", "/ops/api/summary", { cookie }); await call("GET", "/ops/api/summary", { cookie });
  assert.equal(lines.filter((l) => l.includes("/ops/api/summary")).length, 0);
  assert.equal(lines.filter((l) => /^POST \/ops\/api\/login 200 \d+ms$/.test(l)).length, 1);
  for (const l of lines) assert.ok(!l.includes(PASSWORD) && !l.includes(cookie.split("=")[1]));
});
