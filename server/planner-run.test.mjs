// The planner's process (spec 024 AC-18, AC-21, AC-22): the loop around server/planner.mjs. What it reads and where it
// sends is faked here; the rules themselves are held by planner.test.mjs and the parity scripts.
// Run: node --test "server/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { empty, tkey, LEVERS, SERVING } from "./planner.mjs";
import { cycle, loadState, restore, retake, saveState, syncUsers, upkeep } from "./planner-run.mjs";

const T0 = Date.UTC(2026, 11, 3, 10, 0, 0);
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "bpp-"));
/** A state with a ring-1 frontier: the listed fan 7 owns a1, and its buyer list names fans 100..399. */
function seeded() {
  const st = empty(); st.person = new Set([7]); st.own = new Set(["a1"]); st.day = "2026-12-03";
  st.members.set("a1", Array.from({ length: 300 }, (_, i) => 100 + i)); st.listed.add("a1");
  for (const f of st.members.get("a1")) { st.ring1.set(f, 1); st.appear.set(f, 1); }
  return st;
}
const page = (fan, n = 2) => ({ endpoint: "collection_items", params: { fan_id: fan }, fetched_at: T0, outcome: "ok", body: { items: Array.from({ length: n }, (_, i) => ({ tralbum_type: "a", tralbum_id: 50 + i, token: `1:${i}:a::` })), more_available: false } });
function deps(o = {}) {
  const d = { sent: [], logged: [], answers: o.answers ?? [], waiting: o.waiting ?? [], listed: o.listed ?? [7], levers: o.levers ?? {}, users: o.users ?? [], names: o.names ?? {}, pages: o.pages ?? {}, scans: 0, reply: o.reply ?? ((jobs) => ({ ids: jobs.map((_, i) => i + 1) })) };
  return { d, io: {
    answersAfter: (id, limit) => d.answers.filter((a) => a.id > id).slice(0, limit),
    waiting: () => d.waiting, listed: () => d.listed, levers: () => d.levers,
    users: () => d.users, fanOf: (name) => { d.scans++; return d.names[name] ?? null; }, pagesOf: (fan) => d.pages[fan] ?? [],
    enqueue: async (jobs, status) => { d.sent.push({ jobs, status }); return d.reply(jobs); },
    appendLog: (rows) => d.logged.push(...rows),
  } };
}

test("the state is saved whole under its own name and read back as it was, sets and maps and all", () => {
  const dir = tmp(); const file = path.join(dir, "state.bin"); const st = seeded(); st.taken.add(tkey("page", 100, 0)); st.paged.set(5, { pages: 1, token: "t", more: true, first_at: 9, deep_tokens: new Set(["x"]) });
  saveState(file, st);
  assert.deepEqual(fs.readdirSync(dir), ["state.bin"]);   // written under another name and renamed: never a half file
  assert.deepEqual(loadState(file), st);
  assert.equal(loadState(path.join(dir, "none.bin")), null);
  fs.rmSync(dir, { recursive: true });
});

test("a cycle takes in every answer since the last, plans into the room there is, and marks only what the queue took", async () => {
  const st = seeded(); const { d, io } = deps({ answers: Array.from({ length: 450 }, (_, i) => ({ id: i + 1, ...page(1_000 + i) })), reply: (jobs) => ({ ids: jobs.slice(0, 60).map((_, i) => i + 1), error: "the disk" }) });
  const out = await cycle(st, io, T0);
  assert.equal(st.last_id, 450);
  assert.equal(st.paged.size, 450);
  const { jobs, status } = d.sent[0];
  assert.ok(jobs.length >= 300 && jobs.length <= LEVERS.queue, `${jobs.length} picks`);   // the user's three hundred co-buyers and their own two lists
  assert.deepEqual([jobs[0].requester, jobs[0].priority, jobs[0].endpoint], ["bg-ring1", -1, "collection_items"]);
  assert.deepEqual([status.levers.depth_share, status.levers.refresh_days, status.levers.user_share], [SERVING.depth_share, SERVING.refresh_days, SERVING.user_share]);   // the server's own defaults, not run.py's
  assert.deepEqual(status.users, [{ fan: 7, name: null, items: 1, lists: 0, have: 0, frontier: 300 }]);   // the one listed fan holds what the planner held (029 AC-1)
  assert.deepEqual(status.mix, { own: 2, U: 300 });
  assert.deepEqual([status.at, status.paged, status.waiting, status.queued, status.ring1Unpaged], [T0, 450, 0, jobs.length, 300]);
  // The queue took sixty and failed: sixty are marked, counted and logged; the rest are planned again next time.
  assert.deepEqual([out.took, out.asked, st.today, st.taken.size, d.logged.length], [450, 60, 60, 60, 60]);
  assert.deepEqual(Object.keys(d.logged[0]), ["at", "kind", "key", "page", "reward", "rank", "parent", "hash", "snapshot", "frontier"]);
  assert.deepEqual(d.logged.map((r) => r.rank).slice(0, 3), [0, 1, 2]);
});

test("with little room nothing is planned, and the queue's own waiting jobs count against the room", async () => {
  const st = seeded(); const { d, io } = deps({ waiting: Array.from({ length: LEVERS.queue - 40 }, (_, i) => ({ endpoint: "collection_items", params: { fan_id: 5_000 + i } })) });
  const out = await cycle(st, io, T0);
  assert.deepEqual([out.asked, d.sent[0].jobs.length, d.sent[0].status.waiting], [0, 0, LEVERS.queue - 40]);
  const more = deps({ waiting: Array.from({ length: 900 }, (_, i) => ({ endpoint: "collection_items", params: { fan_id: 5_000 + i } })) });
  await cycle(seeded(), more.io, T0);
  assert.equal(more.d.sent[0].jobs.length, 100);
});

test("the operator's levers reach the plan each cycle", async () => {
  const { d, io } = deps({ levers: { queue: 200 } });
  await cycle(seeded(), io, T0);
  assert.equal(d.sent[0].jobs.length, 200);
  assert.equal(d.sent[0].status.levers.queue, 200);
});

test("at the day's rollover (UTC) the listed fans are read again, what failed may be asked again, and the day's counts start over", async () => {
  const st = seeded(); st.day = "2026-12-02"; st.today = 77; st.sampled = 5;
  st.taken.add(tkey("page", 100, 0));   // asked yesterday, neither waiting nor answered: it failed
  st.taken.add(tkey("page", 101, 0));   // still waiting
  const { io } = deps({ listed: [7, 8], waiting: [{ endpoint: "collection_items", params: { fan_id: 101 } }], reply: () => ({ ids: [] }) });
  const out = await cycle(st, io, T0);
  assert.equal(out.rolled, true);
  assert.deepEqual([[...st.person], st.day, st.today, st.sampled], [[7, 8], "2026-12-03", 0, 0]);
  assert.deepEqual([st.taken.has(tkey("page", 100, 0)), st.taken.has(tkey("page", 101, 0))], [false, true]);
  assert.equal((await cycle(st, io, T0 + 3_600_000)).rolled, false);
});

test("at a start, what is still waiting in the queue counts as asked, so a pick made after the last save is not made twice", () => {
  const st = seeded(); st.paged.set(200, { pages: 3, token: "t", more: true, first_at: 111, deep_tokens: new Set() });
  retake(st, [{ endpoint: "collection_items", params: { fan_id: 150 } }, { endpoint: "collection_items", params: { fan_id: 200 } }, { endpoint: "collection_items", params: { fan_id: 200, older_than_token: "t" } },
    { endpoint: "tralbum_details", params: { band_id: 1, tralbum_type: "a", tralbum_id: 9 } }, { endpoint: "collectors", params: { tralbum_type: "t", tralbum_id: 4 } }]);
  assert.deepEqual([...st.taken].sort(), [tkey("depth", 200, 3), tkey("details", "a9", 0), tkey("list", "t4", 0), tkey("page", 150, 0), tkey("page", 200, 0), tkey("refresh", 200, 111)].sort());
});

/** A bucket that is a folder. */
function folderBucket() {
  const dir = tmp(); const f = (k) => path.join(dir, k.replace(/\//g, "__"));
  return { dir, keys: () => fs.readdirSync(dir).map((n) => n.replace(/__/g, "/")).sort(),
    put: async (key, from) => { fs.writeFileSync(f(key), Buffer.isBuffer(from) ? from : fs.readFileSync(from.file)); return { created: true }; },
    get: async (key, { to = null } = {}) => { if (!fs.existsSync(f(key))) return null; if (to) { fs.copyFileSync(f(key), to); return { size: 1 }; } return fs.readFileSync(f(key)); } };
}

test("once a day the state and the log are copied to the bucket under the weekday's name; a start with no state takes the newest copy back (024 AC-22)", async () => {
  const dir = tmp(); const bucket = folderBucket(); const file = path.join(dir, "state.bin"); const log = path.join(dir, "log.csv");
  const st = seeded(); fs.writeFileSync(log, "at,kind\n1,page\n");
  await upkeep({ st, file, log, bucket, now: T0, rolled: true, n: 1 });   // 2026-12-03 is a Thursday: day 4
  assert.deepEqual(bucket.keys(), ["planner/latest.json", "planner/log.csv", "planner/state-4.bin"]);
  assert.ok(fs.existsSync(path.join(dir, "state.prev.bin")) === false);   // nothing to keep yet: this was the first save
  st.today = 9; await upkeep({ st, file, log, bucket, now: T0 + 86_400_000, rolled: true, n: 2 });
  assert.equal(loadState(path.join(dir, "state.prev.bin")).today, 0);      // yesterday's, kept beside it
  assert.ok(bucket.keys().includes("planner/state-5.bin"));
  fs.rmSync(file);
  const back = await restore({ file, bucket });
  assert.equal(back.today, 9);
  assert.ok(fs.existsSync(file));
  assert.equal(await restore({ file: path.join(dir, "other.bin"), bucket: folderBucket() }), null);   // nothing anywhere
  // What comes from the bucket is used only if it is a planner's state: the bucket is shared with the night's runners.
  const odd = folderBucket(); const v8 = await import("node:v8");
  await odd.put("planner/latest.json", Buffer.from(JSON.stringify({ key: "planner/state-1.bin" }))); await odd.put("planner/state-1.bin", v8.serialize({ paged: [], taken: "x" }));
  assert.equal(await restore({ file: path.join(dir, "odd.bin"), bucket: odd }), null);
  assert.equal(fs.existsSync(path.join(dir, "odd.bin")), false);
});

test("between rollovers the state is saved every sixth cycle only, and never copied; a bucket that is away costs nothing", async () => {
  const dir = tmp(); const file = path.join(dir, "state.bin"); const st = seeded();
  const bucket = { put: async () => { throw new Error("away"); }, get: async () => null };
  for (let n = 1; n <= 5; n++) await upkeep({ st, file, log: path.join(dir, "log.csv"), bucket, now: T0, rolled: false, n });
  assert.equal(fs.existsSync(file), false);
  await upkeep({ st, file, log: path.join(dir, "log.csv"), bucket, now: T0, rolled: false, n: 6 });
  assert.equal(fs.existsSync(file), true);
  await upkeep({ st, file, log: path.join(dir, "log.csv"), bucket, now: T0, rolled: true, n: 7 });   // the copy fails; the save stands
  assert.deepEqual(loadState(file), st);
});

// Task B.1: the Mac's state, out of its pickle (ml/policies/ring1/export_state.py) and into the server's own form.
test("the Python planner's state comes over field for field, and both sides count the same", { timeout: 30_000 }, async () => {
  const { execFileSync } = await import("node:child_process"); const { importState } = await import("./planner-run.mjs");
  const dir = tmp();
  const py = JSON.parse(execFileSync("python3", ["-B", new URL("../ml/policies/ring1/export_state.py", import.meta.url).pathname, "--self-check", dir], { encoding: "utf8" }));
  const { st, counts } = await importState(dir);
  assert.deepEqual(counts, py);
  assert.deepEqual(st.paged, new Map([[100, { pages: 2, token: "1:2:a::", more: true, first_at: 11, deep_tokens: new Set(["t1"]), rate: 0.5 }], [101, { pages: 1, token: null, more: false, first_at: 12, deep_tokens: new Set() }]]));
  assert.deepEqual([st.appear, st.ring1, st.holders, st.supporters, st.bands], [new Map([[200, 2], [201, 1]]), new Map([[200, 3]]), new Map([["a1", 4], ["t2", 1]]), new Map([["a1", 9], ["t2", null]]), new Map([["a1", 55]])]);
  assert.deepEqual(st.members, new Map([["a1", [200, 201]]]));
  assert.deepEqual([[...st.own], [...st.mine], [...st.listed], [...st.detailed], [...st.taken].sort()], [["a1"], ["a1"], ["a1"], ["t2"], [tkey("details", "a1", 0), tkey("page", 200, 0)]]);
  assert.deepEqual([st.snapshot, st.since, st.last_id, st.day, st.today, st.sampled, st.rates_seeded, [...st.person]], ["crawl-x.db", 5, 99, "2026-12-02", 3, 1, true, [7]]);
  assert.deepEqual(Object.keys(st).sort(), [...Object.keys(empty()), "mine", "person", "sampled", "rates_seeded"].filter((k, i, a) => a.indexOf(k) === i).sort());
  fs.rmSync(dir, { recursive: true });
});

// ---- the users (spec 029) ----
test("a named user is found on a held buyer list, starts with the items of the pages already stored, and is one of the users from then on (029 AC-1, AC-2)", async () => {
  const st = seeded();
  const stored = { endpoint: "collection_items", outcome: "ok", body: { items: [{ tralbum_type: "a", tralbum_id: 1 }, { tralbum_type: "a", tralbum_id: 9 }, { tralbum_type: "t" }] } };
  const { d, io } = deps({ users: [{ name: "minim" }, { name: "nobody" }, { fan_id: 9 }], names: { minim: 42 }, pages: { 42: [stored] } });
  await cycle(st, io, T0);
  assert.deepEqual([...st.users].map(([f, u]) => [f, u.name, [...u.items]]), [[7, null, ["a1"]], [42, "minim", ["a1", "a9"]], [9, null, []]]);
  assert.deepEqual([[...st.person], [...st.unknown], st.own.has("a9")], [[7, 42, 9], ["nobody"], true]);
  const { status, jobs } = d.sent[0];
  assert.deepEqual(status.unknown, ["nobody"]);
  // minim shares a1 with the listed fan: its buyers count for both, and are asked once.
  assert.deepEqual(status.users.map((u) => [u.fan, u.name, u.frontier]), [[7, null, 300], [9, null, 0], [42, "minim", 300]]);
  assert.equal(jobs.filter((j) => j.endpoint === "collection_items" && !j.pages).length, 300);
  assert.deepEqual(jobs.filter((j) => j.pages === 100).map((j) => [j.endpoint, j.params.fan_id]).sort(), [["collection_items", 42], ["collection_items", 7], ["collection_items", 9], ["wishlist_items", 42], ["wishlist_items", 7], ["wishlist_items", 9]].sort());
  assert.ok(jobs.some((j) => j.endpoint === "collectors" && j.params.tralbum_id === 9));   // minim's other item: its buyer list
  // A name no list holds is looked for once a day, not every cycle; a user taken off the list is no longer planned for.
  assert.equal(d.scans, 2);
  d.users = [{ fan_id: 9 }];
  await cycle(st, io, T0 + 300_000);
  assert.equal(d.scans, 2);
  assert.deepEqual([[...st.users.keys()], [...st.person], [...st.unknown]], [[7, 9], [7, 9], []]);
  d.users = [{ name: "nobody" }]; st.unknown.add("nobody");
  await cycle(st, io, T0 + 600_000); assert.equal(d.scans, 2);
  await cycle(st, io, T0 + 86_400_000); assert.equal(d.scans, 3);
});

test("syncUsers gives what the planner held to the listed fans it finds the first time, and to nobody after", () => {
  const st = seeded(); const { io } = deps({ listed: [7] });
  syncUsers(st, io, false);
  assert.deepEqual([...st.users.get(7).items], ["a1"]);
  io.listed = () => [7, 8];
  syncUsers(st, io, false);
  assert.deepEqual([...st.users.get(8).items], []);
});

test("a state from before lists were read again takes their dates off the stored lists, once; a re-read still waiting at a start is not asked twice (029 AC-8)", async () => {
  const DAY = 86_400_000; const first = T0 - 40 * DAY; const at = first + 5 * DAY; let walks = 0;
  const st = seeded(); delete st.young; st.users = new Map([[7, { name: null, items: new Set(["a1"]) }]]);
  const { d, io } = deps(); io.lists = function* () { walks++; yield { params: { tralbum_type: "a", tralbum_id: 1 }, fetched_at: at, body: { thumbs: [{ fan_id: 100, mod_date: new Date(first).toUTCString().slice(5) }] } }; };
  await cycle(st, io, T0); await cycle(st, io, T0);
  assert.equal(walks, 1);
  assert.deepEqual(d.sent.map((x) => x.jobs.filter((j) => j.endpoint === "collectors").map((j) => [j.params.tralbum_id, j.max_age_s])), [[[1, 86_400]], []]);
  const back = seeded(); back.young.set("a1", { first, at });
  retake(back, [{ endpoint: "collectors", params: { tralbum_type: "a", tralbum_id: 1 } }]);
  assert.ok(back.taken.has(tkey("list", "a1", at)));
});
