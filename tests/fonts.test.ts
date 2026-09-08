import { statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const files = ["InterTight-600.woff2", "Inter.woff2", "IBMPlexMono-400.woff2"];

describe("bundled fonts", () => {
  it.each(files)("%s exists and is small", (f) => {
    const size = statSync(path.resolve(process.cwd(), "public/fonts", f)).size;
    expect(size).toBeGreaterThan(1000);
    expect(size).toBeLessThan(60_000);
  });
});
