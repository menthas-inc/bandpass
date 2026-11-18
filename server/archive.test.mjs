// The archive (spec 006 slice A): every crawl answer once, by the Mac's own response id, with a checksum of its text.
// Run: node --test "server/**/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { Archive } from "./archive.mjs";
import { sha, batchSha } from "./wire.mjs";
import { row } from "./fixtures.mjs";

const fresh = () => new Archive(new DatabaseSync(":memory:"));
test("stores a batch and answers its count, last id and checksum", () => {
  const a = fresh(); const rows = [row(1), row(2), row(5)];
  assert.deepEqual(a.store(rows), { stored: 3, known: 0, maxId: 5, sha: batchSha(rows) });
  assert.deepEqual(a.status(), { maxId: 5, count: 3 });
});

test("the same batch again stores nothing and answers the same checksum", () => {
  const a = fresh(); const rows = [row(1), row(2), row(5)];
  a.store(rows);
  assert.deepEqual(a.store(rows), { stored: 0, known: 3, maxId: 5, sha: batchSha(rows) });
  assert.equal(a.status().count, 3);
});

test("a known id with another checksum is a conflict and nothing of the batch is stored", () => {
  const a = fresh(); a.store([row(1)]);
  assert.throws(() => a.store([row(2), row(1, "another answer")]), (e) => e.status === 409 && /1/.test(e.message));
  assert.deepEqual(a.status(), { maxId: 1, count: 1 });
});

test("a row whose text does not hash to its checksum refuses the whole batch", () => {
  const a = fresh();
  assert.throws(() => a.store([row(1), row(2, "x", { sha: sha("y") })]), (e) => e.status === 400);
  assert.equal(a.status().count, 0);
});

test("keeps the requesters and the priority, and the text can be read back", () => {
  const a = fresh(); a.store([row(7, '{"a":1}', { requesters: ["round0-person", "ring1"], priority: 9 }), row(8, "{}", { requesters: [], priority: null })]);
  assert.deepEqual(a.get(7), { id: 7, endpoint: "band_details", outcome: "ok", requesters: ["round0-person", "ring1"], priority: 9, text: '{"a":1}', sha: sha('{"a":1}') });
  assert.deepEqual(a.get(8).requesters, []);
  assert.equal(a.get(8).priority, null);
});

test("refuses a malformed row, an empty batch and more than 500 rows", () => {
  const a = fresh();
  for (const bad of [row(0), row(1.5), row(1, "x", { endpoint: "" }), row(1, "x", { outcome: "rate" }), row(1, "x", { sha: "abc" }), row(1, "x", { body: "!!not base64 deflate" }), row(1, "x", { requesters: "ring1" }), row(1, "x", { params: 5 })])
    assert.throws(() => a.store([bad]), (e) => e.status === 400);
  assert.throws(() => a.store([]), (e) => e.status === 400);
  assert.throws(() => a.store(Array.from({ length: 501 }, (_, i) => row(i + 1))), (e) => e.status === 400);
  assert.throws(() => a.store([row(2), row(2)]), (e) => e.status === 400);
  assert.equal(a.status().count, 0);
});

test("an answer that inflates past the cap is refused", () => {
  const a = fresh(); const big = "a".repeat(65 * 1024 * 1024);
  assert.throws(() => a.store([row(1, big)]), (e) => e.status === 400);
});

test("a batch whose answers inflate past the batch's budget is refused whole", () => {
  const a = new Archive(new DatabaseSync(":memory:"), { maxBatchText: 1_000 });
  assert.throws(() => a.store([row(1, "a".repeat(600)), row(2, "b".repeat(600))]), (e) => e.status === 400 && /batch/.test(e.message));
  assert.equal(a.status().count, 0);
  assert.equal(a.store([row(1, "a".repeat(600))]).stored, 1);
});
