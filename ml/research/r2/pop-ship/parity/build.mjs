// Builds the TS side of the parity check from the real src/recommend/learned.ts: a copy with two trace hooks
// (every rowsFor result, the trained weights), checked to have applied, bundled with esbuild into run_ts.mjs.
import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
const root = new URL("../../../../../", import.meta.url).pathname;
let src = readFileSync(root + "src/recommend/learned.ts", "utf8");
const patch = (from, to) => { if (!src.includes(from)) throw new Error("patch did not apply: " + from); src = src.replace(from, to); };
patch("function rowsFor(c: Ctx,", "export const TRACE: any = { rows: [], trained: null };\nfunction rowsFor(c: Ctx, ...a: any[]): Rows { const r = rowsFor0(c, ...(a as [any, any, any, any, any, any])); TRACE.rows.push({ fan: a[0], size: a[3], ents: r.ents.slice(), x: Array.from(r.x) }); return r; }\nfunction rowsFor0(c: Ctx,");
patch("const t = built.length ? train(built, d, w0)", "const t = TRACE.trained = built.length ? train(built, d, w0)");
writeFileSync(new URL("_learned.ts", import.meta.url), src);
execFileSync(root + "node_modules/.bin/esbuild", [new URL("harness.ts", import.meta.url).pathname, "--bundle", "--platform=node", "--format=esm", "--outfile=" + new URL("run_ts.mjs", import.meta.url).pathname], { stdio: "inherit" });
