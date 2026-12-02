// The compacted copy: every table copied, bodies trimmed and deflated, and verify catches a changed row.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Queue, readBody } from "../../server/queue.mjs";
import { RateController } from "../../server/rate.mjs";
import { build, verify } from "./compact.mjs";

test("build copies every table and trims and deflates bodies; verify passes, then catches a changed row; build never overwrites", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "compact-")), src = path.join(dir, "a.db"), dst = path.join(dir, "b.db");
  const db = new DatabaseSync(src); new Queue(db, new RateController());   // the service's schema
  const page = JSON.stringify({ items: [{ tralbum_type: "a", tralbum_id: 2, token: "1:2:a::", why: "review", listen_in_app_url: "x" }], more_available: false });
  db.prepare("insert into responses(endpoint, key, params, fetched_at, status, ms, outcome, body) values (?,?,?,?,?,?,?,?)").run("collection_items", "k", "{}", 1, 200, 5, "ok", page);
  db.prepare("insert into responses(endpoint, key, params, fetched_at, status, ms, outcome, body) values (?,?,?,?,?,?,?,?)").run("band_details", "k2", "{}", 2, 404, 5, "client", "not found");
  db.prepare("insert into calls(at, outcome, status, ms) values (1, 'ok', 200, 5)").run();
  db.close();
  build(src, dst, () => {});
  assert.ok(verify(src, dst, () => {}));
  const out = new DatabaseSync(dst, { readOnly: true });
  const rows = out.prepare("select body from responses order by id").all();
  assert.deepEqual(JSON.parse(readBody(rows[0].body)).items[0], { tralbum_type: "a", tralbum_id: 2, token: "1:2:a::" });
  assert.equal(readBody(rows[1].body), "not found");
  assert.equal(out.prepare("select count(*) n from calls").get().n, 1);
  out.close();
  const bad = new DatabaseSync(dst); bad.prepare("update calls set ms = 6").run(); bad.close();
  assert.throws(() => verify(src, dst, () => {}), /calls rowid 1: ms differs/);
  assert.throws(() => build(src, dst, () => {}), /exists/);
});

test("a database whose bodies were let go (006 slice E) is refused: a removed body must never be stored again as an answer", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "compact-")), src = path.join(dir, "a.db"), dst = path.join(dir, "b.db");
  const db = new DatabaseSync(src); new Queue(db, new RateController());
  db.prepare("insert into responses(endpoint, key, params, fetched_at, status, ms, outcome, body) values (?,?,?,?,?,?,?,?)").run("band_details", "k", "{}", 1, 200, 5, "ok", "");
  db.close();
  assert.throws(() => build(src, dst, () => {}), /removed/);
  assert.equal(fs.existsSync(dst), false);
});
