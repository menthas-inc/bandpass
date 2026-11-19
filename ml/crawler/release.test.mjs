// The release download on the Mac (006 slice E, AC-35): unpacked into the folder the caller names, every file checked
// against the manifest, nothing overwritten, nothing left behind when it does not check out.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { unpack } from "./release.mjs";

const tmp = (t) => { const d = fs.mkdtempSync(path.join(os.tmpdir(), "release-")); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; };
/** A release folder on "the server", and its archive as the route streams it. */
function release(t, { v = "v7", lie = false } = {}) {
  const root = tmp(t); fs.mkdirSync(path.join(root, v, "tables"), { recursive: true });
  fs.writeFileSync(path.join(root, v, "tables", "fans.parquet"), "fans");
  const sha = createHash("sha256").update(lie ? "other" : "fans").digest("hex");
  fs.writeFileSync(path.join(root, v, "manifest.json"), JSON.stringify({ version: v, files: { "tables/fans.parquet": { sha256: sha } } }));
  return () => spawn("tar", ["-cf", "-", "-C", root, v], { stdio: ["ignore", "pipe", "ignore"] }).stdout;
}

test("a release is unpacked into the named folder with every file checked against its manifest; a second copy is refused, the first untouched", async (t) => {
  const archive = release(t); const dir = path.join(tmp(t), "releases");
  assert.deepEqual(await unpack(archive(), dir), { version: "v7", files: 1, dir: path.join(dir, "v7") });
  assert.equal(fs.readFileSync(path.join(dir, "v7", "tables", "fans.parquet"), "utf8"), "fans");
  fs.writeFileSync(path.join(dir, "v7", "mine.txt"), "kept");
  await assert.rejects(unpack(archive(), dir), /exists/);
  assert.deepEqual(fs.readdirSync(dir), ["v7"]);
  assert.equal(fs.readFileSync(path.join(dir, "v7", "mine.txt"), "utf8"), "kept");
});

test("a file that is not what the manifest says, or an archive cut short, leaves nothing in the folder", async (t) => {
  const dir = tmp(t);
  await assert.rejects(unpack(release(t, { lie: true })(), dir), /tables\/fans\.parquet/);
  const cut = release(t)(); const half = (async function* () { for await (const c of cut) { yield c.subarray(0, 700); return; } })();
  await assert.rejects(unpack(half, dir));
  assert.deepEqual(fs.readdirSync(dir), []);
});
