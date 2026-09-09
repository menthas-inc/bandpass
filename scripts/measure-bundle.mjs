// AC-15: the content-script bundle is measured on every production build.
// The line was 200 KB while React was the fallback question; preact/compat landed in 003.
// Since 005 the line is 256 KB (docs/tech/decisions.md, 2026-09-09); crossing it means splitting, not warning.
import { readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dir = path.join(root, "dist/chrome-mv3/content-scripts");
const LIMIT = 256 * 1024;
let over = false;
for (const f of readdirSync(dir).filter((f) => f.endsWith(".js"))) {
  const size = statSync(path.join(dir, f)).size;
  console.log(`content script ${f}: ${(size / 1024).toFixed(1)} KB minified`);
  if (size > LIMIT) over = true;
}
if (over) { console.error(`over ${LIMIT / 1024} KB: split the content script by page before adding more (AC-15).`); process.exitCode = 1; }
