// The snapshot the agents and the nightly read (2026-11-10). It used to be `vacuum into`, which rewrote 5.8 GB row by row
// and rebuilt every index: 30 to 75 minutes with the service blocked. Now it clones the file and its WAL (APFS: milliseconds,
// and no disk until the live file moves on; elsewhere a plain copy), then folds the WAL into the clone.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";

// Node's COPYFILE_FICLONE copies in full on macOS (5.4 GB in 4 s, 2026-11-10); `cp -c` is clonefile(2): 5 ms, no disk.
const clone = (from, to) => {
  if (fs.existsSync(to)) throw new Error(`${to} exists`);
  try { execFileSync("cp", ["-c", from, to], { stdio: "ignore" }); } catch { fs.rmSync(to, { force: true }); fs.copyFileSync(from, to, fs.constants.COPYFILE_EXCL); }
};

/**
 * `db` is the service's own connection, the only writer: called synchronously between its statements, no write lands
 * between the two clones, so the pair is one committed state.
 */
export function snapshot(db, livePath, outPath) {
  db.exec("pragma wal_checkpoint(passive)");   // shrinks the WAL when it can; never waits on a reader
  clone(livePath, outPath);
  if (fs.existsSync(`${livePath}-wal`)) clone(`${livePath}-wal`, `${outPath}-wal`);
  // Readers open snapshots with mode=ro, some from a read-only mount: the copy leaves WAL mode and keeps no side files.
  const copy = new DatabaseSync(outPath);
  try { copy.exec("pragma journal_mode = delete"); } finally { copy.close(); }
}
