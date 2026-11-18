// 009 AC-4: "local-only forever" is a registry with a test, not a sentence. Every storage key prefix,
// bare key and IndexedDB database in src/ is either in NEVER_SYNC or in MIGRATES (006's list).
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { MIGRATES, NEVER_SYNC, isNeverSynced } from "./registry";

const root = path.resolve(process.cwd(), "src");
const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [path.join(dir, e.name)] : []));

/** Every key shape the code writes: `"word:"` prefixes, `` `word:${ `` templates, bare keys in set({ word / "word" }) and get("word"), and const KEYs resolved in-file. */
function keysIn(text: string): Set<string> {
  const out = new Set<string>();
  for (const m of text.matchAll(/["'`]([a-z][a-z0-9_-]*):(?:["'`]|\$\{)/g)) if (!/^(https?|http|ws|wss|data|blob|chrome-extension)$/.test(m[1]!)) out.add(m[1]! + ":");
  for (const m of text.matchAll(/storage\.local\.set\(\{\s*"?([a-zA-Z_]+)"?\s*[:,}]/g)) out.add(m[1]!);
  for (const m of text.matchAll(/storage\.local\.get\(\s*"([a-zA-Z_]+)"/g)) out.add(m[1]!);
  for (const m of text.matchAll(/storage\.local\.(?:get|set)\(\s*\{?\s*\[?([A-Z_]{2,})\b/g)) {
    const c = text.match(new RegExp(`const ${m[1]!} = "([^"]+)"`));
    if (c?.[1]) out.add(c[1]);
  }
  for (const m of text.matchAll(/indexedDB\.open\(\s*"([a-zA-Z-]+)"/g)) out.add("idb:" + m[1]!);
  return out;
}

describe("the never-sync registry (009 AC-4)", () => {
  it("lists the 003 and 008 stores and this feature's, and nothing is in both lists", () => {
    for (const k of ["collectors:", "walk:", "seen:", "follows:", "band:", "player", "recommend:", "pass", "ratelimit", "idb:bandpass-graph", "metrics:"]) expect(NEVER_SYNC, k).toContain(k);
    for (const k of NEVER_SYNC) expect(MIGRATES, k).not.toContain(k);
    expect(isNeverSynced("collectors:a1")).toBe(true);
    expect(isNeverSynced("recommend:result:1")).toBe(true);
    expect(isNeverSynced("settings")).toBe(false);
  });
  it("013: a fan's collection copy and its auto-read counter never sync; the collection tab's selection migrates with the feed's", () => {
    expect(NEVER_SYNC).toContain("fancoll:");
    expect(isNeverSynced("fancoll:1000001")).toBe(true);
    expect(isNeverSynced("fancoll:auto")).toBe(true);
    expect(isNeverSynced("selection:collection:1")).toBe(false);
    expect(MIGRATES.some((m) => "selection:collection:1".startsWith(m))).toBe(true);
  });
  it("006: the heard record syncs; its seed flag and the sync's own keys never do", () => {
    expect(NEVER_SYNC).not.toContain("heard:"); expect(MIGRATES).toContain("heard:");
    expect(isNeverSynced("heard:9")).toBe(false);
    expect(isNeverSynced("heard:seeded:9")).toBe(true);
    expect(isNeverSynced("sync:token")).toBe(true); expect(isNeverSynced("sync:state")).toBe(true);
    expect(NEVER_SYNC).toContain("idb:bandpass-server");
    // Slice D: the Not for me list syncs, though the rest of `recommend:` never does; the listen log's rows are sent from the graph database, which stays.
    expect(MIGRATES).toContain("recommend:negatives:");
    // A key that only the never-sync list knows, however the lists are edited later, never reads as synced.
    expect(isNeverSynced("fancoll:1")).toBe(true); expect(isNeverSynced("collectors:a1")).toBe(true);
    expect(isNeverSynced("recommend:negatives:9")).toBe(false); expect(isNeverSynced("recommend:result:9")).toBe(true); expect(isNeverSynced("sync:negatives")).toBe(true);   // the lists kept from the server: a cache, not the person's data
  });
  it("covers every key the code writes", () => {
    const seen = new Set<string>();
    for (const f of walk(root)) for (const k of keysIn(readFileSync(f, "utf8"))) seen.add(k);
    expect(seen.size).toBeGreaterThan(8);
    const unlisted = [...seen].filter((k) => !NEVER_SYNC.includes(k) && !MIGRATES.includes(k) && !MIGRATES.some((m) => k.startsWith(m)) && !NEVER_SYNC.some((n) => k.startsWith(n)));
    expect(unlisted, "add to NEVER_SYNC or MIGRATES in src/storage/registry.ts").toEqual([]);
  });
});
