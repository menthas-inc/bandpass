// The bucket's client (spec 022): Cloudflare R2 over its S3 API, with Signature V4 on `fetch` and no dependency. One configured
// host over https, no redirect followed, answers capped, and an error that names the call, the key and the status and never a
// header. Also a command, so the jobs use this client and no other:
//   node server/bucket.mjs <bucket> get <key> <file> | put <file> <key> | list <prefix> | sync <prefix> <dir>
import fs from "node:fs";
import path from "node:path";
import { createHash, createHmac } from "node:crypto";
import { pathToFileURL } from "node:url";

const MB = 1024 * 1024;
const KEY = /^(?!.*(?:^|\/)\.\.?(?:\/|$))(?!.*\/\/)[A-Za-z0-9._-][A-Za-z0-9._/-]{0,254}$/;
const EMPTY = createHash("sha256").digest("hex");
const hmac = (k, s) => createHmac("sha256", k).update(s).digest();
/** RFC 3986, as S3 signs it: everything but the unreserved characters. */
const enc = (s) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

/** Signature V4 for S3: `{ value, authorization, query }`. Pure: `at` is the time it is made at. */
export function signature({ id, pass, region, at, method, path: p, query, headers, payload }) {
  const stamp = at.toISOString().replace(/[-:]|\.\d{3}/g, ""); const day = stamp.slice(0, 8); const scope = `${day}/${region}/s3/aws4_request`;
  const q = Object.keys(query).sort().map((k) => `${enc(k)}=${enc(query[k])}`).join("&");
  const names = Object.keys(headers).sort();   // lower-case names
  const request = [method, p.split("/").map(enc).join("/"), q, ...names.map((n) => `${n}:${String(headers[n]).trim()}`), "", names.join(";"), payload].join("\n");
  const toSign = ["AWS4-HMAC-SHA256", stamp, scope, createHash("sha256").update(request).digest("hex")].join("\n");
  const value = hmac(["s3", "aws4_request"].reduce(hmac, hmac(hmac(`AWS4${pass}`, day), region)), toSign).toString("hex");
  return { value, query: q, authorization: `AWS4-HMAC-SHA256 Credential=${id}/${scope}, SignedHeaders=${names.join(";")}, Signature=${value}` };
}

export class Bucket {
  #id; #pass;
  constructor({ endpoint, bucket, id, pass, region = "auto", idleMs = 60_000, now = Date.now }) {
    const u = URL.canParse(endpoint) ? new URL(endpoint) : null;
    const local = u && ["127.0.0.1", "localhost"].includes(u.hostname);
    if (!u || (u.protocol !== "https:" && !local) || u.pathname !== "/" || u.search) throw new Error("the bucket's endpoint must be an https origin");
    Object.assign(this, { origin: u.origin, host: u.host, bucket, region, idleMs, now }); this.#id = id; this.#pass = pass;
  }

  /** One request; its answer, with a clock that hangs up when nothing moves. `said` is how an error names it. */
  async #call(method, key, { query = {}, body, payload = EMPTY, headers = {}, said = method, take }) {
    if (key !== null && !KEY.test(key)) throw new Error("bucket: not a key");
    const fail = (why) => new Error(`bucket: ${said} ${key ?? query.prefix}: ${why}`);
    const p = key === null ? `/${this.bucket}` : `/${this.bucket}/${key}`; const at = new Date(this.now());
    const base = { host: this.host, "x-amz-content-sha256": payload, "x-amz-date": at.toISOString().replace(/[-:]|\.\d{3}/g, ""), ...headers };
    const s = signature({ id: this.#id, pass: this.#pass, region: this.region, at, method, path: p, query, headers: base, payload });
    const stop = new AbortController(); let timer; const alive = (ms = this.idleMs) => { clearTimeout(timer); timer = setTimeout(() => stop.abort(), ms); };
    // Sending a large body is progress nothing here sees: its clock allows a megabyte a second over the idle time.
    alive(this.idleMs + (body ? (body.size ?? body.length) / MB * 1_000 : 0));
    try {
      const sent = { ...base, Authorization: s.authorization }; delete sent.host;   // fetch sets it, from the same origin
      const r = await fetch(`${this.origin}${p}${s.query ? `?${s.query}` : ""}`, { method, redirect: "error", signal: stop.signal, body, headers: sent });
      alive();
      return await take(r, alive, fail);
    } catch (e) {
      if (e?.message?.startsWith("bucket: ")) throw e;
      // The cause can hold the request it failed on, so only its name travels.
      throw fail(String(e?.cause?.code ?? e?.cause?.name ?? e?.name ?? "error").slice(0, 40));
    } finally { clearTimeout(timer); stop.abort(); }
  }
  static async *#read(r, alive, fail, max) {
    let size = 0;
    if (Number(r.headers.get("content-length") ?? 0) > max) throw fail(`larger than ${max} bytes`);
    for await (const c of r.body) { alive(); if ((size += c.length) > max) throw fail(`larger than ${max} bytes`); yield c; }
  }
  static #status = (r, fail, ok = [200]) => { if (!ok.includes(r.status)) throw fail(r.status); };

  /** The object, or null: a Buffer, or with `to` a file written whole (`{ size, sha256 }`). Past `max` bytes it is refused. */
  get(key, { to = null, max = 64 * MB } = {}) {
    return this.#call("GET", key, { take: async (r, alive, fail) => {
      if (r.status === 404) return null;
      Bucket.#status(r, fail);
      const part = to && `${to}.part`; const out = part ? fs.openSync(part, "w") : null; const chunks = []; const h = createHash("sha256"); let size = 0;
      try {
        for await (const c of Bucket.#read(r, alive, fail, max)) { size += c.length; h.update(c); if (out !== null) fs.writeSync(out, c); else chunks.push(c); }
      } catch (e) { if (out !== null) { fs.closeSync(out); fs.rmSync(part, { force: true }); } throw e; }
      if (out === null) return Buffer.concat(chunks);
      fs.fsyncSync(out); fs.closeSync(out); fs.renameSync(part, to);
      return { size, sha256: h.digest("hex") };
    } });
  }

  /** A Buffer, or `{ file }`. With `once`, an object already there stays as it is: `{ created: false }`. */
  async put(key, from, { once = false } = {}) {
    const body = Buffer.isBuffer(from) ? from : await fs.openAsBlob(from.file);
    const h = createHash("sha256");
    if (Buffer.isBuffer(from)) h.update(from); else for await (const c of fs.createReadStream(from.file)) h.update(c);
    return this.#call("PUT", key, { body, payload: h.digest("hex"), headers: once ? { "if-none-match": "*" } : {}, take: async (r, _, fail) => {
      // R2 reads its lock before the condition, so a locked object answers 409 where an open one answers 412; a 409 can also be
      // two writers at once, so what is there decides.
      if (once && (r.status === 412 || (r.status === 409 && await this.head(key)))) return { created: false };
      Bucket.#status(r, fail);
      return { created: true };
    } });
  }

  del(key) { return this.#call("DELETE", key, { take: async (r, _, fail) => Bucket.#status(r, fail, [200, 204, 404]) }); }
  head(key) { return this.#call("HEAD", key, { take: async (r, _, fail) => { if (r.status === 404) return null; Bucket.#status(r, fail); return { size: Number(r.headers.get("content-length")) }; } }); }

  /** Every object under a prefix, in key order. A key this client could not have written is left out. */
  async list(prefix, { pages = 2_000 } = {}) {
    const all = [];
    for (let token = null, n = 1; ; n++) {
      const xml = await this.#call("GET", null, { said: "LIST", query: { "list-type": "2", prefix, ...(token ? { "continuation-token": token } : {}) }, take: async (r, alive, fail) => {
        Bucket.#status(r, fail);
        const got = []; for await (const c of Bucket.#read(r, alive, fail, 4 * MB)) got.push(c);
        return Buffer.concat(got).toString("utf8");
      } });
      for (const [, c] of xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) { const key = /<Key>([^<]*)<\/Key>/.exec(c)?.[1] ?? ""; if (KEY.test(key)) all.push({ key, size: Number(/<Size>(\d+)<\/Size>/.exec(c)?.[1]) }); }
      const next = /<IsTruncated>true<\/IsTruncated>/.test(xml) ? /<NextContinuationToken>([^<]+)<\/NextContinuationToken>/.exec(xml)?.[1] : null;
      if (!next) return all;
      if (next === token || n >= pages) throw new Error(`bucket: LIST ${prefix}: does not end`);
      token = next;
    }
  }
}

/** One bucket from the environment, or null when nothing is set. */
export function fromEnv(env, bucket) {
  const { BANDPASS_R2_ENDPOINT: endpoint, BANDPASS_R2_ID: id, BANDPASS_R2_PASS: pass } = env;
  return endpoint && id && pass ? new Bucket({ endpoint, bucket, id, pass }) : null;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [name, cmd, a, b] = process.argv.slice(2); const bucket = name && fromEnv(process.env, name);
  const usage = () => { console.error("usage: node server/bucket.mjs <bucket> get <key> <file> | put <file> <key> | list <prefix> | sync <prefix> <dir>"); process.exit(2); };
  if (!name || !bucket) usage();
  try {
    if (cmd === "get" && a && b) { if (!await bucket.get(a, { to: b, max: 16 * 1024 * MB })) throw new Error(`bucket: GET ${a}: not there`); }
    else if (cmd === "put" && a && b) await bucket.put(b, { file: a });
    else if (cmd === "list" && a) for (const o of await bucket.list(a)) console.log(`${o.size}\t${o.key}`);
    else if (cmd === "sync" && a && b) {
      fs.mkdirSync(b, { recursive: true }); let n = 0;
      // Objects under such a prefix are written once and never change, so one already here at its size is the one there.
      for (const o of await bucket.list(a)) { const name = o.key.slice(a.length); if (!name || name.includes("/")) continue; const to = path.join(b, name); if (fs.existsSync(to) && fs.statSync(to).size === o.size) continue; await bucket.get(o.key, { to, max: 16 * 1024 * MB }); n++; }
      console.log(`${n} brought`);
    } else usage();
  } catch (e) { console.error(e.message); process.exit(1); }
}
