// The planner's process (spec 024 AC-18, AC-21, AC-22): run.py's `main()` loop around server/planner.mjs, forked by the
// server (crawl.mjs `startPlanner`) so that planning never holds up a device's request. It reads the archive and the queue
// read-only; its picks go to the server over the process channel, and it marks as asked only what the server says it took.
// Run by the server: node server/planner-run.mjs run   (DATA_DIR=/data)
import fs from "node:fs";
import path from "node:path";
import v8 from "node:v8";
import readline from "node:readline";
import { inflateSync } from "node:zlib";
import { pathToFileURL } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { fromEnv } from "./bucket.mjs";
import { readBody } from "./queue.mjs";
import { MIN_LISTS, REQUESTER, SERVING, empty, ingest, jobOf, noteList, ownItem, plan, tkey, unask, userPicks } from "./planner.mjs";

const BATCH = 200;            // answers a read when taking in what the queue stored
const MIN_ROOM = 50;          // below this much room a cycle plans nothing
const SAVE_EVERY = 6;         // cycles: the state is hundreds of megabytes, and `retake` makes a later save safe
const CYCLE_MS = 5 * 60_000;
const ANSWER_MS = 60_000;     // for the server to say what it took
const LATEST = "planner/latest.json";
const MAX_STATE = 4 * 2 ** 30;
const LOG_COLUMNS = ["at", "kind", "key", "page", "reward", "rank", "parent", "hash", "snapshot", "frontier"];
const day = (ms) => new Date(ms).toISOString().slice(0, 10);   // UTC; the Mac's planner rolled over at its own midnight
const keyOf = (p) => p.fan_id ?? `${p.tralbum_type}${p.tralbum_id}`;

// ---- the state on the volume ----
/** Written under another name and renamed: a reader never finds half a file. */
export function saveState(file, st) { fs.writeFileSync(`${file}.tmp`, v8.serialize(st)); fs.renameSync(`${file}.tmp`, file); }
export function loadState(file) { return fs.existsSync(file) ? v8.deserialize(fs.readFileSync(file)) : null; }

/** The state from the volume; with none there, the newest daily copy from the bucket, put back on the volume; or null. */
export async function restore({ file, bucket }) {
  const here = loadState(file); if (here) return here;
  if (!bucket) return null;
  let latest; try { latest = JSON.parse((await bucket.get(LATEST))?.toString("utf8") ?? "null"); } catch { latest = null; }
  if (typeof latest?.key !== "string" || !/^planner\/state-[0-6]\.bin$/.test(latest.key) || !(await bucket.get(latest.key, { to: file, max: MAX_STATE }))) return null;
  // The bucket is shared with the night's runners: what comes out of it is used only if it is a planner's state.
  let st; try { st = loadState(file); } catch { st = null; }
  if (!(st?.paged instanceof Map && st.taken instanceof Set && st.members instanceof Map && Number.isSafeInteger(st.last_id))) { fs.rmSync(file, { force: true }); return null; }
  return st;
}

/**
 * After a cycle. The state is saved every sixth cycle and at the day's rollover, where yesterday's is first kept beside
 * it and the new one and the log are copied to the bucket under the weekday's name (seven copies, nothing to delete).
 * A bucket that is away costs nothing: the copy is tried again the next day.
 */
export async function upkeep({ st, file, log, bucket, now, rolled, n }) {
  if (!rolled && n % SAVE_EVERY !== 0) return;
  if (rolled && fs.existsSync(file)) fs.copyFileSync(file, path.join(path.dirname(file), "state.prev.bin"));
  saveState(file, st);
  if (!rolled || !bucket) return;
  try {
    const key = `planner/state-${new Date(now).getUTCDay()}.bin`;
    await bucket.put(key, { file });
    if (fs.existsSync(log)) await bucket.put("planner/log.csv", { file: log });
    await bucket.put(LATEST, Buffer.from(JSON.stringify({ key, at: now })));
  } catch { /* tomorrow */ }
}

// ---- the Mac's state, once (task B.1) ----
const MAPS = ["paged", "appear", "ring1", "holders", "supporters", "members", "bands"];
const SETS = ["own", "mine", "listed", "taken", "ingested", "detailed"];
/**
 * The state `ml/policies/ring1/export_state.py` wrote out of the Python planner's pickle: one JSON value a line, a file a
 * field. `{ st, counts }`; the export prints the same counts, and the two are compared before the state is used.
 */
export async function importState(dir) {
  const st = empty(); const counts = {};
  const lines = async function* (name) {
    const file = path.join(dir, `${name}.jsonl`); if (!fs.existsSync(file)) return;
    for await (const line of readline.createInterface({ input: fs.createReadStream(file), crlfDelay: Infinity })) if (line) yield JSON.parse(line);
  };
  for (const f of MAPS) {
    const m = new Map();
    for await (const [k, v] of lines(f)) m.set(k, f === "paged" ? { ...v, deep_tokens: new Set(v.deep_tokens) } : v);
    st[f] = m; counts[f] = m.size;
  }
  for (const f of SETS) {
    const s = new Set();
    for await (const v of lines(f)) s.add(f === "taken" ? tkey(v[0], v[1], v[2]) : v);
    st[f] = s; counts[f] = s.size;
  }
  const { person, ...meta } = JSON.parse(fs.readFileSync(path.join(dir, "meta.json"), "utf8"));
  Object.assign(st, meta);
  // One fan there, the listed fans here (AC-23); the first rollover reads the list itself.
  st.person = new Set(person === undefined || person === null ? [] : [Number(person)]);
  return { st, counts };
}

// ---- one cycle ----
/** What is still waiting in the queue counts as asked: a pick made after the last save is then not made again. */
export function retake(st, waiting) {
  for (const { endpoint, params: p } of waiting) {
    const paged = st.paged.get(p.fan_id);
    if (endpoint === "tralbum_details") st.taken.add(tkey("details", keyOf(p), 0));
    else if (endpoint === "collectors") { const k = keyOf(p), y = st.young?.get(k); st.taken.add(tkey("list", k, 0)); if (y) st.taken.add(tkey("list", k, y.at)); }
    else if (endpoint !== "collection_items") continue;
    else if (p.older_than_token !== undefined) { if (paged) st.taken.add(tkey("depth", p.fan_id, paged.pages)); }
    else { st.taken.add(tkey("page", p.fan_id, 0)); if (paged) st.taken.add(tkey("refresh", p.fan_id, paged.first_at)); }
  }
}

/**
 * Whom the planner works for (spec 029): the listed fans and the operator's named users, read every cycle, before any
 * answer is taken in. A name is looked for on the buyer lists held (`io.fanOf`), once, and again at the day's rollover
 * (`retry`) while no list holds it. A new user starts with the items of their pages already stored (`io.pagesOf`); the
 * listed fans found the first time inherit what the planner held as its own, which was theirs.
 */
export function syncUsers(st, io, retry) {
  const held = st.users ? [] : [...st.own]; st.users ??= new Map(); st.unknown ??= new Set();
  const listed = new Set(io.listed()), want = new Map([...listed].map((f) => [f, null])), unknown = new Set();
  for (const { name, fan_id } of io.users()) {
    let f = fan_id ?? [...st.users].find(([, u]) => u.name === name)?.[0];
    if (f === undefined && (retry || !st.unknown.has(name))) f = io.fanOf(name) ?? undefined;
    if (f === undefined) unknown.add(name); else want.set(f, name ?? want.get(f) ?? null);
  }
  st.unknown = unknown;
  for (const f of [...st.users.keys()]) if (!want.has(f)) st.users.delete(f);
  for (const [f, name] of want) {
    if (st.users.has(f)) { st.users.get(f).name = name; continue; }
    st.users.set(f, { name, items: new Set(listed.has(f) ? held : []) });
    for (const a of io.pagesOf(f)) for (const it of a.body?.items ?? []) if (it?.tralbum_id) ownItem(st, f, `${it.tralbum_type}${it.tralbum_id}`);
  }
  st.person = new Set(st.users.keys());
}

/**
 * run.py's loop body. `io`: `answersAfter(id, limit)`, `waiting()` (this planner's queued and running jobs), `listed()`
 * (the listed fans' ids), `levers()`, `lists()` (every stored buyer list, oldest first), `enqueue(jobs, status)` →
 * `{ ids, error? }`, `appendLog(rows)`.
 * `{ took, asked, rolled }`.
 */
export async function cycle(st, io, now) {
  const lv = { ...SERVING, ...io.levers() };
  syncUsers(st, io, st.day !== day(now));
  if (!st.young) {   // a state from before lists were read again (2026-12-15): their dates are in the stored lists
    st.young = new Map();
    for (const { params: p, fetched_at, body } of io.lists()) if (body && p.token === undefined) noteList(st, keyOf(p), fetched_at, body);
  }
  let took = 0;
  for (;;) {   // every answer stored since the last one taken in, whoever asked for it
    const rows = io.answersAfter(st.last_id, BATCH);
    for (const a of rows) ingest(st, a);
    took += rows.length;
    if (rows.length < BATCH) break;
  }
  const mine = io.waiting();
  const rolled = st.day !== day(now);
  if (rolled) {
    unask(st, new Set(mine.map((j) => keyOf(j.params))), true);
    st.day = day(now); st.today = 0; st.sampled = 0;
  }
  const room = Math.max(0, lv.queue - mine.length);
  const picks = room > MIN_ROOM ? plan(st, room, now, lv) : [];
  let frontier = 0; for (const n of st.appear.values()) if (n >= MIN_LISTS) frontier++;
  let ring1Unpaged = 0; for (const f of st.ring1.keys()) if (!st.paged.has(f)) ring1Unpaged++;
  const mix = {}; for (const [kind, , , , parent] of picks) { const k = kind !== "page" ? kind : String(parent)[0] === "U" ? "U" : parent; mix[k] = (mix[k] ?? 0) + 1; }
  const status = { at: now, paged: st.paged.size, ring1Unpaged, frontier, details: st.bands.size, waiting: mine.length, queued: picks.length, mix, levers: lv, users: userPicks(st, 0, now).users, unknown: [...st.unknown] };
  const reply = await io.enqueue(picks.map(([kind, key, page]) => jobOf(st, kind, key, page, lv)), status);
  // Only what the server took is asked: the rest is planned again.
  const asked = picks.slice(0, Math.min(picks.length, reply?.ids?.length ?? 0));
  for (const [kind, key, page] of asked) st.taken.add(tkey(kind, key, page));
  st.today += asked.length; st.sampled = (st.sampled ?? 0) + asked.filter((p) => p[4] === "S").length;
  if (asked.length) io.appendLog(asked.map(([kind, key, page, reward, parent, hash], rank) => ({ at: now, kind, key, page, reward, rank, parent, hash, snapshot: st.snapshot, frontier })));
  return { took, asked: asked.length, rolled };
}

// ---- the process ----
async function main(env) {
  const DATA = env.DATA_DIR ?? "/data"; const dir = path.join(DATA, "planner"); fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, "state.bin"); const log = path.join(dir, "log.csv");
  const db = new DatabaseSync(path.join(DATA, "archive.db"), { readOnly: true });
  const fans = new DatabaseSync(path.join(DATA, "state.db"), { readOnly: true });
  const bucket = fromEnv(env, env.BANDPASS_R2_WORK ?? "bandpass-work");
  const parsed = (b) => { try { return JSON.parse(inflateSync(b).toString("utf8")); } catch { return null; } };
  const answers = new Map(); let n = 0;
  // Every stored buyer list, oldest first, as its text.
  const heldLists = function* () {
    for (let at = -1, id = 0; ;) {
      const rows = db.prepare("select id, params, fetched_at, body from responses where endpoint = 'collectors' and (fetched_at, id) > (?, ?) order by fetched_at, id limit 500").all(at, id);
      for (const r of rows) { let text; try { text = readBody(r.body); } catch { continue; } yield { ...r, text }; }
      if (rows.length < 500) return;
      ({ fetched_at: at, id } = rows.at(-1));
    }
  };
  process.on("message", (m) => { if (m?.type === "enqueued") { answers.get(m.n)?.(m); answers.delete(m.n); } });
  const io = {
    answersAfter: (id, limit) => db.prepare("select id, endpoint, params, fetched_at, outcome, body from responses where id > ? order by id limit ?").all(id, limit).map((r) => ({ ...r, params: JSON.parse(r.params), body: parsed(r.body) })),
    waiting: () => db.prepare("select endpoint, params from jobs where requester = ? and state in ('queued', 'running')").all(REQUESTER).map((j) => ({ endpoint: j.endpoint, params: JSON.parse(j.params) })),
    listed: () => fans.prepare("select fan_id from fan order by fan_id").all().map((f) => f.fan_id),
    levers: () => { const r = db.prepare("select v from kv where k = 'policy'").get(); return r ? JSON.parse(r.v) : {}; },
    users: () => { const r = db.prepare("select v from kv where k = 'crawl_users'").get(); return r ? JSON.parse(r.v) : []; },
    // The fan a username belongs to, off a buyer list already held: a walk of every stored list, in this process, so no
    // device's request waits on it. shortcut: a fan on no held list is not found; the operator gives the fan id instead.
    fanOf: (name) => {
      const needle = `"username":${JSON.stringify(name)}`;
      for (const { text } of heldLists()) {
        if (!text.includes(needle)) continue;
        let b; try { b = JSON.parse(text); } catch { continue; }
        const fan = [...(b.thumbs ?? []), ...(b.results ?? [])].find((t) => t?.username === name)?.fan_id;
        if (Number.isSafeInteger(fan) && fan > 0) return fan;
      }
      return null;
    },
    lists: function* () { for (const { params, fetched_at, text } of heldLists()) { let body; try { body = JSON.parse(text); } catch { continue; } yield { params: JSON.parse(params), fetched_at, body }; } },
    // A fan's stored collection and wishlist pages, the deeper ones too: the keys that start with the fan's id.
    pagesOf: (fan) => ["collection_items", "wishlist_items"].flatMap((e) => { const k = `${e} {"fan_id":${fan}`;
      return db.prepare("select body from responses where outcome = 'ok' and (key = ? or (key > ? and key < ?))").all(`${k}}`, `${k},`, `${k}-`).map((r) => ({ body: parsed(r.body) })); }),
    enqueue: (jobs, status) => new Promise((resolve) => {
      const timer = setTimeout(() => { answers.delete(n); resolve({ ids: [] }); }, ANSWER_MS);
      answers.set(n, (m) => { clearTimeout(timer); resolve(m); });
      process.send({ type: "cycle", n, enqueue: jobs, status, rssMb: process.memoryUsage().rss / 2 ** 20 });
    }),
    appendLog: (rows) => { if (!fs.existsSync(log)) fs.writeFileSync(log, `${LOG_COLUMNS.join(",")}\n`); fs.appendFileSync(log, rows.map((r) => LOG_COLUMNS.map((c) => r[c]).join(",")).join("\n") + "\n"); },
  };
  let st = await restore({ file, bucket });
  // With no state anywhere it starts from nothing and takes in the archive from its first answer: slow, and all there is.
  if (!st) { st = empty(); st.day = day(Date.now()); console.log("planner: no state on the volume or in the bucket; taking in the archive from the start"); }
  retake(st, io.waiting());
  for (const s of ["SIGTERM", "SIGINT"]) process.on(s, () => { try { saveState(file, st); } finally { process.exit(0); } });
  for (;;) {
    n++;
    const out = await cycle(st, io, Date.now());
    console.log(`planner: took in ${out.took}, asked ${out.asked}, paged ${st.paged.size}`);
    await upkeep({ st, file, log, bucket, now: Date.now(), rolled: out.rolled, n });
    await new Promise((r) => setTimeout(r, CYCLE_MS));
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [cmd, from, to] = process.argv.slice(2);
  if (cmd === "run") main(process.env).catch((e) => { console.error(`planner: ${String(e?.message ?? e).slice(0, 300)}`); process.exit(1); });
  // On the Mac, once: node server/planner-run.mjs import <the export's folder> <state.bin>
  else if (cmd === "import" && from && to) importState(from).then(({ st, counts }) => { saveState(to, st); console.log(JSON.stringify(Object.fromEntries(Object.entries(counts).sort()))); console.log(`memory after the import: ${Math.round(process.memoryUsage().rss / 2 ** 20)} MB`); });
  else { console.error("usage: node server/planner-run.mjs run | import <folder> <state.bin>"); process.exit(2); }
}
