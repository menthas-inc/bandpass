// The server's routes (spec 006 slice A): the upload, its own key, and nothing that changes a stored answer.
// Run: node --test "server/**/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import net from "node:net";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { DatabaseSync } from "node:sqlite";
import { Archive } from "./archive.mjs";
import { State } from "./state.mjs";
import { createApp, Minute, ROUTES } from "./main.mjs";
import { row } from "./fixtures.mjs";

const KEY = "k".repeat(43);
async function serve(t, o = {}) {
  const archive = o.archive ?? new Archive(new DatabaseSync(":memory:")); const lines = [];
  const clock = { now: o.now ?? Date.now() };
  const state = new State(new DatabaseSync(":memory:"), { now: () => clock.now }); if (o.jobRuns) state.jobRuns = o.jobRuns;
  const server = http.createServer(createApp({ archive, state, uploadKey: KEY, log: (l) => lines.push(l), now: () => clock.now, dataDir: o.dataDir, jobs: o.jobs, seal: o.seal, take: o.take, scrub: o.scrub, mode: o.mode }));
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => new Promise((r) => { server.closeAllConnections(); server.close(r); }));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = (method, path, body, key = KEY, headers = {}) => fetch(base + path, { method, headers: { ...(key ? { Authorization: `Bearer ${key}` } : {}), ...(body !== undefined ? { "Content-Type": "application/json" } : {}), ...headers }, body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body) });
  /** Bytes straight onto a socket, for what fetch will not send; the answer's first line, or "" when the server just hung up. */
  const raw = (text, { hangUp = false } = {}) => new Promise((resolve) => {
    const sock = net.connect(server.address().port, "127.0.0.1", () => { sock.write(text); if (hangUp) setTimeout(() => sock.destroy(), 30); });
    let got = ""; sock.on("data", (d) => { got += d; }); sock.on("error", () => {}); sock.on("close", () => resolve(got.split("\r\n")[0]));
    setTimeout(() => sock.destroy(), 500);
  });
  return { archive, state, clock, lines, call, raw };
}

test("the upload stores a batch with the key and refuses without it", async (t) => {
  const { call, archive } = await serve(t);
  assert.equal((await call("POST", "/crawl/responses", { rows: [row(1)] }, null)).status, 401);
  assert.equal((await call("POST", "/crawl/responses", { rows: [row(1)] }, "bp_" + "a".repeat(43))).status, 401);   // a fan's token is not the upload key
  assert.equal((await call("POST", "/crawl/responses", { rows: [row(1)] }, KEY.slice(1))).status, 401);
  assert.equal(archive.status().count, 0);
  const r = await call("POST", "/crawl/responses", { rows: [row(1), row(2)] });
  assert.equal(r.status, 200);
  assert.deepEqual(Object.keys(await r.json()).sort(), ["known", "maxId", "sha", "stored"]);
  assert.equal(archive.status().count, 2);
});

test("the status needs the key; health does not and says nothing", async (t) => {
  const { call } = await serve(t);
  assert.equal((await call("GET", "/crawl/status", undefined, null)).status, 401);
  const s = await call("GET", "/crawl/status"); assert.equal(s.status, 200); assert.deepEqual(await s.json(), { maxId: 0, count: 0 });
  const h = await call("GET", "/health", undefined, null); assert.equal(h.status, 200); assert.deepEqual(await h.json(), { ok: true });
});

test("a body over 8 MB is refused, and so is one that is not JSON", async (t) => {
  const { call, archive } = await serve(t);
  assert.equal((await call("POST", "/crawl/responses", JSON.stringify({ rows: [], pad: "x".repeat(8 * 1024 * 1024) }))).status, 413);
  assert.equal((await call("POST", "/crawl/responses", "rows=1", KEY, { "Content-Type": "application/x-www-form-urlencoded" })).status, 415);
  assert.equal((await call("POST", "/crawl/responses", "{not json")).status, 400);
  assert.equal((await call("POST", "/crawl/responses", { rows: "x" })).status, 400);
  assert.equal(archive.status().count, 0);
});

test("a conflict is 409 and a full volume is 507", async (t) => {
  const { call } = await serve(t);
  await call("POST", "/crawl/responses", { rows: [row(1)] });
  assert.equal((await call("POST", "/crawl/responses", { rows: [row(1, "another answer")] })).status, 409);
  const full = await serve(t, { archive: { store() { throw Object.assign(new Error("database or disk is full"), { errcode: 13 }); }, status: () => ({ maxId: 0, count: 0 }) } });
  assert.equal((await full.call("POST", "/crawl/responses", { rows: [row(1)] })).status, 507);
});

test("no response carries a CORS header, a preflight included", async (t) => {
  const { call } = await serve(t);
  const answers = [await call("GET", "/health", undefined, null), await call("GET", "/crawl/status"), await call("POST", "/crawl/responses", { rows: [row(1)] }), await call("GET", "/nothing"),
    await call("OPTIONS", "/crawl/responses", undefined, null, { Origin: "https://example.com", "Access-Control-Request-Method": "POST" })];
  for (const a of answers) for (const [h] of a.headers) assert.ok(!h.toLowerCase().startsWith("access-control-"), h);
  assert.equal(answers.at(-1).status, 405);
});

test("no route and no method changes or removes a stored answer", async (t) => {
  const { call, archive } = await serve(t);
  await call("POST", "/crawl/responses", { rows: [row(1, '{"kept":true}')] });
  const before = archive.get(1);
  assert.ok(ROUTES.length > 0);
  for (const route of ROUTES) assert.ok(["GET", "POST"].includes(route.method), `${route.method} ${route.path}`);
  for (const path of [...new Set(ROUTES.map((r) => r.path)), "/crawl/responses/1", "/crawl/responses?id=1"])
    for (const method of ["DELETE", "PUT", "PATCH"]) {
      const r = await call(method, path, { rows: [row(1, "changed")], id: 1 });
      assert.ok([404, 405].includes(r.status), `${method} ${path} answered ${r.status}`);
    }
  for (const route of ROUTES.filter((r) => r.method === "POST")) await call("POST", route.path, { rows: [row(1, "changed")], id: 1, delete: [1] });
  assert.deepEqual(archive.get(1), before);
  assert.equal(archive.status().count, 1);
});

test("a log line holds the route, the status and the time, never a body or a key", async (t) => {
  const { call, lines } = await serve(t);
  await call("POST", "/crawl/responses", { rows: [row(1, '{"title":"SECRETMARK"}')] });
  await call("GET", "/crawl/status", undefined, "wrong-key-SECRETKEY");
  assert.equal(lines.length, 2);
  assert.match(lines[0], /^POST \/crawl\/responses 200 \d+ms rows=1$/);
  assert.match(lines[1], /^GET \/crawl\/status 401 \d+ms$/);
  for (const l of lines) { assert.ok(!l.includes("SECRET")); assert.ok(!l.includes(KEY)); }
});

test("refuses to start without a real upload key", () => {
  const archive = new Archive(new DatabaseSync(":memory:"));
  const state = new State(new DatabaseSync(":memory:"));
  assert.throws(() => createApp({ archive, state, uploadKey: "" }), /upload key/);
  assert.throws(() => createApp({ archive, state, uploadKey: "short" }), /upload key/);
});

test("a request target that is not an address is answered, and the server stays up", async (t) => {
  const { call, raw } = await serve(t);
  assert.match(await raw("GET //[ HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n"), /^HTTP\/1\.1 4\d\d/);
  assert.equal((await call("GET", "/health", undefined, null)).status, 200);
});

test("a caller without the key is answered and hung up on, its body unread", async (t) => {
  const { call } = await serve(t);
  const r = await call("POST", "/crawl/responses", { rows: [row(1)] }, null);
  assert.equal(r.status, 401); assert.equal(r.headers.get("connection"), "close");
  const ok = await call("POST", "/crawl/responses", { rows: [row(1)] });
  assert.equal(ok.status, 200); assert.notEqual(ok.headers.get("connection"), "close");
});

test("an upload cut off mid-body leaves the server up and nothing stored", async (t) => {
  const { call, raw, archive, lines } = await serve(t);
  await raw(`POST /crawl/responses HTTP/1.1\r\nHost: x\r\nAuthorization: Bearer ${KEY}\r\nContent-Type: application/json\r\nContent-Length: 5000\r\n\r\n{"rows":[`, { hangUp: true });
  await new Promise((r) => setTimeout(r, 50));
  assert.equal((await call("GET", "/health", undefined, null)).status, 200);
  assert.equal(archive.status().count, 0);
  assert.ok(lines.some((l) => /^POST \/crawl\/responses 400 /.test(l)), lines.join(" | "));
});

// ---- slice B: a fan's token and the heard record ----
test("a fan's token opens the fan routes and only those; the upload key opens none of them", async (t) => {
  const { call, state } = await serve(t); const token = state.addFan("test-fan", 42);
  const me = await call("GET", "/me", undefined, token); assert.equal(me.status, 200); assert.deepEqual(await me.json(), { fanId: 42 });
  assert.equal((await call("GET", "/me", undefined, null)).status, 401);
  assert.equal((await call("GET", "/me", undefined, KEY)).status, 401);
  assert.equal((await call("POST", "/sync/heard", { since: 0, add: [] }, KEY)).status, 401);
  assert.equal((await call("GET", "/crawl/status", undefined, token)).status, 401);
  assert.equal((await call("POST", "/crawl/responses", { rows: [row(1)] }, token)).status, 401);
  state.replaceToken(42);
  assert.equal((await call("GET", "/me", undefined, token)).status, 401);
});

test("the heard route takes the fan from the token, never from the body", async (t) => {
  const { call, state } = await serve(t); const a = state.addFan("a", 1); const b = state.addFan("b", 2);
  const r = await call("POST", "/sync/heard", { fan_id: 2, fanId: 2, since: 0, add: [["a10", 500]] }, a);
  assert.equal(r.status, 200); assert.deepEqual(await r.json(), { seq: 1, add: [], more: false });
  assert.deepEqual(await (await call("POST", "/sync/heard", { since: 0, add: [] }, b)).json(), { seq: 0, add: [], more: false });
  assert.deepEqual((await (await call("POST", "/sync/heard", { since: 0, add: [] }, a)).json()).add, [["a10", 500]]);
});

test("a bad heard body is refused whole, and one over a megabyte is too large", async (t) => {
  const { call, state } = await serve(t); const a = state.addFan("a", 1);
  assert.equal((await call("POST", "/sync/heard", { since: 0, add: [["a1", 5], ["nope", 5]] }, a)).status, 400);
  assert.equal((await call("POST", "/sync/heard", { since: 0 }, a)).status, 400);
  assert.equal((await call("POST", "/sync/heard", JSON.stringify({ since: 0, add: [], pad: "x".repeat(1024 * 1024) }), a)).status, 413);
  assert.deepEqual((await (await call("POST", "/sync/heard", { since: 0, add: [] }, a)).json()).add, []);
});

test("ten wrong tokens in a minute close that address to wrong tokens for ten minutes; the right token still works", async (t) => {
  const { call, state, clock } = await serve(t); const a = state.addFan("a", 1);
  for (let i = 0; i < 10; i++) assert.equal((await call("GET", "/me", undefined, `bp_wrong${i}`)).status, 401);
  assert.equal((await call("GET", "/me", undefined, "bp_wrong")).status, 429);
  assert.equal((await call("GET", "/crawl/status", undefined, "wrong-upload-key")).status, 429);
  // Nobody can lock a fan out by guessing from (or pretending to be) their address.
  assert.equal((await call("GET", "/me", undefined, a)).status, 200);
  assert.equal((await call("GET", "/crawl/status")).status, 200);
  assert.equal((await call("GET", "/health", undefined, null)).status, 200);
  clock.now += 10 * 60_000 + 1;
  assert.equal((await call("GET", "/me", undefined, "bp_wrong")).status, 401);
});

test("nine wrong tokens and a minute's rest close nothing", async (t) => {
  const { call, state, clock } = await serve(t); const a = state.addFan("a", 1);
  for (let i = 0; i < 9; i++) await call("GET", "/me", undefined, "bp_wrong");
  clock.now += 61_000;
  for (let i = 0; i < 9; i++) await call("GET", "/me", undefined, "bp_wrong");
  assert.equal((await call("GET", "/me", undefined, a)).status, 200);
});

test("a token writes sixty times a minute and no more", async (t) => {
  const { call, state, clock } = await serve(t); const a = state.addFan("a", 1); const b = state.addFan("b", 2);
  for (let i = 0; i < 60; i++) assert.equal((await call("POST", "/sync/heard", { since: 0, add: [] }, a)).status, 200);
  assert.equal((await call("POST", "/sync/heard", { since: 0, add: [] }, a)).status, 429);
  assert.equal((await call("POST", "/sync/heard", { since: 0, add: [] }, b)).status, 200);
  assert.equal((await call("GET", "/me", undefined, a)).status, 200);
  clock.now += 61_000;
  assert.equal((await call("POST", "/sync/heard", { since: 0, add: [] }, a)).status, 200);
});

test("a fan route's log line names the fan by id and nothing of what was heard", async (t) => {
  const { call, state, lines } = await serve(t); const a = state.addFan("secret-username", 42);
  await call("POST", "/sync/heard", { since: 0, add: [["a987654", 500]] }, a);
  assert.match(lines.at(-1), /^POST \/sync\/heard 200 \d+ms fan=42 in=1 out=0$/);
  for (const l of lines) { assert.ok(!l.includes("secret-username")); assert.ok(!l.includes("a987654")); assert.ok(!l.includes(a)); }
});

test("the limiter keys on the connection, whatever address a caller claims", async (t) => {
  const { call } = await serve(t);
  for (let i = 0; i < 10; i++) assert.equal((await call("GET", "/me", undefined, "bp_wrong", { "X-Real-IP": `203.0.113.${i}`, "X-Forwarded-For": `198.51.100.${i}` })).status, 401);
  assert.equal((await call("GET", "/me", undefined, "bp_wrong", { "X-Real-IP": "203.0.113.99" })).status, 429);
});

test("a full limiter forgets what has expired, never what is still counting", () => {
  const m = new Minute(3);
  m.add("old-1", 0); m.add("old-2", 0); m.add("live", 50_000); m.add("live", 59_000);
  assert.equal(m.add("new", 61_000), 1);          // past the cap: the two expired keys go
  assert.equal(m.count("live", 61_000), 2); assert.equal(m.at.size, 2);
});

// ---- slice C: the nightly lists ----
function lists(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bandpass-lists-")); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(path.join(dir, "recs")); fs.mkdirSync(path.join(dir, "scenes"));
  return dir;
}

test("a fan reads their own list and scene scores, as the nightly wrote them, and nobody else's", async (t) => {
  const dir = lists(t); const { call, state } = await serve(t, { dataDir: dir });
  const a = state.addFan("a", 42); const b = state.addFan("b", 43);
  const recs = '{"built_at":1795032030240,"items":[{"album_id":7,"band_id":9,"score":1.5,"reasons":["x"]}]}';
  fs.writeFileSync(path.join(dir, "recs", "42.json"), recs); fs.writeFileSync(path.join(dir, "scenes", "42.json"), '{"built_at":1,"ids":[7],"pct":[0.5]}');
  const r = await call("GET", "/recs", undefined, a);
  assert.equal(r.status, 200); assert.equal(await r.text(), recs); assert.match(r.headers.get("content-type"), /^application\/json/); assert.ok(r.headers.get("etag"));
  assert.equal((await call("GET", "/scenes", undefined, a)).status, 200);
  const none = await call("GET", "/recs?fan=42&fanId=42", undefined, b);
  assert.equal(none.status, 404); assert.deepEqual(await none.json(), { error: "no list yet" });
  assert.equal((await call("GET", "/scenes", undefined, b)).status, 404);
  assert.equal((await call("GET", "/recs", undefined, KEY)).status, 401); assert.equal((await call("GET", "/recs", undefined, null)).status, 401);
});

test("an unchanged list answers 304 to the tag it was given, and 200 again once the nightly rewrites it", async (t) => {
  const dir = lists(t); const { call, state } = await serve(t, { dataDir: dir }); const a = state.addFan("a", 42);
  const file = path.join(dir, "recs", "42.json"); fs.writeFileSync(file, '{"built_at":1,"items":[]}');
  const tag = (await call("GET", "/recs", undefined, a)).headers.get("etag");
  const same = await call("GET", "/recs", undefined, a, { "If-None-Match": tag });
  assert.equal(same.status, 304); assert.equal(await same.text(), "");
  fs.writeFileSync(file, '{"built_at":2,"items":[],"more":true}');
  const fresh = await call("GET", "/recs", undefined, a, { "If-None-Match": tag });
  assert.equal(fresh.status, 200); assert.notEqual(fresh.headers.get("etag"), tag);
});

test("a server with no data folder has no lists, and says so the same way", async (t) => {
  const { call, state } = await serve(t); const a = state.addFan("a", 42);
  assert.equal((await call("GET", "/recs", undefined, a)).status, 404);
});

test("the listed fans are for the upload key alone, as ids", async (t) => {
  const { call, state } = await serve(t); const a = state.addFan("secret-name", 42); state.addFan("other", 7);
  const r = await call("GET", "/crawl/fans");
  assert.equal(r.status, 200); assert.deepEqual(await r.json(), [7, 42]);
  assert.equal((await call("GET", "/crawl/fans", undefined, a)).status, 401);
});

test("the status carries the nightly's last runs when there is a nightly", async (t) => {
  const runs = [{ name: "nightly", startedAt: 5, ms: 7, outcome: "ok" }];
  const { call } = await serve(t, { jobs: { runs: () => runs } });
  assert.deepEqual(await (await call("GET", "/crawl/status")).json(), { maxId: 0, count: 0, jobs: runs });
});

test("a list is read at most thirty times a minute per fan, and every answer says not to sniff its type", async (t) => {
  const dir = lists(t); const { call, state, clock } = await serve(t, { dataDir: dir }); const a = state.addFan("a", 42); const b = state.addFan("b", 43);
  fs.writeFileSync(path.join(dir, "recs", "42.json"), "{}"); fs.writeFileSync(path.join(dir, "recs", "43.json"), "{}");
  for (let i = 0; i < 30; i++) assert.equal((await call("GET", "/recs", undefined, a)).status, 200);
  assert.equal((await call("GET", "/recs", undefined, a)).status, 429);
  const other = await call("GET", "/recs", undefined, b); assert.equal(other.status, 200); assert.equal(other.headers.get("x-content-type-options"), "nosniff");
  assert.equal((await call("GET", "/health", undefined, null)).headers.get("x-content-type-options"), "nosniff");
  clock.now += 61_000; assert.equal((await call("GET", "/recs", undefined, a)).status, 200);
});

test("a link in the lists folder is not followed", async (t) => {
  const dir = lists(t); const { call, state } = await serve(t, { dataDir: dir }); const a = state.addFan("a", 42);
  fs.writeFileSync(path.join(dir, "secret.db"), "token hashes"); fs.symlinkSync(path.join(dir, "secret.db"), path.join(dir, "recs", "42.json"));
  const r = await call("GET", "/recs", undefined, a);
  assert.equal(r.status, 404); assert.ok(!(await r.text()).includes("token hashes"));
});

// ---- slice D: Not for me, listens, playlists ----
test("the slice D routes take the fan from the token, and the upload key opens none of them", async (t) => {
  const { call, state } = await serve(t); const a = state.addFan("a", 1); const b = state.addFan("b", 2);
  const neg = await call("POST", "/sync/negatives", { fanId: 2, add: [["item", "a10"]], remove: [] }, a);
  assert.equal(neg.status, 200); assert.deepEqual((await neg.json()).set, [["item", "a10"]]);
  assert.deepEqual((await (await call("POST", "/sync/negatives", { add: [], remove: [] }, b)).json()).set, []);
  assert.deepEqual(await (await call("POST", "/sync/listens", { rows: [["a10", 5, 30, "ended", "feed"]] }, a)).json(), { stored: 1 });
  assert.deepEqual(await (await call("POST", "/sync/actions", { rows: [["a10", "cart", 5, "web"]] }, a)).json(), { stored: 1 });
  const pl = await call("POST", "/sync/playlists", { since: 0, playlists: [{ id: "p1", name: "Road trip", createdAt: 1, lastAddedAt: 1, rank: null, deleted: false }], tracks: [] }, a);
  assert.equal(pl.status, 200);
  assert.deepEqual((await (await call("POST", "/sync/playlists", { since: 0, playlists: [], tracks: [] }, b)).json()).playlists, []);
  for (const path of ["/sync/negatives", "/sync/listens", "/sync/actions", "/sync/playlists"]) {
    assert.equal((await call("POST", path, {}, KEY)).status, 401);
    assert.equal((await call("POST", path, {}, a)).status, 400);
    assert.equal((await call("GET", path, undefined, a)).status, 405);
  }
});

test("a playlist's name, its tracks' titles and what was played never reach a log line", async (t) => {
  const { call, state, lines } = await serve(t); const a = state.addFan("a", 1);
  await call("POST", "/sync/playlists", { since: 0, playlists: [{ id: "p1", name: "SECRETNAME", createdAt: 1, lastAddedAt: 1, rank: null, deleted: false }],
    tracks: [{ playlistId: "p1", trackId: 7, bandId: 9, type: "t", tralbumId: 7, title: "SECRETTITLE", artist: "SECRETARTIST", album: "SECRETALBUM", artId: 5, position: 0, addedAt: 1, removed: false }] }, a);
  await call("POST", "/sync/listens", { rows: [["a987654", 5, 30, "ended", "feed"]] }, a);
  await call("POST", "/sync/negatives", { add: [["item", "a123456"]], remove: [] }, a);
  await call("POST", "/sync/playlists", { since: 0, playlists: [{ id: "p2", name: 5 }], tracks: [] }, a);
  assert.match(lines[0], /^POST \/sync\/playlists 200 \d+ms fan=1 in=2 out=0$/);
  assert.match(lines[1], /^POST \/sync\/listens 200 \d+ms fan=1 in=1 stored=1$/);
  assert.match(lines[2], /^POST \/sync\/negatives 200 \d+ms fan=1 in=1 set=1$/);
  for (const l of lines) for (const word of ["SECRET", "a987654", "a123456", "feed"]) assert.ok(!l.includes(word), l);
});

test("GET /night gives the operator the last night's report and a line a night before it; nobody else, and nothing when there is none", async (t) => {
  const dir = lists(t); const { call, state, lines } = await serve(t, { dataDir: dir }); const fan = state.addFan("a", 42);
  assert.deepEqual(await (await call("GET", "/night")).json(), { latest: null, running: null, history: [], late: true });
  fs.mkdirSync(path.join(dir, "night"));
  fs.writeFileSync(path.join(dir, "night", "latest.json"), JSON.stringify({ v: 1, outcome: "ok", seconds: 3461, steps: [{ name: "build", seconds: 700, code: 0 }] }));
  fs.writeFileSync(path.join(dir, "night", "history.jsonl"), Array.from({ length: 70 }, (_, i) => JSON.stringify({ finished_at: i, outcome: "ok" })).join("\n") + "\nnot json\n");
  const r = await call("GET", "/night"); assert.equal(r.status, 200);
  const body = await r.json();
  assert.equal(body.latest.steps[0].name, "build");
  assert.equal(body.history.length, 60); assert.equal(body.history.at(-1).finished_at, 69);      // the newest sixty; a broken line is skipped
  assert.equal((await call("GET", "/night", undefined, fan)).status, 401);                        // a fan's token is not the operator's key
  assert.equal((await call("GET", "/night", undefined, null)).status, 401);
  assert.ok(lines.some((l) => /^GET \/night 200 /.test(l)));
});

test("GET /night carries what the copy in the bucket says of itself, and no such line when no bucket is set (022 AC-6)", async (t) => {
  const copy = { lastId: 1_999, at: 5, behind: 0, old: false, stopped: null, failures: 0, waiting: null };
  const { call } = await serve(t, { dataDir: lists(t), seal: { state: () => copy } });
  assert.deepEqual((await (await call("GET", "/night")).json()).copy, copy);
  assert.equal("copy" in await (await (await serve(t, { dataDir: lists(t) })).call("GET", "/night")).json(), false);
  const broken = await serve(t, { dataDir: lists(t), seal: { state: () => { throw new Error("x"); } } });
  const r = await broken.call("GET", "/night"); assert.equal(r.status, 200); assert.equal((await r.json()).copy, null, "its failure is not the page's");
});

test("GET /night carries the standing check, and the status the figure the Mac holds its ledger against (022 AC-33)", async (t) => {
  const seal = { state: () => ({ lastId: 1_999 }) }, scrub = { state: () => ({ checked: 2, of: 2, oldest: 5, bad: [], failures: 0 }), figure: () => ({ through: 1, rollups: "r" }) };
  const { call } = await serve(t, { dataDir: lists(t), seal, scrub }); assert.deepEqual((await (await call("GET", "/night")).json()).copy, { lastId: 1_999, scrub: scrub.state() });
  assert.deepEqual((await (await call("GET", "/crawl/status")).json()).check, { through: 1, rollups: "r" });
  assert.equal("check" in await (await (await serve(t, {})).call("GET", "/crawl/status")).json(), false);
  const broken = await serve(t, { dataDir: lists(t), seal, scrub: { state: () => { throw new Error("x"); }, figure: () => { throw new Error("x"); } } }); assert.equal((await broken.call("GET", "/night")).status, 200); assert.equal((await broken.call("GET", "/crawl/status")).status, 200);
});

test("GET /night carries the runs on the jobs' side apart, so the server's own night reads as it did (022 B9)", async (t) => {
  const dir = lists(t); fs.mkdirSync(path.join(dir, "night")); fs.writeFileSync(path.join(dir, "night", "latest.json"), JSON.stringify({ started_at: 9, outcome: "ok" })); fs.writeFileSync(path.join(dir, "night", "history.jsonl"), '{"finished_at":1}\n');
  const page = { running: { run: "n-1", started_at: 99, steps: [] }, latest: null, history: [{ where: "modal", finished_at: 2 }], compared: [], taken: {} };
  const body = await (await (await serve(t, { dataDir: dir, take: { page: () => page } })).call("GET", "/night")).json();
  assert.deepEqual(body.modal, page); assert.equal(body.running, null); assert.deepEqual(body.history, [{ finished_at: 1 }]);
  assert.equal("modal" in await (await (await serve(t, { dataDir: dir })).call("GET", "/night")).json(), false);
  const broken = await serve(t, { dataDir: dir, take: { page: () => { throw new Error("x"); } } }); const r = await broken.call("GET", "/night"); assert.equal(r.status, 200); assert.equal((await r.json()).modal, null);
});

test("GET /night says a night is running, with the steps it has done and the one it is on; one that stopped without a report says so (2026-11-20)", async (t) => {
  const dir = lists(t); const { call } = await serve(t, { dataDir: dir }); const n = path.join(dir, "night"); fs.mkdirSync(n);
  const now = Date.now();
  fs.writeFileSync(path.join(n, "latest.json"), JSON.stringify({ v: 1, outcome: "ok", started_at: now - 86_400_000, steps: [] }));
  fs.writeFileSync(path.join(n, "steps.jsonl"), [{ started_at: now - 600_000 }, { name: "build", seconds: 500, code: 0 }].map((r) => JSON.stringify(r)).join("\n") + "\n");
  fs.writeFileSync(path.join(n, "current.json"), JSON.stringify({ step: "predict", since: now - 100_000 }));
  let body = await (await call("GET", "/night")).json();
  assert.deepEqual(body.running, { started_at: now - 600_000, steps: [{ name: "build", seconds: 500, code: 0 }], current: { step: "predict", since: now - 100_000 } });
  // Seven hours on (past the scheduler's six-hour limit) with no report: it stopped, a deploy or the memory cap.
  fs.writeFileSync(path.join(n, "steps.jsonl"), JSON.stringify({ started_at: now - 7 * 3_600_000 }) + "\n");
  body = await (await call("GET", "/night")).json();
  assert.equal(body.running.abandoned, true);
  // The report written after it: nothing is running.
  fs.writeFileSync(path.join(n, "latest.json"), JSON.stringify({ v: 1, outcome: "ok", started_at: now - 7 * 3_600_000, steps: [] }));
  fs.rmSync(path.join(n, "current.json"));
  body = await (await call("GET", "/night")).json();
  assert.equal(body.running, null);
});

// ---- slice E: the release download (AC-35) ----
test("GET /dataset/latest streams the newest release whole as one archive, to the upload key alone", async (t) => {
  const dir = lists(t); const { call, state } = await serve(t, { dataDir: dir }); const a = state.addFan("a", 42);
  assert.equal((await call("GET", "/dataset/latest")).status, 404);
  for (const v of ["v2", "v10", "v11.tmp", "v12", "frozen"]) {
    fs.mkdirSync(path.join(dir, "dataset", v, "tables"), { recursive: true });
    fs.writeFileSync(path.join(dir, "dataset", v, "tables", "t.parquet"), `rows of ${v}`);
    if (v !== "v12") fs.writeFileSync(path.join(dir, "dataset", v, "manifest.json"), JSON.stringify({ version: v }));   // v12 is half written: no manifest yet
  }
  assert.equal((await call("GET", "/dataset/latest", undefined, a)).status, 401);
  assert.equal((await call("GET", "/dataset/latest", undefined, null)).status, 401);
  const r = await call("GET", "/dataset/latest");
  assert.equal(r.status, 200); assert.equal(r.headers.get("content-type"), "application/x-tar");
  const out = fs.mkdtempSync(path.join(os.tmpdir(), "bandpass-release-")); t.after(() => fs.rmSync(out, { recursive: true, force: true }));
  execFileSync("tar", ["-xf", "-", "-C", out], { input: Buffer.from(await r.arrayBuffer()) });
  assert.deepEqual(fs.readdirSync(out), ["v10"]);
  assert.equal(fs.readFileSync(path.join(out, "v10", "tables", "t.parquet"), "utf8"), "rows of v10");
  assert.equal(JSON.parse(fs.readFileSync(path.join(out, "v10", "manifest.json"), "utf8")).version, "v10");
});

test("one release is sent at a time: a second caller is told to wait, and the next one after it ends is served", async (t) => {
  const dir = lists(t); const { call } = await serve(t, { dataDir: dir });
  fs.mkdirSync(path.join(dir, "dataset", "v1", "tables"), { recursive: true });
  fs.writeFileSync(path.join(dir, "dataset", "v1", "manifest.json"), "{}");
  fs.writeFileSync(path.join(dir, "dataset", "v1", "tables", "big.parquet"), Buffer.alloc(64 * 1024 * 1024));   // more than a socket holds unread
  const first = await call("GET", "/dataset/latest");
  assert.equal(first.status, 200);
  assert.equal((await call("GET", "/dataset/latest")).status, 429);
  assert.ok((await first.arrayBuffer()).byteLength > 64 * 1024 * 1024);
  await new Promise((r) => setTimeout(r, 50));
  const again = await call("GET", "/dataset/latest"); assert.equal(again.status, 200); await again.arrayBuffer();
});

// ---- slice C: serve ----
test("in serve the release route says it has moved; otherwise it is as it was (022 AC-26)", async (t) => {
  assert.equal((await (await serve(t, { dataDir: lists(t), mode: "serve" })).call("GET", "/dataset/latest")).status, 410);
  assert.equal((await (await serve(t, { dataDir: lists(t), mode: "shadow" })).call("GET", "/dataset/latest")).status, 404);
});

test("in serve the page's night is the jobs' run: its report, its progress, one history, and late past 26 hours (022 C6)", async (t) => {
  const dir = lists(t); fs.mkdirSync(path.join(dir, "night")); const now = Date.now();
  fs.writeFileSync(path.join(dir, "night", "latest.json"), JSON.stringify({ started_at: 1, finished_at: now - 40 * 3_600_000, outcome: "ok" })); fs.writeFileSync(path.join(dir, "night", "history.jsonl"), `{"finished_at":${now - 40 * 3_600_000},"outcome":"ok"}\n`);
  const page = { running: { run: "n-1", started_at: now - 60_000, steps: [] }, latest: { finished_at: now - 30 * 3_600_000, outcome: "ok", run: "n-0" }, history: [{ where: "modal", kind: "night", finished_at: now - 30 * 3_600_000, outcome: "ok" }, { where: "modal", kind: "train", finished_at: now - 3_600_000, outcome: "ok" }], compared: [], taken: {} };
  const take = { page: () => page };
  const body = await (await (await serve(t, { dataDir: dir, mode: "serve", take })).call("GET", "/night")).json();
  assert.deepEqual([body.latest.run, body.running.run, body.history.length, body.late], ["n-0", "n-1", 3, true], "a training an hour ago is not a night");
  page.latest.finished_at = now - 3_600_000; page.history[0].finished_at = now - 3_600_000; assert.equal((await (await (await serve(t, { dataDir: dir, mode: "serve", take })).call("GET", "/night")).json()).late, false);
  const own = await (await (await serve(t, { dataDir: dir, mode: "shadow", take })).call("GET", "/night")).json(); assert.deepEqual([own.latest.started_at, own.running, own.late], [1, null, true], "the server's own night, as it was");
  const st = { jobRuns: () => [{ name: "nightly", startedAt: 5, ms: 6, outcome: "ok" }] };
  assert.deepEqual((await (await (await serve(t, { dataDir: dir, mode: "serve", take, jobRuns: st.jobRuns })).call("GET", "/crawl/status")).json()).jobs, st.jobRuns());
});
