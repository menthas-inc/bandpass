// No em-dash in anything public: the manifest, the kit, the content script, the popup (BRAND.md, Naming and legal).
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const roots = ["src", "entrypoints", ".claude/skills/bandpass-design/kit"];
const ext = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".css", ".html"]);
function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    if (name === "__fixtures__" || name === "node_modules") continue;
    if (statSync(p).isDirectory()) walk(p, out);
    // The kit's card and overview pages are design documentation, not shipped.
    else if (ext.has(path.extname(p)) && !/\.test\.[jt]sx?$/.test(p) && !/kit\/.*\.html$/.test(p)) out.push(p);
  }
  return out;
}
// Comments are not shipped; strings are. Strip both comment forms before looking.
const stripComments = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/[^\n]*/g, "$1").replace(/<!--[\s\S]*?-->/g, "");

describe("public copy", () => {
  it("carries no em-dash outside comments", () => {
    const hits = roots.flatMap((r) => walk(path.resolve(process.cwd(), r))).filter((f) => stripComments(readFileSync(f, "utf8")).includes("\u2014"));
    expect(hits.map((f) => path.relative(process.cwd(), f))).toEqual([]);
  });
});
