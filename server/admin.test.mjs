// The operator's commands that reach the bucket (spec 022); the rest are tested in state.test.mjs.
// Run: node --test "server/**/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { Archive } from "./archive.mjs";
import { State } from "./state.mjs";
import { run } from "./admin.mjs";
import { row } from "./fixtures.mjs";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Links } from "./serve.mjs";

const world = () => { const archive = new Archive(new DatabaseSync(":memory:")); archive.store(Array.from({ length: 20 }, (_, i) => row(i + 1))); return { archive, state: new State(new DatabaseSync(":memory:")) }; };
const bucketOf = (archive, over = {}) => {
  const c = archive.check(0, 999); const o = new Map([["v1/c000000.db", Buffer.from("x")], ["v1/c000000.json", Buffer.from(JSON.stringify({ from: 0, to: 999, count: c.count, rollup: c.sha, ...over }))]]);
  return { get: async (k) => o.get(k) ?? null, list: async (p) => [...o].filter(([k]) => k.startsWith(p)).map(([key, b]) => ({ key, size: b.length })) };
};

test("check-bucket prints the bucket and the server side by side and answers 0 only when they agree", async () => {
  const { archive, state } = world(); const said = [];
  assert.equal(await run(["check-bucket"], { archive, state, bucket: bucketOf(archive), out: (l) => said.push(l) }), 0);
  assert.equal(said.length, 3); assert.match(said[0], /^The bucket: 1 chunks, 20 answers/); assert.match(said[1], /^The server: /); assert.equal(said[2], "They agree.");
  assert.equal(await run(["check-bucket"], { archive, state, bucket: bucketOf(archive, { rollup: "another" }), out: () => {} }), 1);
});

test("check-bucket with no bucket set, or one that fails, says so and answers 2", async () => {
  const { archive, state } = world(); const said = [];
  assert.equal(await run(["check-bucket"], { archive, state, bucket: null, out: (l) => said.push(l) }), 2); assert.match(said[0], /no bucket is set/i);
  assert.equal(await run(["check-bucket"], { archive, state, bucket: { get: async () => null, list: async () => { throw new Error("bucket: LIST v1/: 403"); } }, out: (l) => said.push(l) }), 2);
  assert.equal(said.at(-1), "bucket: LIST v1/: 403");
});

// ---- slice C: the operator's commands for the jobs ----
const volume = (t) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), "admin-")); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };
const R1 = "n-20261125-00000001", R2 = "n-20261126-00000002";

test("a fan removed leaves every kept folder at once, and is listed again like anyone", async (t) => {
  const { archive, state } = world(); const d = volume(t); new Links(d, () => {}).migrate(); state.addFan("someone", 5); state.addFan("other", 6);
  for (const f of ["recs.own/5.json", "scenes.own/5.json", `taken/lists/${R1}/5.json`, `taken/scenes/${R2}/5.json`, `taken/lists/${R1}/6.json`]) { fs.mkdirSync(path.dirname(path.join(d, f)), { recursive: true }); fs.writeFileSync(path.join(d, f), "x"); }
  new Links(d, () => {}).swap("lists", R1);     // in serve the own folders are not behind the links, and still kept
  assert.equal(await run(["delete-fan", "5"], { archive, state, dataDir: d, out: () => {} }), 0);
  assert.deepEqual(fs.readdirSync(d, { recursive: true }).filter((p) => p.endsWith(".json") && !/^(recs|scenes|like)\//.test(p)).sort(), [path.join("taken/lists", R1, "6.json")]);
  assert.equal(await run(["add-fan", "someone", "5"], { archive, state, out: () => {} }), 0); assert.deepEqual(state.fanIds().sort(), [5, 6]);
});

test("ask night|train writes an ask by hand and says its run; only where the jobs are on", async () => {
  const { archive, state } = world(); const said = []; const asked = []; const ask = { write: async (k) => { asked.push(k); return { run: `${k[0]}-20261125-0000000a`, upto: 1999 }; } };
  assert.equal(await run(["ask", "night"], { archive, state, ask, out: (l) => said.push(l) }), 0); assert.equal(await run(["ask", "train"], { archive, state, ask, out: (l) => said.push(l) }), 0);
  assert.deepEqual(asked, ["night", "train"]); assert.deepEqual(said, ["Asked n-20261125-0000000a, up to answer 1999.", "Asked t-20261125-0000000a, up to answer 1999."]);
  assert.equal(await run(["ask", "lunch"], { archive, state, ask, out: () => {} }), 2); assert.equal(await run(["ask", "night"], { archive, state, ask: null, out: (l) => said.push(l) }), 2); assert.match(said.at(-1), /not on/);
  assert.equal(await run(["ask", "night"], { archive, state, ask: { write: async () => { throw new Error("ask: the backlog is not whole in the bucket"); } }, out: (l) => said.push(l) }), 2); assert.match(said.at(-1), /backlog/);
});

test("back <kind> puts the one before in service, from the server's own disk", async (t) => {
  const { archive, state } = world(); const d = volume(t); const links = new Links(d, () => {}); links.migrate(); const said = [];
  for (const [id, at] of [[R1, 1], [R2, 2]]) { state.addRun({ id, kind: "night", version: 1, askedAt: at, upto: 999 }); fs.mkdirSync(path.join(d, "taken/lists", id), { recursive: true }); fs.writeFileSync(path.join(d, "taken/lists", id, "5.json"), id); }
  links.swap("lists", R2); assert.equal(await run(["back", "lists"], { archive, state, dataDir: d, out: (l) => said.push(l) }), 0); assert.equal(fs.readFileSync(path.join(d, "recs/5.json"), "utf8"), R1); assert.equal(said.at(-1), `lists: ${R1} is in service again.`);
  assert.equal(await run(["back", "lists"], { archive, state, dataDir: d, out: (l) => said.push(l) }), 2); assert.match(said.at(-1), /nothing before/);
  assert.equal(await run(["back", "recs"], { archive, state, dataDir: d, out: (l) => said.push(l) }), 2);
  // Spec 025: the vectors are a kind like the others.
  assert.equal(await run(["back", "vectors"], { archive, state, dataDir: d, out: (l) => said.push(l) }), 2); assert.match(said.at(-1), /nothing before what serves vectors/);
});

test("misfits prints every one as a line of JSON, a reason's own line breaks inside it", async () => {
  const w = world(), lines = []; w.state.addFan("a", 1); w.state.misfitsAdd(1, [[4, "UK bass", "a10", 7, 5, "two\nlines"]]);
  assert.equal(await run(["misfits"], { ...w, out: (l) => lines.push(l) }), 0);
  assert.deepEqual(lines, ['{"fan":"a","scene":4,"name":"UK bass","key":"a10","track":7,"at":5,"reason":"two\\nlines"}']);
});
