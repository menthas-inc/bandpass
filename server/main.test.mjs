// The server's routes (spec 006 slice A): the upload, its own key, and nothing that changes a stored answer.
// Run: node --test "server/**/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import net from "node:net";
import { DatabaseSync } from "node:sqlite";
import { Archive } from "./archive.mjs";
import { createApp, ROUTES } from "./main.mjs";
import { row } from "./fixtures.mjs";

const KEY = "k".repeat(43);
async function serve(t, o = {}) {
  const archive = o.archive ?? new Archive(new DatabaseSync(":memory:")); const lines = [];
  const server = http.createServer(createApp({ archive, uploadKey: KEY, log: (l) => lines.push(l) }));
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
  return { archive, lines, call, raw };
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
  assert.throws(() => createApp({ archive, uploadKey: "" }), /upload key/);
  assert.throws(() => createApp({ archive, uploadKey: "short" }), /upload key/);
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
