// The one-time fill of responses.next (006 slice E, AC-33): counts on a dry run and no write, the column and its values on
// a real one, and a check against what the bodies say.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { deflateSync } from "node:zlib";
import { DatabaseSync } from "node:sqlite";
import { fill, check } from "./cursor-fill.mjs";

const OLD = "create table responses(id integer primary key, endpoint text not null, key text not null, params text not null, fetched_at integer not null, status integer not null, ms integer not null, outcome text not null, body text not null)";
function old() {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "cursor-")), "crawl.db");
  const db = new DatabaseSync(file); db.exec(OLD);
  const put = db.prepare("insert into responses(endpoint, key, params, fetched_at, status, ms, outcome, body) values (?,?,?,1,200,5,'ok',?)");
  put.run("collection_items", "a", '{"fan_id":1}', deflateSync(JSON.stringify({ items: [{ token: "5:2:a::" }], more_available: true, last_token: "1:1:a::" })));
  put.run("collection_items", "b", '{"fan_id":2}', deflateSync(JSON.stringify({ items: [{ token: "6:2:a::" }], more_available: false })));
  put.run("collectors", "c", '{"tralbum_type":"a","tralbum_id":5,"token":"t0"}', JSON.stringify({ results: [{ fan_id: 1, token: "t1" }], more_available: true }));   // an old plain row
  put.run("band_details", "d", '{"band_id":3}', "");   // a body already gone
  db.close();
  return file;
}
const rows = (file) => { const db = new DatabaseSync(file, { readOnly: true }); try { return db.prepare("select * from responses order by id").all(); } finally { db.close(); } };

test("a dry run counts what a fill would write and writes nothing", () => {
  const file = old(); const before = fs.readFileSync(file);
  assert.deepEqual(fill(file, { dryRun: true, log: () => {} }), { answers: 4, already: 0, more: 2, end: 1, gone: 1 });
  assert.ok(before.equals(fs.readFileSync(file)));
});

test("a fill adds the column, writes each answer's cursor and leaves every other column as it was; a second run writes nothing", () => {
  const file = old(); const before = rows(file);
  assert.deepEqual(fill(file, { log: () => {} }), { answers: 4, already: 0, more: 2, end: 1, gone: 1 });
  const after = rows(file);
  assert.deepEqual(after.map((r) => r.next), ["5:2:a::", "", "t1", null]);
  assert.deepEqual(after.map((r) => ({ ...r, next: undefined })), before.map((r) => ({ ...r, next: undefined })));
  assert.deepEqual(check(file, { log: () => {} }), { same: 3, differ: 0, missing: 0, gone: 1 });
  assert.deepEqual(fill(file, { log: () => {} }), { answers: 4, already: 3, more: 0, end: 0, gone: 1 });
});

test("the check names an answer whose cursor is not what its body says, and one with a body and no cursor", () => {
  const file = old(); fill(file, { log: () => {} });
  const db = new DatabaseSync(file); db.exec("update responses set next = 'wrong' where id = 1; update responses set next = null where id = 2"); db.close();
  const said = [];
  assert.deepEqual(check(file, { log: (l) => said.push(l) }), { same: 1, differ: 1, missing: 1, gone: 1 });
  assert.match(said.join("\n"), /response 1\b/);
});
