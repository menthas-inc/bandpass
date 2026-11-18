// The listed fans, their tokens and their own Bandpass state (spec 006 slice B): the heard record first. Everything here is
// keyed by a fan id that the caller took from a token (SEC-2); nothing in this file reads a fan id out of a request body.
import { createHash, randomBytes } from "node:crypto";
import { Refused } from "./wire.mjs";

const SCHEMA = `
create table if not exists fan(fan_id integer primary key, username text not null, token_sha text not null unique, created_at integer not null);
create table if not exists heard(seq integer primary key autoincrement, fan_id integer not null, key text not null, at integer not null, unique(fan_id, key));
create index if not exists heard_fan on heard(fan_id, seq);
`;
const DAY_MS = 86_400_000;
export const MAX_MARKS = 5_000;
/** One fan's heard record at most: far past any collection, and short of what would fill the volume the archive shares. */
const MAX_HEARD = 200_000;
const KEY = /^[at]\d{1,16}$/;   // an item key, as both clients write it: a for an album, t for a track, then Bandcamp's id
const digest = (token) => createHash("sha256").update(token).digest("hex");
const bad = (message) => { throw new Refused(400, message); };

export class State {
  constructor(db, { now = Date.now, page = MAX_MARKS, maxMarks = MAX_HEARD } = {}) { this.db = db; this.now = now; this.page = page; this.maxMarks = maxMarks; db.exec(SCHEMA); }

  // ---- the list, kept by the operator (server/admin.mjs) ----
  /** A new token: 32 random bytes, returned this once. Only its sha256 is stored, and the fan is looked up by it. */
  mint() { return `bp_${randomBytes(32).toString("base64url")}`; }
  addFan(username, fanId) {
    if (typeof username !== "string" || !/^[A-Za-z0-9_-]{1,100}$/.test(username)) throw new Error("a username is 1 to 100 letters, digits, hyphens or underscores");
    if (!Number.isSafeInteger(fanId) || fanId <= 0) throw new Error("a fan id is a positive integer");
    if (this.db.prepare("select 1 from fan where fan_id = ?").get(fanId)) throw new Error(`fan ${fanId} is already listed`);
    const token = this.mint();
    this.db.prepare("insert into fan(fan_id, username, token_sha, created_at) values (?,?,?,?)").run(fanId, username, digest(token), this.now());
    return token;
  }
  replaceToken(fanId) {
    const token = this.mint();
    if (!this.db.prepare("update fan set token_sha = ? where fan_id = ?").run(digest(token), fanId).changes) throw new Error(`fan ${fanId} is not listed`);
    return token;
  }
  /** The fan's state and their token. The crawl's archive is another database and is not touched (feature spec, Out of scope). */
  deleteFan(fanId) {
    if (!this.db.prepare("select 1 from fan where fan_id = ?").get(fanId)) throw new Error(`fan ${fanId} is not listed`);
    this.db.exec("begin immediate");
    try {
      const heard = Number(this.db.prepare("delete from heard where fan_id = ?").run(fanId).changes);
      this.db.prepare("delete from fan where fan_id = ?").run(fanId);
      this.db.exec("commit");
      return { heard };
    } catch (e) { this.db.exec("rollback"); throw e; }
  }
  fans() { return this.db.prepare("select fan_id fanId, username, created_at createdAt from fan order by fan_id").all().map((f) => ({ ...f })); }
  /** The fan a token belongs to, or null. */
  fanOf(token) {
    if (typeof token !== "string" || !token) return null;
    return this.db.prepare("select fan_id from fan where token_sha = ?").get(digest(token))?.fan_id ?? null;
  }

  // ---- the heard record (AC-15): it only grows, so the merge is a union and no clock decides anything ----
  /**
   * A device's marks in, the other devices' marks out. `add` is `[key, firstHeardMs]` pairs, kept once with the first time;
   * the answer is what arrived after `since` in the server's own order, less what this call sent, a page at a time, and the
   * cursor to send next. A bad pair refuses the whole body.
   */
  heardSync(fanId, since, add) {
    if (!Number.isSafeInteger(since) || since < 0) bad("since");
    if (!Array.isArray(add) || add.length > MAX_MARKS) bad(`add is a list of at most ${MAX_MARKS} marks`);
    const latest = this.now() + DAY_MS;
    for (const m of add) if (!Array.isArray(m) || m.length !== 2 || typeof m[0] !== "string" || !KEY.test(m[0]) || !Number.isSafeInteger(m[1]) || m[1] <= 0 || m[1] > latest) bad("a mark is [key, time]");
    if (add.length) {
      const put = this.db.prepare("insert or ignore into heard(fan_id, key, at) values (?,?,?)");
      this.db.exec("begin immediate");
      try {
        for (const [key, at] of add) put.run(fanId, key, at);
        // Counted after the marks went in, so sending what is already there is never refused.
        if (this.db.prepare("select count(*) n from heard where fan_id = ?").get(fanId).n > this.maxMarks) throw new Refused(413, "the heard record is full");
        this.db.exec("commit");
      } catch (e) { this.db.exec("rollback"); throw e; }
    }
    const rows = this.db.prepare("select seq, key, at from heard where fan_id = ? and seq > ? order by seq limit ?").all(fanId, since, this.page + 1);
    const more = rows.length > this.page; if (more) rows.length = this.page;
    const sent = new Set(add.map((m) => m[0]));
    return { seq: rows.length ? rows.at(-1).seq : since, add: rows.filter((r) => !sent.has(r.key)).map((r) => [r.key, r.at]), more };
  }
}
