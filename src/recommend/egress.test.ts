// BP-6 for this feature (009 AC-18): no console line, stored diagnostic or event in src/recommend or the
// worker's hub interpolates a key, a title, an artist, a slug or a fan id. The rate-limit record's shape
// (counts and times) is the model; anything else must stay a kind or a count.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const files = [...readdirSync(path.resolve(process.cwd(), "src/recommend")).filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f)).map((f) => path.resolve(process.cwd(), "src/recommend", f)), path.resolve(process.cwd(), "src/worker/recommend.ts")];

describe("no content in diagnostics (009 AC-18)", () => {
  it.each(files.map((f) => path.relative(process.cwd(), f)))("%s", (rel) => {
    const text = readFileSync(path.resolve(process.cwd(), rel), "utf8");
    for (const m of text.matchAll(/console\.(debug|log|warn|error)\(([^)]*)\)/g)) {
      expect(m[2], `${rel}: ${m[0]}`).not.toMatch(/\$\{[^}]*\b(key|title|artist|slug|fanId|username|url|name)\b[^}]*\}/);
    }
    expect(text).not.toMatch(/console\.(debug|log|warn|error)\([^)]*\b(title|artist|slug|username)\b/);
  });
});
