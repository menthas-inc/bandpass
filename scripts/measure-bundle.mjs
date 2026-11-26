// AC-15: the content-script bundle is measured on every production build.
// The line was 200 KB while React was the fallback question; preact/compat landed in 003.
// Since 005 the line was 256 KB; 009 moved it to 300 KB with the block, the panel, the model and the pass in the one script (docs/tech/decisions.md, 2026-09-10). The per-page split is the next saving; crossing this line means splitting, not warning.
// 2026-09-10 night: the content script is split by page (feed, fan pages, discover, the watcher on artists' pages); each file is measured on its own.
// 2026-11-26: the line moves to 350 KB, the person's call; feed.js had been over 300 since 2026-10-31 (332 KB) and CI red with it (docs/tech/decisions.md).
import { readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dir = path.join(root, "dist/chrome-mv3/content-scripts");
const LIMIT = 350 * 1024;
let over = false;
for (const f of readdirSync(dir).filter((f) => f.endsWith(".js"))) {
  const size = statSync(path.join(dir, f)).size;
  console.log(`content script ${f}: ${(size / 1024).toFixed(1)} KB minified`);
  if (size > LIMIT) over = true;
}
if (over) { console.error(`over ${LIMIT / 1024} KB: split the content script by page before adding more (AC-15).`); process.exitCode = 1; }
