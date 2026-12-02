// The removal command (006 slice E, AC-33 and AC-34), on a copy: it says what goes and what stays and does nothing
// without --yes; only a body the server acknowledged more than 30 days ago, with the ledger's checksum and a kept cursor,
// goes; every other value in the database is what it was; no timer runs it before a person has, by hand.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Queue } from "../../server/queue.mjs";
import { RateController } from "../../server/rate.mjs";
import { openLedger, prepare } from "./upload.mjs";
import { letGo } from "./let-go.mjs";

const DAY = 86_400_000; const NOW = 100 * DAY;
/** Five answers: 1 acknowledged 31 days ago; 2 acknowledged 29 days ago; 3 never uploaded; 4 acknowledged under another checksum; 5 with no cursor kept. */
function world(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "let-go-")); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const dbFile = path.join(dir, "crawl.db"), ledgerFile = path.join(dir, "upload.db"), marker = path.join(dir, "let-go.first-hand-run");
  let now = 0; const db = new DatabaseSync(dbFile); const q = new Queue(db, new RateController(), { now: () => now });
  for (let n = 1; n <= 5; n++) { q.enqueue({ endpoint: "band_details", params: { band_id: n }, requester: "r" }); const j = q.next().job; q.result({ id: j.id, status: 200, ms: 10, body: JSON.stringify({ id: n, bio: "x".repeat(n) }) }); now += 1_000; }
  db.exec("update responses set next = null where id = 5");
  const ledger = openLedger(ledgerFile);
  for (const [id, days] of [[1, 31], [2, 29], [4, 31], [5, 31]]) ledger.prepare("insert into uploaded(id, sha, acked_at) values (?,?,?)").run(id, id === 4 ? "another" : prepare(db.prepare("select * from responses where id = ?").get(id)).sha, NOW - days * DAY);
  ledger.close(); db.close();
  const copied = path.join(dir, "backlog.json"); fs.writeFileSync(copied, JSON.stringify({ through: 0 }));
  return { dbFile, ledgerFile, marker, copied, now: NOW, log: () => {}, server: { count: 4, maxId: 5 } };
}
/** Every value of every table, as plain data. */
function dump(file) {
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    return Object.fromEntries(db.prepare("select name from sqlite_master where type = 'table' order by name").all().map(({ name }) =>
      [name, db.prepare(`select * from ${name} order by rowid`).all().map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v instanceof Uint8Array ? Buffer.from(v).toString("hex") : v])))]));
  } finally { db.close(); }
}

test("without --yes it says what it would remove and keep, and the file is byte for byte what it was", (t) => {
  const w = world(t); const before = fs.readFileSync(w.dbFile); const said = [];
  const r = letGo({ ...w, log: (l) => said.push(l) });
  assert.deepEqual(r, { remove: 1, removed: 0, keep: { recent: 1, notUploaded: 1, mismatch: 1, noCursor: 1, notCopied: 0 }, gone: 0 });
  assert.ok(before.equals(fs.readFileSync(w.dbFile)));
  assert.equal(fs.existsSync(w.marker), false);
  const text = said.join("\n");
  assert.match(text, /remove the bodies of 1 answer/); assert.match(text, /keep 4/); assert.match(text, /Nothing was removed/); assert.match(text, /--yes/);
});

test("with --yes, by hand, only the body acknowledged over 30 days ago with the ledger's checksum goes; every other value is what it was", (t) => {
  const w = world(t); const before = dump(w.dbFile);
  assert.equal(letGo({ ...w, yes: true, byHand: true }).removed, 1);
  const expected = structuredClone(before); expected.responses[0].body = "";
  assert.deepEqual(dump(w.dbFile), expected);
  assert.ok(fs.existsSync(w.marker), "the first hand run leaves its marker");
  assert.deepEqual(letGo({ ...w, yes: true, byHand: true }), { remove: 0, removed: 0, keep: { recent: 1, notUploaded: 1, mismatch: 1, noCursor: 1, notCopied: 0 }, gone: 1 });
  assert.deepEqual(dump(w.dbFile), expected);
});

test("nothing is removed before the copy in the bucket is marked done (022 AC-4)", (t) => {
  const w = world(t); fs.rmSync(w.copied); const before = dump(w.dbFile); const said = [];
  assert.throws(() => letGo({ ...w, yes: true, byHand: true }), /not copied to the bucket/);
  assert.deepEqual(dump(w.dbFile), before); assert.equal(fs.existsSync(w.marker), false);
  const dry = letGo({ ...w, log: (l) => said.push(l) }); assert.match(said.join("\n"), /not copied to the bucket/);          // without --yes it only says so
  assert.deepEqual([dry.remove, dry.keep.notCopied], [0, 1], "nothing may go before the copy, and the preview says that too");
  for (const bad of ["", "not json", "{}"]) { fs.writeFileSync(w.copied, bad); assert.throws(() => letGo({ ...w, yes: true, byHand: true }), /not copied/, bad); }
  // Only what the mark covers: an answer past the copied chunks stays.
  fs.writeFileSync(w.copied, JSON.stringify({ through: -1 })); assert.equal(letGo({ ...w, yes: true, byHand: true }).removed, 0);
});

test("a run that is not by hand is refused until a hand run has left its marker", (t) => {
  const w = world(t); const before = dump(w.dbFile);
  assert.throws(() => letGo({ ...w, yes: true, byHand: false }), /by hand/);
  assert.deepEqual(dump(w.dbFile), before);
  letGo({ ...w, yes: true, byHand: true });
  assert.equal(letGo({ ...w, yes: true, byHand: false, now: NOW + 2 * DAY }).removed, 1, "a day later, on a timer: answer 2 is past its 30 days");
});

test("a database that keeps no cursors is refused whole", (t) => {
  const w = world(t);
  const db = new DatabaseSync(w.dbFile); db.exec("alter table responses drop column next"); db.close();
  const before = dump(w.dbFile);
  assert.throws(() => letGo({ ...w, yes: true, byHand: true }), /cursor/);
  assert.deepEqual(dump(w.dbFile), before);
});

test("the server is asked first: when it holds fewer answers than the ledger says, or does not answer, nothing is removed", (t) => {
  const w = world(t); const before = dump(w.dbFile);
  // A server restored from an older backup: the ledger is ahead of it.
  assert.throws(() => letGo({ ...w, yes: true, byHand: true, server: { count: 3, maxId: 4 } }), /server/);
  assert.throws(() => letGo({ ...w, yes: true, byHand: true, server: null }), /server/);
  assert.deepEqual(dump(w.dbFile), before);
  assert.equal(fs.existsSync(w.marker), false);
  assert.equal(letGo({ ...w, server: null }).removed, 0, "what it would do can still be read without the server");
});
