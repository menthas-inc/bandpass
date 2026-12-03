// The operator's page, hosted (spec 028): one password, whose salted hash is all the server holds, and a cookie the server
// signs. Nothing is stored for it: the cookie is its own proof (an expiry and an HMAC of it). The page's files are in
// server/ops/. Its routes are in main.mjs's one table.
//   node server/ops.mjs hash      reads a password from stdin, prints its hash (for BANDPASS_OPS_PASSWORD)
import fs from "node:fs";
import path from "node:path";
import { createHmac, randomBytes, scrypt, scryptSync, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Refused } from "./wire.mjs";

const COOKIE = "bp_ops";
const MAX_AGE_S = 30 * 86_400;
const WRONG_A_MINUTE = 10;     // from one address: past it that address waits, and no other does
const CHECKS_A_MINUTE = 120;   // from everyone: a check is some thirty milliseconds of deliberate work, done off the server's own thread
const scryptAsync = promisify(scrypt);
const HASH = /^scrypt\$([0-9a-f]{32})\$([0-9a-f]{64})$/;
const ATTRS = "Path=/ops; HttpOnly; Secure; SameSite=Strict";
const FILES = path.join(path.dirname(fileURLToPath(import.meta.url)), "ops");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".woff2": "font/woff2" };

/** What every /ops answer carries: nothing from another origin, no framing, no referrer. (No store and no sniffing are the app's own, on every answer.) */
export const HEADERS = {
  "Content-Security-Policy": "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; connect-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  "X-Frame-Options": "DENY", "Referrer-Policy": "no-referrer",
};

export function hashPassword(password) {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString("hex")}$${scryptSync(password, salt, 32).toString("hex")}`;
}

export class Ops {
  constructor({ hash, secret, now = Date.now, check = null }) {
    const m = HASH.exec(hash ?? "");
    if (!m) throw new Error("the password's hash is not one (node server/ops.mjs hash)");
    if (typeof secret !== "string" || secret.length < 32) throw new Error("the signing secret is missing or shorter than 32 characters");
    Object.assign(this, { salt: Buffer.from(m[1], "hex"), want: Buffer.from(m[2], "hex"), hash, secret, now, checks: [], wrong: new Map() });
    // `check` stands in for the hashing in a test of the counting alone.
    this.check = check ?? (async (password) => timingSafeEqual(await scryptAsync(String(password), this.salt, 32), this.want));
  }
  /** From the environment, or null: with either setting missing or misshapen the page does not exist (AC-4). */
  static fromEnv(env) { try { return new Ops({ hash: env.BANDPASS_OPS_PASSWORD, secret: env.BANDPASS_OPS_SECRET }); } catch { return null; } }

  /** Over the expiry and the password's hash: a cookie signed for one password is none once the password is changed. */
  sign(expiry) { return createHmac("sha256", this.secret).update(`${COOKIE}:${expiry}:${this.hash}`).digest("hex"); }
  /**
   * The cookie's value for a right password, null for a wrong one. Ten wrong ones a minute from one address (`client`, as the
   * edge names it) close the sign-in to that address alone, so a stranger's guessing cannot lock the operator out; 120 checks
   * a minute from everyone bound the work. Either way a 429.
   */
  async signIn(password, client = "-") {
    const now = this.now(); const fresh = (ts) => ts.filter((t) => now - t < 60_000);
    this.checks = fresh(this.checks); const mine = fresh(this.wrong.get(client) ?? []);
    if (mine.length >= WRONG_A_MINUTE || this.checks.length >= CHECKS_A_MINUTE) throw new Refused(429, "try again in a minute");
    this.checks.push(now);
    if (!(await this.check(password))) {
      mine.push(now); this.wrong.set(client, mine);
      if (this.wrong.size > 10_000) for (const [k, ts] of this.wrong) if (!fresh(ts).length) this.wrong.delete(k);
      return null;
    }
    const expiry = now + MAX_AGE_S * 1_000;
    return `${expiry}.${this.sign(expiry)}`;
  }
  /** Whether a request's Cookie header holds a cookie this server signed that has not expired. */
  valid(header) {
    const m = new RegExp(`(?:^|;\\s*)${COOKIE}=(\\d{1,16})\\.([0-9a-f]{64})(?:;|$)`).exec(header ?? "");
    if (!m || Number(m[1]) <= this.now()) return false;
    return timingSafeEqual(Buffer.from(m[2], "hex"), Buffer.from(this.sign(Number(m[1])), "hex"));
  }
  setCookie(value) { return `${COOKIE}=${value}; ${ATTRS}; Max-Age=${MAX_AGE_S}`; }
  clearCookie() { return `${COOKIE}=; ${ATTRS}; Max-Age=0`; }
}

const cache = new Map();
/** One of the page's own files, `{ type, body }`: read once. The names are the route table's, never a caller's. */
export function file(name) {
  if (!cache.has(name)) cache.set(name, { type: TYPES[path.extname(name)], body: fs.readFileSync(path.join(FILES, name)) });
  return cache.get(name);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (process.argv[2] !== "hash") { console.error("usage: node server/ops.mjs hash   (the password on stdin)"); process.exit(2); }
  const password = fs.readFileSync(0, "utf8").replace(/\r?\n$/, "");
  if (password.length < 12) { console.error("a password of twelve characters or more"); process.exit(2); }
  process.stdout.write(hashPassword(password));
}
