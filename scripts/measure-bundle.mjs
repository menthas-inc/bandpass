// AC-15: the content-script bundle is measured on every production build.
// Above 200 KB minified, preact/compat is adopted before 002 (docs/tech/decisions.md).
import { readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dir = path.join(root, ".output/chrome-mv3/content-scripts");
const LIMIT = 200 * 1024;
let over = false;
for (const f of readdirSync(dir).filter((f) => f.endsWith(".js"))) {
  const size = statSync(path.join(dir, f)).size;
  console.log(`content script ${f}: ${(size / 1024).toFixed(1)} KB minified`);
  if (size > LIMIT) over = true;
}
if (over) console.warn(`over ${LIMIT / 1024} KB: adopt preact/compat before 002 (AC-15).`);
