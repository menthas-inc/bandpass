// The bucket's client (spec 022): Signature V4, one fixed host, no redirect, sizes capped, and no credential in any error.
// Run: node --test "server/**/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { inspect } from "node:util";
import { Bucket, signature, fromEnv } from "./bucket.mjs";

const hex = (b) => createHash("sha256").update(b).digest("hex");

// Made by curl 8.5 (`curl --aws-sigv4 aws:amz:auto:s3 --user placeholder-id:placeholder-value`, 2026-11-24): another hand's signer, over placeholder credentials.
const CURL = { id: "placeholder-id", pass: "placeholder-value", region: "auto", at: new Date("2026-11-25T04:09:15Z") };
const signed = (o, sha) => signature({ ...CURL, ...o, headers: { host: "127.0.0.1:18099", "x-amz-content-sha256": sha, "x-amz-date": "20261125T040915Z" }, payload: sha }).value;

test("the signature is the one curl makes for a get, a list and a put", () => {
  assert.equal(signed({ method: "GET", path: "/b/v1/c000001.json", query: {} }, hex("")), "e415a32d3df908ca94fe458fde9b9e0a13f9b0702bf0235c42ba043f021f3906");
  assert.equal(signed({ method: "GET", path: "/b", query: { prefix: "v1/", "list-type": "2", "max-keys": "1000" } }, hex("")), "c5a783e1ae13a28934bd60ade2411ab76c864173b188f664743ee1a0e9090822");
  assert.equal(signed({ method: "PUT", path: "/b/v1/c000001.db", query: {} }, hex("hello")), "3a09d3326a9c76ab2b6320504e9f5133a14039ef695555fa2a71a99def729983");
});

/** A small S3: what the client sent, and objects that answer as R2 does (a locked key answers 409 before its condition is read, seen 2026-11-25). `answer` may take over a request. */
async function s3(t, answer = () => false, { locked = null } = {}) {
  const objects = new Map(); const seen = [];
  const srv = http.createServer((req, res) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      const url = new URL(req.url, "http://x"); const key = decodeURIComponent(url.pathname.split("/").slice(2).join("/")); const body = Buffer.concat(chunks);
      seen.push({ method: req.method, key, headers: req.headers, query: Object.fromEntries(url.searchParams), body });
      if (answer(req, res, key)) return;
      if (req.method === "PUT") {
        if (locked && key.startsWith(locked) && objects.has(key)) return res.writeHead(409).end("<Code>ObjectLockedByBucketPolicy</Code>");
        if (req.headers["if-none-match"] === "*" && objects.has(key)) return res.writeHead(412).end();
        if (req.headers["x-amz-content-sha256"] !== hex(body)) return res.writeHead(400).end("<Code>XAmzContentSHA256Mismatch</Code>");
        objects.set(key, body); return res.writeHead(200).end();
      }
      if (req.method === "DELETE") { objects.delete(key); return res.writeHead(204).end(); }
      if (url.searchParams.get("list-type") === "2") {
        const keys = [...objects.keys()].filter((k) => k.startsWith(url.searchParams.get("prefix") ?? "")).sort();
        const start = Number(url.searchParams.get("continuation-token") ?? 0); const some = keys.slice(start, start + 2); const more = start + 2 < keys.length;
        return res.writeHead(200).end(`<ListBucketResult><IsTruncated>${more}</IsTruncated>${some.map((k) => `<Contents><Key>${k}</Key><Size>${objects.get(k).length}</Size></Contents>`).join("")}${more ? `<NextContinuationToken>${start + 2}</NextContinuationToken>` : ""}</ListBucketResult>`);
      }
      if (!objects.has(key)) return res.writeHead(404).end("<Code>NoSuchKey</Code>");
      res.writeHead(200, { "content-length": objects.get(key).length }).end(req.method === "HEAD" ? undefined : objects.get(key));
    });
  });
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  t.after(() => { srv.closeAllConnections(); srv.close(); });
  const endpoint = `http://127.0.0.1:${srv.address().port}`;
  return { objects, seen, endpoint, bucket: new Bucket({ endpoint, bucket: "b", id: "the-id", pass: "the-pass-itself", idleMs: 300 }) };
}
const tmp = (t) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), "bucket-")); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };

test("puts, reads, lists across pages, deletes; a key that is not there is null", async (t) => {
  const { bucket, objects, seen } = await s3(t);
  for (const k of ["v1/a.json", "v1/b.json", "v1/c.json", "w/d"]) assert.deepEqual(await bucket.put(k, Buffer.from(k)), { created: true });
  assert.equal((await bucket.get("v1/b.json")).toString(), "v1/b.json");
  assert.equal(await bucket.get("v1/none.json"), null);
  assert.deepEqual(await bucket.list("v1/"), [{ key: "v1/a.json", size: 9 }, { key: "v1/b.json", size: 9 }, { key: "v1/c.json", size: 9 }]);
  await bucket.del("w/d"); assert.equal(objects.has("w/d"), false);
  assert.deepEqual(await bucket.head("v1/a.json"), { size: 9 }); assert.equal(await bucket.head("v1/none"), null);
  assert.match(seen[0].headers.authorization, /^AWS4-HMAC-SHA256 Credential=the-id\/\d{8}\/auto\/s3\/aws4_request, SignedHeaders=host;x-amz-content-sha256;x-amz-date, Signature=[0-9a-f]{64}$/);
});

test("a file goes up and comes down whole, with its checksum, and never in part", async (t) => {
  const { bucket } = await s3(t); const dir = tmp(t);
  const from = path.join(dir, "from"), to = path.join(dir, "to"); const bytes = Buffer.alloc(300_000, 7); fs.writeFileSync(from, bytes);
  assert.deepEqual(await bucket.put("v1/f.db", { file: from }), { created: true });
  assert.deepEqual(await bucket.get("v1/f.db", { to }), { size: 300_000, sha256: hex(bytes) });
  assert.ok(fs.readFileSync(to).equals(bytes));
  assert.deepEqual(fs.readdirSync(dir).sort(), ["from", "to"]);
});

test("once: an object that is there is left as it is, and said", async (t) => {
  const { bucket, objects } = await s3(t);
  assert.deepEqual(await bucket.put("v1/a", Buffer.from("one"), { once: true }), { created: true });
  assert.deepEqual(await bucket.put("v1/a", Buffer.from("two"), { once: true }), { created: false });
  assert.equal(objects.get("v1/a").toString(), "one");
});

test("once, under the lock: the bucket's 409 over an object that is there says it is there", async (t) => {
  const { bucket, objects } = await s3(t, undefined, { locked: "v1/" });
  assert.deepEqual(await bucket.put("v1/a", Buffer.from("one"), { once: true }), { created: true });
  assert.deepEqual(await bucket.put("v1/a", Buffer.from("two"), { once: true }), { created: false });
  await assert.rejects(bucket.put("v1/a", Buffer.from("two")), /^Error: bucket: PUT v1\/a: 409$/);   // the lock's own refusal, what its proof reads
  assert.equal(objects.get("v1/a").toString(), "one");
});

test("once: a 409 with nothing there is a failure, not an object", async (t) => {
  const { bucket } = await s3(t, (req, res) => req.method === "PUT" && !!res.writeHead(409).end("<Code>ConditionalRequestConflict</Code>"));
  await assert.rejects(bucket.put("v1/a", Buffer.from("one"), { once: true }), /^Error: bucket: PUT v1\/a: 409$/);
});

test("every header that changes what a request does is signed, write-once among them", async (t) => {
  const { bucket, seen } = await s3(t); await bucket.put("v1/a", Buffer.from("one"), { once: true });
  assert.match(seen[0].headers.authorization, /SignedHeaders=host;if-none-match;x-amz-content-sha256;x-amz-date,/);
});

test("a list that never ends, or repeats its page, is given up", async (t) => {
  const page = (n) => `<ListBucketResult><IsTruncated>true</IsTruncated><Contents><Key>v1/a</Key><Size>1</Size></Contents><NextContinuationToken>${n}</NextContinuationToken></ListBucketResult>`;
  const same = await s3(t, (req, res) => { res.writeHead(200).end(page("same")); return true; });
  await assert.rejects(same.bucket.list("v1/"), /bucket: LIST v1\/: does not end/); assert.ok(same.seen.length <= 3, `${same.seen.length} pages`);
  let n = 0; const long = await s3(t, (req, res) => { res.writeHead(200).end(page(++n)); return true; });
  await assert.rejects(long.bucket.list("v1/", { pages: 20 }), /does not end/); assert.equal(long.seen.length, 20);
});

test("an answer past the cap is refused and nothing of it is kept, whether or not its length was announced", async (t) => {
  const announced = await s3(t); const dir = tmp(t); await announced.bucket.put("big", Buffer.alloc(5_000));
  await assert.rejects(announced.bucket.get("big", { max: 1_000 }), /larger than 1000 bytes/);
  await assert.rejects(announced.bucket.get("big", { max: 1_000, to: path.join(dir, "x") }), /larger than 1000 bytes/);
  const streamed = await s3(t, (req, res) => { if (req.method !== "GET") return false; res.writeHead(200); res.write(Buffer.alloc(800)); res.end(Buffer.alloc(800)); return true; });
  await assert.rejects(streamed.bucket.get("k", { max: 1_000, to: path.join(dir, "y") }), /larger than 1000 bytes/);
  assert.deepEqual(fs.readdirSync(dir), []);
});

test("a redirect is not followed, even to a host that would answer", async (t) => {
  const other = await s3(t); await other.bucket.put("k", Buffer.from("elsewhere")); const asked = other.seen.length;
  const moved = await s3(t, (req, res) => { res.writeHead(307, { location: `${other.endpoint}/b/k` }).end(); return true; });
  await assert.rejects(moved.bucket.get("k"), (e) => /^bucket: GET k: /.test(e.message));
  assert.equal(other.seen.length, asked);
});

test("an answer that stops moving is hung up on; one that is slow and moving is read to its end; a host that is not there is named by its code alone", async (t) => {
  const stuck = await s3(t, (req, res) => { res.writeHead(200); res.write("a"); return true; });
  await assert.rejects(stuck.bucket.get("k"), /^Error: bucket: GET k: /);
  const slow = await s3(t, (req, res) => { res.writeHead(200); let n = 0; const go = setInterval(() => { res.write("a"); if (++n === 8) { clearInterval(go); res.end(); } }, 100); return true; });
  assert.equal((await slow.bucket.get("k")).toString(), "aaaaaaaa");
  const gone = http.createServer(); await new Promise((r) => gone.listen(0, "127.0.0.1", r)); const port = gone.address().port; await new Promise((r) => gone.close(r));
  await assert.rejects(new Bucket({ endpoint: `http://127.0.0.1:${port}`, bucket: "b", id: "the-id", pass: "p" }).get("k"), (e) => e.message === "bucket: GET k: ECONNREFUSED");
});

test("an error names the call, the key and the status, and no credential", async (t) => {
  const { bucket } = await s3(t, (req, res) => { res.writeHead(403).end(`<Code>AccessDenied</Code> ${req.headers.authorization}`); return true; });
  for (const call of [() => bucket.get("v1/a"), () => bucket.put("v1/a", Buffer.from("x")), () => bucket.del("v1/a"), () => bucket.list("v1/"), () => bucket.head("v1/a")])
    await assert.rejects(call(), (e) => /^bucket: [A-Z]+ v1\/a?: 403$/.test(e.message) && !/pass-itself|the-id|Signature/.test(`${e.message}${e.stack}${JSON.stringify(e)}${e.cause ?? ""}`));
});

test("a key is letters, digits and . _ - /, never a path that climbs", async (t) => {
  const { bucket, seen } = await s3(t);
  for (const k of ["../x", "a/../b", "/a", "a//b", "a b", "a?b", "", "x".repeat(300)]) await assert.rejects(async () => bucket.get(k), /not a key/);
  assert.equal(seen.length, 0);
});

test("the settings: https or this machine only, all of them or none, and the pass never shows", () => {
  const env = { BANDPASS_R2_ENDPOINT: "https://acct.r2.cloudflarestorage.com", BANDPASS_R2_ID: "i", BANDPASS_R2_PASS: "hidden-value" };
  assert.ok(fromEnv(env, "bandpass-archive") instanceof Bucket);
  assert.equal(fromEnv({}, "bandpass-archive"), null);
  for (const k of Object.keys(env)) assert.equal(fromEnv({ ...env, [k]: undefined }, "bandpass-archive"), null, k);
  for (const bad of ["http://acct.r2.cloudflarestorage.com", "https://x.test/path", "not a url"]) assert.throws(() => fromEnv({ ...env, BANDPASS_R2_ENDPOINT: bad }, "b"), /https/);
  const shown = fromEnv({ ...env, BANDPASS_R2_ID: "hidden-id" }, "b");
  assert.doesNotMatch(`${JSON.stringify(shown)}${String(Object.values(shown))}${inspect(shown, { depth: 9, showHidden: true })}`, /hidden-/);
});
