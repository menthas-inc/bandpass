// The listed fans, their tokens and their own Bandpass state (spec 006 slice B): the heard record first. Everything here is
// keyed by a fan id that the caller took from a token (SEC-2); nothing in this file reads a fan id out of a request body.
import { createHash, randomBytes } from "node:crypto";
import { Refused } from "./wire.mjs";

/** The scheduler's record: the take writes a row for each of the jobs' runs (the server's own night did, until 022 slice D). One owner of its shape. */
export const JOB_RUN = "create table if not exists job_run(name text not null, started_at integer not null, ms integer, outcome text, primary key(name, started_at));";
export const jobRuns = (db) => db.prepare("select name, started_at startedAt, ms, outcome from job_run order by started_at desc limit 10").all().map((r) => ({ ...r }));

const SCHEMA = `
create table if not exists fan(fan_id integer primary key, username text not null, token_sha text not null unique, created_at integer not null);
create table if not exists heard(seq integer primary key autoincrement, fan_id integer not null, key text not null, at integer not null, unique(fan_id, key));
create index if not exists heard_fan on heard(fan_id, seq);
-- Slice D. Not for me: one row per hidden item or fan; a change replaces the row, so it takes a new, higher seq.
create table if not exists negative(seq integer primary key autoincrement, fan_id integer not null, kind text not null, id text not null, removed integer not null default 0, unique(fan_id, kind, id));
-- The listen log, sent and never read back: every device's plays, each once.
create table if not exists listen(fan_id integer not null, key text not null, at integer not null, seconds integer not null, outcome text not null, origin text, primary key(fan_id, key, at)) without rowid;
-- Playlists and their tracks in one table, so one sequence orders both (track_id 0 is the playlist's own row). The last version
-- received of a row is the one kept: a change replaces the row and takes a new seq.
create table if not exists playlist_row(seq integer primary key autoincrement, fan_id integer not null, playlist_id text not null, track_id integer not null, body text not null, gone integer not null default 0, unique(fan_id, playlist_id, track_id));
create index if not exists playlist_fan on playlist_row(fan_id, seq);
-- Wishlist and cart adds, sent and never read back: the research's outcomes that no crawl can see (the cart).
create table if not exists action(fan_id integer not null, key text not null, kind text not null, at integer not null, device text not null, primary key(fan_id, key, kind, at, device)) without rowid;
-- Spec 034 AC-7: what a fan said does not belong in a radio, for the atlas's next build (\`admin.mjs misfits\`). The radio's name is kept
-- beside its id, since a rebuilt atlas gives the id to another radio. The reason is the fan's own words: never logged.
create table if not exists misfit(fan_id integer not null, scene integer not null, key text not null, track integer not null, name text not null, at integer not null, reason text, primary key(fan_id, scene, name, key, track)) without rowid;
-- Spec 022: the runs the server asked of the jobs. Nothing is taken from a run that is not here.
${JOB_RUN}
create table if not exists run(id text primary key, kind text not null, version integer, asked_at integer not null, upto integer not null, fans text not null default '[]', outcome text);
`;
// Added to the listen log on 2026-11-20: which device played, the album of the track, and the track's length in seconds.
// 2026-12-16 (spec 036 AC-12): how the track was chosen.
const LISTEN_COLUMNS = [["device", "text"], ["album", "text"], ["duration", "integer"], ["how", "text"]];
const HOWS = new Set(["fit", "taste", "bought", "featured", "first", "close"]);
const DEVICES = new Set(["web", "phone"]);
const DAY_MS = 86_400_000;
export const MAX_MARKS = 5_000;
/** One fan's heard record at most: far past any collection, and short of what would fill the volume the archive shares. */
const MAX_HEARD = 200_000;
const KEY = /^[at]\d{1,16}$/;   // an item key, as both clients write it: a for an album, t for a track, then Bandcamp's id
const FAN = /^\d{1,16}$/;
const ORIGIN = /^[a-z]{1,16}(@[0-9]{1,4}(\.[0-9]{1,3})?)?$/;   // the list a play came from, as the clients' own code: "feed", "albums@014"; a title cannot pass
const PLAYLIST_ID = /^[A-Za-z0-9-]{1,64}$/;
// Ceilings a fan, on what is kept: a removed entry and a removed track make room again.
// shortcut: their rows stay (they carry the sequence), one per id ever seen; prune the old ones if a fan's churn ever shows.
const MAX_NEGATIVES = 20_000; const MAX_LISTENS = 1_000_000; const MAX_MISFITS = 20_000; const MAX_PLAYLIST_ROWS = 200_000;
const MAX_TRACKS = 2_000;   // a body: with their titles, inside the route's 4 MB
const whole = (v) => Number.isSafeInteger(v) && v >= 0;
const text = (v, max) => typeof v === "string" && v.length <= max;
const digest = (token) => createHash("sha256").update(token).digest("hex");
const bad = (message) => { throw new Refused(400, message); };

export class State {
  constructor(db, { now = Date.now, page = MAX_MARKS, maxMarks = MAX_HEARD, maxNegatives = MAX_NEGATIVES, maxPlaylistRows = MAX_PLAYLIST_ROWS } = {}) {
    Object.assign(this, { db, now, page, maxMarks, maxNegatives, maxPlaylistRows }); db.exec(SCHEMA);
    const have = new Set(db.prepare("select name from pragma_table_info('listen')").all().map((c) => c.name));
    for (const [name, type] of LISTEN_COLUMNS) if (!have.has(name)) db.exec(`alter table listen add column ${name} ${type}`);
  }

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
    const gone = (sql) => Number(this.db.prepare(sql).run(fanId).changes);
    this.db.exec("begin immediate");
    try {
      const out = { heard: gone("delete from heard where fan_id = ?"), negatives: gone("delete from negative where fan_id = ?"), listens: gone("delete from listen where fan_id = ?"), actions: gone("delete from action where fan_id = ?"), misfits: gone("delete from misfit where fan_id = ?"),
        playlists: gone("delete from playlist_row where fan_id = ? and track_id = 0"), tracks: gone("delete from playlist_row where fan_id = ?") };
      this.db.prepare("delete from fan where fan_id = ?").run(fanId);
      this.db.exec("commit");
      return out;
    } catch (e) { this.db.exec("rollback"); throw e; }
  }
  /** Runs `fn` in one transaction: a body is applied whole or not at all. */
  tx(fn) { this.db.exec("begin immediate"); try { const r = fn(); this.db.exec("commit"); return r; } catch (e) { this.db.exec("rollback"); throw e; } }
  fans() { return this.db.prepare("select fan_id fanId, username, created_at createdAt from fan order by fan_id").all().map((f) => ({ ...f })); }
  /** The listed fans' ids as the night takes them, the first one listed first: that one is the person the release is built around. */
  fanIds() { return this.fans().sort((x, y) => x.createdAt - y.createdAt || x.fanId - y.fanId).map((f) => f.fanId); }

  // ---- the runs asked of the jobs (spec 022, server/ask.mjs) ----
  addRun({ id, kind, version, askedAt, upto, fans = [] }) { this.db.prepare("insert into run(id, kind, version, asked_at, upto, fans) values (?,?,?,?,?,?)").run(id, kind, version, askedAt, upto, JSON.stringify(fans)); }
  endRun(id, outcome) { this.db.prepare("update run set outcome = ? where id = ?").run(outcome, id); }
  /** The newest first. */
  runs() { return this.db.prepare("select id, kind, version, asked_at askedAt, upto, outcome from run order by asked_at desc, rowid desc limit 20").all().map((r) => ({ ...r })); }
  addJobRun({ name, startedAt, ms, outcome }) { this.db.prepare("insert or replace into job_run(name, started_at, ms, outcome) values (?,?,?,?)").run(name, startedAt, ms, outcome); }
  /** The newest first, as `Nightly.runs()` gives them. */
  jobRuns() { return jobRuns(this.db); }
  run(id) { const r = this.db.prepare("select id, kind, version, asked_at askedAt, upto, outcome from run where id = ?").get(id); return r ? { ...r } : null; }
  /** The fans a run was given, as it was asked. */
  runFans(id) { return JSON.parse(this.db.prepare("select fans from run where id = ?").get(id)?.fans ?? "[]"); }
  maxVersion() { return this.db.prepare("select coalesce(max(version), 0) v from run").get().v; }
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

  // ---- slice D: Not for me (AC-29) ----
  /**
   * A device sends what it added and what it removed since it last synced (the difference from the set it last saw) and
   * gets the whole set back. Entries from every device are kept; a removal reaches the others; a Clear is the removal of
   * everything a device last saw, so what another device hid meanwhile stays. `since`: the version the device holds; when
   * nothing changed it gets that version back and no set.
   */
  negativesSync(fanId, body) {
    const entry = (e) => Array.isArray(e) && e.length === 2 && ((e[0] === "item" && typeof e[1] === "string" && KEY.test(e[1])) || (e[0] === "fan" && typeof e[1] === "string" && FAN.test(e[1])));
    if (!body || !Array.isArray(body.add) || !Array.isArray(body.remove) || body.add.length + body.remove.length > MAX_MARKS || ![...body.add, ...body.remove].every(entry)) bad("add and remove are lists of [kind, id]");
    if (body.since !== undefined && !whole(body.since)) bad("since");
    const version = () => this.db.prepare("select coalesce(max(seq), 0) v from negative where fan_id = ?").get(fanId).v;
    if (!body.add.length && !body.remove.length && body.since !== undefined && body.since === version()) return { seq: body.since };
    this.tx(() => {
      const put = this.db.prepare("insert or replace into negative(fan_id, kind, id, removed) values (?,?,?,?)");
      const have = this.db.prepare("select removed from negative where fan_id = ? and kind = ? and id = ?");
      // A row changes only when its state does, so sending the same thing twice moves nothing.
      for (const [kind, id] of body.add) if (have.get(fanId, kind, id)?.removed !== 0) put.run(fanId, kind, id, 0);
      for (const [kind, id] of body.remove) if (have.get(fanId, kind, id)?.removed === 0) put.run(fanId, kind, id, 1);
      if (this.db.prepare("select count(*) n from negative where fan_id = ? and removed = 0").get(fanId).n > this.maxNegatives) throw new Refused(413, "the hidden list is full");
    });
    return { seq: version(), set: this.db.prepare("select kind, id from negative where fan_id = ? and removed = 0 order by seq").all(fanId).map((r) => [r.kind, r.id]) };
  }

  // ---- slice D: the listen log (AC-30), sent and never fetched ----
  /**
   * `[key, atMs, seconds, "ended" | "skipped", origin | null, device, album | null, duration | null, how | null]` rows (the first five, or
   * eight, from an older client; `how` is one of HOWS); a play is its fan, item and time, kept once. A play sent again fills the fields its stored row lacks and
   * changes nothing else, so a device can send its whole log once to complete the rows it sent before.
   */
  listensAdd(fanId, rows) {
    const latest = this.now() + DAY_MS;
    const ok = (r) => Array.isArray(r) && (r.length === 5 || r.length === 8 || r.length === 9) && typeof r[0] === "string" && KEY.test(r[0]) && Number.isSafeInteger(r[1]) && r[1] > 0 && r[1] <= latest
      && whole(r[2]) && r[2] <= 86_400 && (r[3] === "ended" || r[3] === "skipped") && (r[4] === null || (typeof r[4] === "string" && ORIGIN.test(r[4])))
      && (r.length === 5 || (DEVICES.has(r[5]) && (r[6] === null || (typeof r[6] === "string" && /^a\d{1,16}$/.test(r[6]))) && (r[7] === null || (whole(r[7]) && r[7] <= 86_400))) && (r.length < 9 || r[8] === null || HOWS.has(r[8])));
    if (!Array.isArray(rows) || rows.length > MAX_MARKS || !rows.every(ok)) bad("rows are [key, time, seconds, outcome, origin, device, album, duration, how]");
    return this.tx(() => {
      const known = this.db.prepare("select 1 from listen where fan_id = ? and key = ? and at = ?");
      const put = this.db.prepare(`insert into listen(fan_id, key, at, seconds, outcome, origin, device, album, duration, how) values (?,?,?,?,?,?,?,?,?,?)
        on conflict(fan_id, key, at) do update set origin = coalesce(origin, excluded.origin), device = coalesce(device, excluded.device), album = coalesce(album, excluded.album), duration = coalesce(duration, excluded.duration), how = coalesce(how, excluded.how)`);
      let stored = 0;
      for (const r of rows) { if (!known.get(fanId, r[0], r[1])) stored++; put.run(fanId, r[0], r[1], r[2], r[3], r[4], r[5] ?? null, r[6] ?? null, r[7] ?? null, r[8] ?? null); }
      if (stored && this.db.prepare("select count(*) n from listen where fan_id = ?").get(fanId).n > MAX_LISTENS) throw new Refused(413, "the listen log is full");
      return { stored };
    });
  }

  /** `[key, "wishlist" | "cart", atMs, device]` rows, sent and never read back; each kept once. */
  actionsAdd(fanId, rows) {
    const latest = this.now() + DAY_MS;
    const ok = (r) => Array.isArray(r) && r.length === 4 && typeof r[0] === "string" && KEY.test(r[0]) && (r[1] === "wishlist" || r[1] === "cart") && Number.isSafeInteger(r[2]) && r[2] > 0 && r[2] <= latest && DEVICES.has(r[3]);
    if (!Array.isArray(rows) || rows.length > MAX_MARKS || !rows.every(ok)) bad("rows are [key, kind, time, device]");
    return this.tx(() => {
      const put = this.db.prepare("insert or ignore into action(fan_id, key, kind, at, device) values (?,?,?,?,?)");
      let stored = 0; for (const r of rows) stored += Number(put.run(fanId, r[0], r[1], r[2], r[3]).changes);
      if (stored && this.db.prepare("select count(*) n from action where fan_id = ?").get(fanId).n > MAX_LISTENS) throw new Refused(413, "the action log is full");
      return { stored };
    });
  }

  /** Spec 034 AC-7: `[radio id, radio name, item key, track id, atMs, reason | null]` rows, kept once a radio and track with the last reason given. */
  misfitsAdd(fanId, rows) {
    const latest = this.now() + DAY_MS;
    const ok = (r) => Array.isArray(r) && r.length === 6 && whole(r[0]) && text(r[1], 200) && r[1] !== "" && typeof r[2] === "string" && KEY.test(r[2]) && whole(r[3])
      && Number.isSafeInteger(r[4]) && r[4] > 0 && r[4] <= latest && (r[5] === null || (text(r[5], 300) && r[5] !== ""));
    if (!Array.isArray(rows) || rows.length > MAX_MARKS || !rows.every(ok)) bad("rows are [radio, name, key, track, time, reason]");
    return this.tx(() => {
      const count = this.db.prepare("select count(*) n from misfit where fan_id = ?"), before = count.get(fanId).n;
      const put = this.db.prepare(`insert into misfit(fan_id, scene, name, key, track, at, reason) values (?,?,?,?,?,?,?)
        on conflict do update set reason = case when excluded.at >= at then coalesce(excluded.reason, reason) else coalesce(reason, excluded.reason) end, at = max(at, excluded.at)`);
      for (const [scene, name, key, track, at, reason] of rows) put.run(fanId, scene, name, key, track, at, reason);
      const stored = count.get(fanId).n - before;
      if (stored && before + stored > MAX_MISFITS) throw new Refused(413, "the misfit log is full");
      return { stored };
    });
  }
  /** Every one, the oldest first, for the operator. */
  misfits() { return this.db.prepare("select f.username fan, m.scene, m.name, m.key, m.track, m.at, m.reason from misfit m join fan f using (fan_id) order by m.at, m.fan_id, m.scene, m.key").all().map((r) => ({ ...r })); }

  // ---- slice D: playlists (AC-27) ----
  /**
   * A device sends the playlists and tracks it changed and gets what the others changed since its cursor, less what it just
   * sent. The last version received of a row is kept, name and position included; a track removed on one device stays removed
   * for one that never touched it, and comes back when it is added again; a deleted playlist stays deleted, and nothing sent
   * for it afterwards is taken. Titles and names are in these rows and nowhere else on this server (AC-31).
   */
  playlistsSync(fanId, body) {
    if (!body || !whole(body.since) || !Array.isArray(body.playlists) || !Array.isArray(body.tracks) || body.playlists.length > 500 || body.tracks.length > MAX_TRACKS) bad("since, playlists and tracks");
    const lists = body.playlists.map((p) => {
      if (!p || typeof p.id !== "string" || !PLAYLIST_ID.test(p.id) || !text(p.name, 200) || !p.name || !whole(p.createdAt) || !whole(p.lastAddedAt) || !(p.rank === null || Number.isSafeInteger(p.rank)) || typeof p.deleted !== "boolean") bad("a playlist is { id, name, createdAt, lastAddedAt, rank, deleted }");
      return { id: p.id, body: JSON.stringify({ name: p.name, createdAt: p.createdAt, lastAddedAt: p.lastAddedAt, rank: p.rank }), gone: p.deleted ? 1 : 0 };
    });
    const tracks = body.tracks.map((t) => {
      if (!t || typeof t.playlistId !== "string" || !PLAYLIST_ID.test(t.playlistId) || !Number.isSafeInteger(t.trackId) || t.trackId <= 0 || !whole(t.bandId) || !(t.type === "a" || t.type === "t") || !whole(t.tralbumId)
        || !text(t.title, 200) || !text(t.artist, 200) || !text(t.album, 200) || !whole(t.artId) || !whole(t.position) || !whole(t.addedAt) || typeof t.removed !== "boolean") bad("a track is { playlistId, trackId, bandId, type, tralbumId, title, artist, album, artId, position, addedAt, removed }");
      return { id: t.playlistId, trackId: t.trackId, gone: t.removed ? 1 : 0,
        body: JSON.stringify({ bandId: t.bandId, type: t.type, tralbumId: t.tralbumId, title: t.title, artist: t.artist, album: t.album, artId: t.artId, position: t.position, addedAt: t.addedAt }) };
    });
    // What was taken: a row sent for a deleted playlist is not, and the answer then carries the delete back to its sender.
    const sent = new Set();
    this.tx(() => {
      const put = this.db.prepare("insert or replace into playlist_row(fan_id, playlist_id, track_id, body, gone) values (?,?,?,?,?)");
      const deleted = (id) => this.db.prepare("select gone from playlist_row where fan_id = ? and playlist_id = ? and track_id = 0").get(fanId, id)?.gone === 1;
      for (const p of lists) if (!deleted(p.id)) { put.run(fanId, p.id, 0, p.body, p.gone); sent.add(`${p.id}/0`); }
      for (const t of tracks) if (!deleted(t.id)) { put.run(fanId, t.id, t.trackId, t.body, t.gone); sent.add(`${t.id}/${t.trackId}`); }
      if (this.db.prepare("select count(*) n from playlist_row where fan_id = ? and gone = 0").get(fanId).n > this.maxPlaylistRows) throw new Refused(413, "too many playlists and tracks");
    });
    const rows = this.db.prepare("select seq, playlist_id, track_id, body, gone from playlist_row where fan_id = ? and seq > ? order by seq limit ?").all(fanId, body.since, this.page + 1);
    const more = rows.length > this.page; if (more) rows.length = this.page;
    const others = rows.filter((r) => !sent.has(`${r.playlist_id}/${r.track_id}`));
    return { seq: rows.length ? rows.at(-1).seq : body.since, more,
      playlists: others.filter((r) => r.track_id === 0).map((r) => ({ id: r.playlist_id, ...JSON.parse(r.body), deleted: r.gone === 1 })),
      tracks: others.filter((r) => r.track_id !== 0).map((r) => ({ playlistId: r.playlist_id, trackId: r.track_id, ...JSON.parse(r.body), removed: r.gone === 1 })) };
  }
}
