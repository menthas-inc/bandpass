// BP-6 for this feature (009 AC-18): no console line, stored diagnostic or event in src/recommend or the
// worker's hub interpolates a key, a title, an artist, a slug or a fan id. The rate-limit record's shape
// (counts and times) is the model; anything else must stay a kind or a count.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const inDir = (d: string) => readdirSync(path.resolve(process.cwd(), d)).filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f)).map((f) => path.resolve(process.cwd(), d, f));
// 013: the collection tab reads another fan's whole collection; its diagnostics carry kinds and counts too.
const files = [...inDir("src/collection"), ...readdirSync(path.resolve(process.cwd(), "src/recommend")).filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f)).map((f) => path.resolve(process.cwd(), "src/recommend", f)), ...["src/worker/recommend.ts", "src/worker/taste.ts", "src/taste/client.ts", "src/host/band.ts", "src/feed/releaseCache.ts", "src/scheduler/executor.ts", "src/scheduler/job.ts", "src/host/fan.ts", "src/feed/wiring.ts", "src/rail/controller.ts", /** 019 */ "src/host/search.ts", /* 023 security review: the server's list, with its titles and reasons, passes through these */ "src/sync/lists.ts", "src/sync/note.ts", "src/sync/heard.ts"].map((f) => path.resolve(process.cwd(), f))];

describe("no content in diagnostics (009 AC-18)", () => {
  it.each(files.map((f) => path.relative(process.cwd(), f)))("%s", (rel) => {
    const text = readFileSync(path.resolve(process.cwd(), rel), "utf8");
    // Every diagnostic call site: the console directly, or the file's own `debug(...)` wrapper. Template holes may carry counts and kinds, never content.
    for (const m of text.matchAll(/\b(?:console\.(?:debug|log|warn|error)|debug)\((`(?:[^`\\]|\\.)*`|"[^"]*"|'[^']*')/g)) {
      expect(m[1], `${rel}: ${m[0].slice(0, 80)}`).not.toMatch(/\$\{[^}]*\b(key|title|artist|slug|fanId|username|url|fanName|storyKey|releaseUrl|band|bandName|label|labelName|tag|reason|seed|address|query|searchText|href|draft|link)\b[^}]*\}/);
    }
  });
});
