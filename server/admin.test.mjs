// The operator's commands that reach the bucket (spec 022); the rest are tested in state.test.mjs.
// Run: node --test "server/**/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { Archive } from "./archive.mjs";
import { State } from "./state.mjs";
import { run } from "./admin.mjs";
import { row } from "./fixtures.mjs";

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
