// The night's script (ml/service/nightly-server.sh) is the same file on the server and on the job's container (spec 022 B1):
// with no variable set it runs what it ran before, and each variable changes one thing. `python`, `node` and `date` are stubs.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), "../ml/service/nightly-server.sh");
/** Runs the script; the commands it ran, in order, a step as its own command line. `fail` is the step or publish that fails. */
function night(t, { env = {}, args = [], day = 3, model = true, fans = "11,22", fail = "", vectors = false, releases = [], picks = false, cpu = "X86_V4 AVX512_ICL", arch = "x86_64", atlas = true } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "night-")); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const bin = path.join(dir, "bin"), data = path.join(dir, "data"), log = path.join(dir, "log"); fs.mkdirSync(bin); fs.mkdirSync(path.join(data, "recs/model"), { recursive: true }); fs.writeFileSync(log, "");
  for (const f of ["11.json", "22.json", "latest.json"]) fs.writeFileSync(path.join(data, "recs", f), "a list");
  if (model) fs.writeFileSync(path.join(data, "recs/model/ranker.txt"), "x");
  if (vectors) { fs.mkdirSync(path.join(data, "vectors")); fs.writeFileSync(path.join(data, "vectors/vectors.db"), "v"); }
  if (picks) { fs.mkdirSync(path.join(data, "picks")); fs.writeFileSync(path.join(data, "picks/picks.db"), "p"); }
  for (const v of releases) fs.mkdirSync(path.join(data, "dataset", v), { recursive: true });
  const keep = path.join(dir, "keep"); fs.mkdirSync(path.join(keep, "scenes2"), { recursive: true }); if (atlas) fs.writeFileSync(path.join(keep, "scenes2/atlas.db"), "a");
  const stub = (name, body) => fs.writeFileSync(path.join(bin, name), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
  // The report runs a step for real: so does this, through the same stub.
  stub("python", `if [ "$1" = -c ]; then echo "${cpu}"; exit 0; fi; case "$2" in run) name="$3"; shift 4; if [ "$name" = "${fail}" ]; then echo "$name failed" >> "${log}"; exit 3; fi; exec "$@";; start|finish) echo "$2" >> "${log}";; *) echo "$* | threads $OMP_NUM_THREADS $OPENBLAS_NUM_THREADS $MKL_NUM_THREADS | cpu \${NPY_DISABLE_CPU_FEATURES-unset} \${OPENBLAS_CORETYPE-unset}" >> "${log}";; esac`);
  stub("uname", `echo ${arch}`);
  stub("node", `echo "node $*" >> "${log}"; echo "${fans}"`);
  stub("date", `if [ "$2" = "+%u" ]; then echo ${day}; else echo now; fi`);
  stub("publish", `echo "publish $*" >> "${log}"; [ "$2" != "${fail}" ]`);
  const r = spawnSync("sh", [SCRIPT, ...args], { encoding: "utf8", env: { PATH: `${bin}:${process.env.PATH}`, DATA_DIR: data, BANDPASS_KEEP: keep, ...env } });
  const lines = fs.readFileSync(log, "utf8").trim().split("\n").map((l) => l.replaceAll(data, "/data"));
  return { code: r.status, err: r.stderr, lines, threads: [...new Set(lines.map((l) => / \| threads (.*?) \| cpu/.exec(l)?.[1]).filter(Boolean))], cpus: [...new Set(lines.map((l) => / \| cpu (.*)/.exec(l)?.[1]).filter(Boolean))], steps: lines.filter((l) => / \| threads/.test(l)).map((l) => l.replace(/ \| threads.*/, "")), left: releases.length ? fs.readdirSync(path.join(data, "dataset")).sort() : [] };
}
const BUILD = "ml/dataset/build.py --snapshot /data/archive.db --out /data/dataset --person 11 --no-designs --workers 4";
const PREDICT = "ml/local/recs.py predict --fans 11,22", LIKE = "ml/dataset/like_index.py index", TRAIN = "ml/local/recs.py train";
const VECTORS = "ml/jobs/cg.py vectors --fans 11,22";   // spec 025: last of all
const FOLLOW = "ml/local/follow.py --fans 11,22";      // spec 030: into the list files, before they are published
const PLACE = "ml/jobs/scenes2.py place", CUTS = "ml/jobs/scenes2.py cuts --fans 11,22";   // spec 031: after vectors, which placement reads

test("with nothing set, a night is what it was", (t) => {
  const r = night(t, { releases: ["v1", "v2", "v10"] });
  assert.equal(r.code, 0, r.err);
  assert.deepEqual(r.steps, [BUILD, PREDICT, FOLLOW, LIKE, VECTORS, CUTS]);
  assert.deepEqual([r.lines[0], r.lines[1], r.lines.at(-1)], ["start", "node server/admin.mjs fans", "finish"]);
  assert.deepEqual(r.left, ["v10", "v2"]);
  assert.deepEqual(r.threads, ["8 8 8"]);
});

test("Sunday, --train and a missing model each train, after the build", (t) => {
  for (const o of [{ day: 7 }, { args: ["--train"] }, { model: false }]) {
    const place = o.day === 7 ? [PLACE] : [];
    assert.deepEqual(night(t, o).steps, [BUILD, TRAIN, PREDICT, FOLLOW, LIKE, VECTORS, ...place, CUTS], JSON.stringify(o));
  }
});

test("TRAIN=0 holds all three back; TRAIN=1 is the default", (t) => {
  for (const o of [{ day: 7 }, { args: ["--train"] }, { model: false }]) {
    const place = o.day === 7 ? [PLACE] : [];
    assert.deepEqual(night(t, { ...o, env: { TRAIN: "0" } }).steps, [BUILD, PREDICT, FOLLOW, LIKE, VECTORS, ...place, CUTS], JSON.stringify(o));
  }
  assert.deepEqual(night(t, { day: 7, env: { TRAIN: "1" } }).steps[1], TRAIN);
});

test("PLACE=0/1 override the real day, the same way TRAIN=0 overrides it for training", (t) => {
  assert.ok(!night(t, { day: 7, env: { PLACE: "0" } }).steps.includes(PLACE), "a Sunday with PLACE=0 does not place");
  assert.ok(night(t, { day: 3, env: { PLACE: "1" } }).steps.includes(PLACE), "a weekday with PLACE=1 does");
});

test("a night with no atlas kept yet places whatever the day, so a first deploy on a weekday does not wait for Sunday (031)", (t) => {
  assert.deepEqual(night(t, { day: 3, atlas: false }).steps, [BUILD, PREDICT, FOLLOW, LIKE, VECTORS, PLACE, CUTS]);
  assert.ok(!night(t, { day: 3, atlas: false, env: { PLACE: "0" } }).steps.includes(PLACE), "PLACE=0 still holds it back");
});

test("FANS replaces the question to the state, which the job has not got", (t) => {
  const r = night(t, { env: { FANS: "7,8" } });
  assert.ok(r.lines.every((l) => !l.startsWith("node")));
  assert.match(r.steps[0], / --person 7 /); assert.match(r.steps[1], /--fans 7,8$/); assert.match(r.steps[2], /--fans 7,8$/);
});

test("no fan listed: nothing is built, as before", (t) => {
  const r = night(t, { fans: "" }); assert.equal(r.code, 0); assert.deepEqual(r.steps, []);
});

test("UPTO and VERSION reach the build and nothing else", (t) => {
  const r = night(t, { env: { UPTO: "637999", VERSION: "42" } });
  assert.deepEqual(r.steps, [`${BUILD} --upto 637999 --version v42`, PREDICT, FOLLOW, LIKE, VECTORS, CUTS]);
});

test("PUBLISH runs after each kind is made, in order, and its failure ends the run", (t) => {
  const env = { PUBLISH: "publish now" };
  assert.deepEqual(night(t, { env, day: 7 }).lines.filter((l) => !/^(start|finish|node)/.test(l)).map((l) => l.replace(/ \| .*/, "")),
    [BUILD, "publish now build", TRAIN, PREDICT, FOLLOW, "publish now lists", LIKE, "publish now like", VECTORS, PLACE, "publish now atlas", CUTS, "publish now scenes"]);
  const r = night(t, { env, fail: "lists" });
  assert.notEqual(r.code, 0); assert.deepEqual(r.steps, [BUILD, PREDICT, FOLLOW]); assert.equal(r.lines.at(-1), "finish");
});

test("the picks are published last of all, only when the file is there, and their failure costs the night nothing (036)", (t) => {
  const env = { PUBLISH: "publish now" };
  const r = night(t, { env, picks: true });
  assert.equal(r.code, 0, r.err); assert.deepEqual(r.lines.filter((l) => /publish/.test(l)), ["publish now build", "publish now lists", "publish now like", "publish now scenes", "publish now picks"]);
  assert.ok(!night(t, { env }).lines.includes("publish now picks"), "no file, nothing published");
  const f = night(t, { env, picks: true, fail: "picks" });
  assert.equal(f.code, 0, f.err); assert.deepEqual(f.steps, [BUILD, PREDICT, FOLLOW, LIKE, VECTORS, CUTS]); assert.equal(f.lines.at(-1), "finish");
});

test("the vectors are last, published only when they were made, and their failure costs the night nothing (025)", (t) => {
  const env = { PUBLISH: "publish now" };
  const made = night(t, { env, vectors: true }).lines.filter((l) => /publish/.test(l));
  assert.deepEqual(made, ["publish now build", "publish now lists", "publish now like", "publish now vectors", "publish now scenes"]);
  assert.ok(!night(t, { env }).lines.includes("publish now vectors"), "no file, nothing published");
  const r = night(t, { env, fail: "vectors", vectors: true });
  assert.equal(r.code, 0); assert.deepEqual(r.steps, [BUILD, PREDICT, FOLLOW, LIKE, CUTS]); assert.ok(r.lines.includes("publish now like")); assert.ok(!r.lines.includes("publish now vectors")); assert.equal(r.lines.at(-1), "finish");
});

test("an atlas that fails to publish does not stop the cuts (031, 2026-12-06)", (t) => {
  const r = night(t, { env: { PUBLISH: "publish now" }, day: 7, fail: "atlas" });
  assert.equal(r.code, 0, r.err); assert.ok(r.lines.includes("publish now atlas"));
  assert.ok(r.steps.includes(CUTS), "the cuts ran"); assert.ok(r.lines.includes("publish now scenes")); assert.equal(r.lines.at(-1), "finish");
});

test("the scenes atlas's placement is weekly and soft; its cuts run every night regardless (031)", (t) => {
  const env = { PUBLISH: "publish now" };
  assert.ok(!night(t, { env }).lines.some((l) => l.includes("atlas")), "no placement on a weekday: nothing of it published");
  const r = night(t, { env, day: 7, fail: "scenes2_place" });
  assert.equal(r.code, 0, r.err); assert.ok(r.lines.includes("scenes2_place failed")); assert.deepEqual(r.steps, [BUILD, TRAIN, PREDICT, FOLLOW, LIKE, VECTORS, CUTS]);
  assert.ok(!r.lines.includes("publish now atlas")); assert.ok(r.lines.includes("publish now scenes"), "the cuts still ran and published"); assert.equal(r.lines.at(-1), "finish");
  const c = night(t, { env, fail: "scenes2_cuts" });
  assert.equal(c.code, 0, c.err); assert.ok(c.lines.includes("scenes2_cuts failed")); assert.deepEqual(c.steps, [BUILD, PREDICT, FOLLOW, LIKE, VECTORS]);
  assert.equal(c.lines.at(-1), "finish");
});

test("fans to follow write into the lists before they go, and their failure costs the night nothing (030)", (t) => {
  const r = night(t, { env: { PUBLISH: "publish now" }, fail: "follow" });
  assert.equal(r.code, 0, r.err); assert.ok(r.lines.includes("follow failed")); assert.deepEqual(r.steps, [BUILD, PREDICT, LIKE, VECTORS, CUTS]);
  assert.ok(r.lines.includes("publish now lists") && r.lines.includes("publish now like")); assert.equal(r.lines.at(-1), "finish");
});

test("a step that fails ends the night, is not published, and is still accounted for", (t) => {
  const r = night(t, { env: { PUBLISH: "publish now" }, fail: "like" });
  assert.equal(r.code, 3); assert.deepEqual(r.steps, [BUILD, PREDICT, FOLLOW]);
  assert.ok(!r.lines.includes("publish now like")); assert.equal(r.lines.at(-1), "finish");
});

test("a night makes no digest, PARITY or not, and a Sunday trains once and predicts once; the threads can be set (022 D2)", (t) => {
  assert.deepEqual(night(t, { env: { PARITY: "1" } }).steps, [BUILD, PREDICT, FOLLOW, LIKE, VECTORS, CUTS]);
  assert.deepEqual(night(t, { day: 7, env: { PARITY: "1" } }).steps, [BUILD, TRAIN, PREDICT, FOLLOW, LIKE, VECTORS, PLACE, CUTS]);
  assert.deepEqual(night(t, { env: { OMP_NUM_THREADS: "2" } }).threads, ["2 8 8"]);
});

test("every step computes as on any x86 machine: numpy's AVX-512 paths off and OpenBLAS's kernels pinned (2026-11-26)", (t) => {
  assert.deepEqual(night(t).cpus, ["X86_V4 AVX512_ICL Haswell"], "a machine with AVX-512");
  assert.deepEqual(night(t, { cpu: "" }).cpus, [" Haswell"], "one without: nothing to turn off");
  assert.deepEqual(night(t, { arch: "arm64", cpu: "" }).cpus, ["unset unset"], "not x86: nothing pinned");
  assert.deepEqual(night(t, { env: { NPY_DISABLE_CPU_FEATURES: "AVX512_SPR", OPENBLAS_CORETYPE: "Zen" } }).cpus, ["AVX512_SPR Zen"], "a setting given is kept");
});

test("the jobs' image carries every file the night sources: its Dockerfile copies it and .dockerignore lets it through (2026-11-26, 022 D2)", () => {
  const root = path.join(path.dirname(SCRIPT), "../.."), read = (f) => fs.readFileSync(path.join(root, f), "utf8");
  const sourced = [...read("ml/service/nightly-server.sh").matchAll(/^\. "\$ROOT\/(\S+)"/gm)].map((m) => m[1]);
  assert.deepEqual(sourced, ["ml/service/numerics.sh"]);
  for (const f of sourced) {
    assert.match(read("ml/jobs/Dockerfile"), new RegExp(`^COPY ${f} ${f}$`, "m"), "copied into the image");
    assert.match(read(".dockerignore"), new RegExp(`^!${f}$`, "m"), "let through .dockerignore");
  }
});

test("every COPY in the jobs' Dockerfile is let through .dockerignore, judged the way the build judges it (2026-12-06: 031's cut.py was not)", () => {
  const root = path.join(path.dirname(SCRIPT), "../.."), read = (f) => fs.readFileSync(path.join(root, f), "utf8");
  // The last pattern matching the path or any folder above it decides; `*` stays inside one folder, `**` crosses them.
  const rules = read(".dockerignore").split("\n").map((l) => l.trim()).filter((l) => l && l[0] !== "#").map((l) => {
    const not = l[0] === "!", p = (not ? l.slice(1) : l).replace(/\/$/, "");
    const re = new RegExp(`^${p.split("**").map((s) => s.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, "[^/]*").replace(/\?/g, "[^/]")).join(".*")}$`);
    return { not, re };
  });
  const inContext = (f) => { const up = f.split("/").map((_, i, a) => a.slice(0, i + 1).join("/")); let ok = true; for (const r of rules) if (up.some((u) => r.re.test(u))) ok = r.not; return ok; };
  assert.equal(inContext(".env"), false); assert.equal(inContext("ml/data/crawl.db"), false); assert.equal(inContext("ml/jobs/night.py"), true);
  const copied = [...read("ml/jobs/Dockerfile").matchAll(/^COPY (\S+) \S+$/gm)].map((m) => m[1].replace(/\/$/, ""));
  assert.ok(copied.length > 5);
  for (const f of copied) assert.ok(inContext(f), `${f} is copied but .dockerignore leaves it out`);
});
