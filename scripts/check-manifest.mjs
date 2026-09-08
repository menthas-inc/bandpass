// The manifest is the permission boundary (BP-5, AC-9). The built manifest must
// equal manifest.expected.json exactly; any difference fails the build.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const built = JSON.parse(readFileSync(path.join(root, ".output/chrome-mv3/manifest.json"), "utf8"));
const expected = JSON.parse(readFileSync(path.join(root, "manifest.expected.json"), "utf8"));

function sort(v) {
  if (Array.isArray(v)) return v.map(sort);
  if (v && typeof v === "object") return Object.fromEntries(Object.keys(v).sort().map((k) => [k, sort(v[k])]));
  return v;
}
const canon = (v) => JSON.stringify(sort(v));
if (canon(built) !== canon(expected)) {
  console.error("manifest differs from manifest.expected.json\n--- built\n" + JSON.stringify(sort(built), null, 2) + "\n--- expected\n" + JSON.stringify(sort(expected), null, 2));
  process.exit(1);
}
console.log("manifest matches manifest.expected.json");
