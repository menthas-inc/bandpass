// The newest dataset release, fetched from the Bandpass server (spec 006 slice E, AC-35): what research reads once the Mac
// has let go of its answer bodies. Unpacked into the folder named on the command line, as <folder>/vN; every file is
// checked against the release's own manifest; a release already there is never overwritten.
//   node ml/crawler/release.mjs <folder>
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { pathToFileURL } from "node:url";
import { readConfig } from "./upload.mjs";

const sha256 = async (file) => { const h = createHash("sha256"); for await (const c of fs.createReadStream(file)) h.update(c); return h.digest("hex"); };

/** The archive `GET /dataset/latest` streams, into `dir`. `{ version, files, dir }`, or an error with nothing left in `dir`. */
export async function unpack(archive, dir) {
  fs.mkdirSync(dir, { recursive: true });
  const tmp = fs.mkdtempSync(path.join(dir, ".release-"));
  try {
    const tar = spawn("tar", ["-xf", "-", "-C", tmp], { stdio: ["pipe", "ignore", "ignore"] });
    const done = new Promise((r) => tar.on("close", r));
    await pipeline(archive, tar.stdin);
    if (await done) throw new Error("the archive could not be unpacked");
    const names = fs.readdirSync(tmp);
    if (names.length !== 1 || !/^v\d+$/.test(names[0])) throw new Error("the archive is not one release");
    const from = path.join(tmp, names[0]), to = path.join(dir, names[0]);
    const { files } = JSON.parse(fs.readFileSync(path.join(from, "manifest.json"), "utf8"));
    for (const [name, f] of Object.entries(files)) if (await sha256(path.join(from, name)) !== f.sha256) throw new Error(`${name} is not the file the manifest names`);
    if (fs.existsSync(to)) throw new Error(`${to} exists: refusing to overwrite`);
    fs.renameSync(from, to);
    return { version: names[0], files: Object.keys(files).length, dir: to };
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dir = process.argv[2]; const cfg = readConfig();
  if (!dir) { console.error("usage: node ml/crawler/release.mjs <folder>"); process.exit(2); }
  if (!cfg) { console.error("No server is set (~/.config/bandpass/upload.env)."); process.exit(2); }
  try {
    const r = await fetch(`${cfg.server}/dataset/latest`, { redirect: "error", headers: { Authorization: `Bearer ${cfg.key}` } });
    if (r.status !== 200) throw new Error(r.status === 404 ? "the server has no release yet" : `the server answered ${r.status}`);
    const out = await unpack(Readable.fromWeb(r.body), path.resolve(dir));
    console.log(`${out.version}: ${out.files} files, each the one its manifest names, in ${out.dir}`);
  } catch (e) { console.error(e.message); process.exit(1); }
}
