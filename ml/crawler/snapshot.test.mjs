// The snapshot (2026-11-10): a clone of the live file and its WAL, taken between two writes, holds every committed row,
// stands on its own (no WAL beside it, readable with mode=ro) and gets nothing written after it.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { snapshot } from "./snapshot.mjs";

test("a snapshot holds the rows still in the WAL, stands alone, and misses later writes", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "snap-"));
  const live = path.join(dir, "crawl.db");
  const db = new DatabaseSync(live);
  db.exec("pragma journal_mode = wal; pragma wal_autocheckpoint = 0; create table responses(id integer primary key, body text)");
  const put = db.prepare("insert into responses(body) values (?)");
  for (let i = 0; i < 500; i++) put.run(`row ${i}`);
  assert.ok(fs.statSync(`${live}-wal`).size > 0, "the rows are still in the WAL");
  const out = path.join(dir, "snap.db");
  snapshot(db, live, out);
  put.run("after");
  const copy = new DatabaseSync(out, { readOnly: true });
  assert.equal(copy.prepare("select count(*) n from responses").get().n, 500);
  assert.equal(copy.prepare("pragma journal_mode").get().journal_mode, "delete");
  copy.close();
  assert.equal(fs.existsSync(`${out}-wal`), false);
  assert.equal(db.prepare("select count(*) n from responses").get().n, 501);
  db.close();
  fs.rmSync(dir, { recursive: true });
});
