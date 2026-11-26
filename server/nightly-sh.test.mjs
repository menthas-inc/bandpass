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
function night(t, { env = {}, args = [], day = 3, model = true, fans = "11,22", fail = "", releases = [], stale = false, cpu = "X86_V4 AVX512_ICL", arch = "x86_64" } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "night-")); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const bin = path.join(dir, "bin"), data = path.join(dir, "data"), log = path.join(dir, "log"); fs.mkdirSync(bin); fs.mkdirSync(path.join(data, "recs/model"), { recursive: true }); fs.writeFileSync(log, "");
  for (const f of ["11.json", "22.json", "latest.json"]) fs.writeFileSync(path.join(data, "recs", f), "a list");
  if (stale) { fs.mkdirSync(path.join(data, "night/before"), { recursive: true }); fs.writeFileSync(path.join(data, "night/before/9.json"), "old"); }
  if (model) fs.writeFileSync(path.join(data, "recs/model/ranker.txt"), "x");
  for (const v of releases) fs.mkdirSync(path.join(data, "dataset", v), { recursive: true });
  const stub = (name, body) => fs.writeFileSync(path.join(bin, name), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
  // The report runs a step for real: so does this, through the same stub.
  stub("python", `if [ "$1" = -c ]; then echo "${cpu}"; exit 0; fi; case "$2" in run) name="$3"; shift 4; if [ "$name" = "${fail}" ]; then echo "$name failed" >> "${log}"; exit 3; fi; exec "$@";; start|finish) echo "$2" >> "${log}";; *) echo "$* | threads $OMP_NUM_THREADS $OPENBLAS_NUM_THREADS $MKL_NUM_THREADS | cpu \${NPY_DISABLE_CPU_FEATURES-unset} \${OPENBLAS_CORETYPE-unset}" >> "${log}";; esac`);
  stub("uname", `echo ${arch}`);
  stub("node", `echo "node $*" >> "${log}"; echo "${fans}"`);
  stub("date", `if [ "$2" = "+%u" ]; then echo ${day}; else echo now; fi`);
  stub("publish", `echo "publish $*" >> "${log}"; [ "$2" != "${fail}" ]`);
  const r = spawnSync("sh", [SCRIPT, ...args], { encoding: "utf8", env: { PATH: `${bin}:${process.env.PATH}`, DATA_DIR: data, ...env } });
  const lines = fs.readFileSync(log, "utf8").trim().split("\n").map((l) => l.replaceAll(data, "/data"));
  return { code: r.status, err: r.stderr, lines, threads: [...new Set(lines.map((l) => / \| threads (.*?) \| cpu/.exec(l)?.[1]).filter(Boolean))], cpus: [...new Set(lines.map((l) => / \| cpu (.*)/.exec(l)?.[1]).filter(Boolean))], steps: lines.filter((l) => / \| threads/.test(l)).map((l) => l.replace(/ \| threads.*/, "")), before: fs.existsSync(path.join(data, "night/before")) ? fs.readdirSync(path.join(data, "night/before")).sort() : [], left: releases.length ? fs.readdirSync(path.join(data, "dataset")).sort() : [] };
}
const BUILD = "ml/dataset/build.py --snapshot /data/archive.db --out /data/dataset --person 11 --no-designs --workers 4";
const PREDICT = "ml/local/recs.py predict --fans 11,22", SCENES = "ml/research/lead/scenes/scenes.py person --fans 11,22", LIKE = "ml/dataset/like_index.py index", TRAIN = "ml/local/recs.py train";

test("with nothing set, a night is what it was", (t) => {
  const r = night(t, { releases: ["v1", "v2", "v10"] });
  assert.equal(r.code, 0, r.err);
  assert.deepEqual(r.steps, [BUILD, PREDICT, SCENES, LIKE]);
  assert.deepEqual([r.lines[0], r.lines[1], r.lines.at(-1)], ["start", "node server/admin.mjs fans", "finish"]);
  assert.deepEqual(r.left, ["v10", "v2"]);
  assert.deepEqual(r.threads, ["8 8 8"]);
});

test("Sunday, --train and a missing model each train, after the build", (t) => {
  for (const o of [{ day: 7 }, { args: ["--train"] }, { model: false }]) assert.deepEqual(night(t, o).steps, [BUILD, TRAIN, PREDICT, SCENES, LIKE], JSON.stringify(o));
});

test("TRAIN=0 holds all three back; TRAIN=1 is the default", (t) => {
  for (const o of [{ day: 7 }, { args: ["--train"] }, { model: false }]) assert.deepEqual(night(t, { ...o, env: { TRAIN: "0" } }).steps, [BUILD, PREDICT, SCENES, LIKE], JSON.stringify(o));
  assert.deepEqual(night(t, { day: 7, env: { TRAIN: "1" } }).steps[1], TRAIN);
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
  assert.deepEqual(r.steps, [`${BUILD} --upto 637999 --version v42`, PREDICT, SCENES, LIKE]);
});

test("PUBLISH runs after each kind is made, in order, and its failure ends the run", (t) => {
  const env = { PUBLISH: "publish now" };
  assert.deepEqual(night(t, { env, day: 7 }).lines.filter((l) => !/^(start|finish|node)/.test(l)).map((l) => l.replace(/ \| .*/, "")),
    [BUILD, "publish now build", TRAIN, PREDICT, "publish now lists", SCENES, "publish now scenes", LIKE, "publish now like"]);
  const r = night(t, { env, fail: "lists" });
  assert.notEqual(r.code, 0); assert.deepEqual(r.steps, [BUILD, PREDICT]); assert.equal(r.lines.at(-1), "finish");
});

test("a step that fails ends the night, is not published, and is still accounted for", (t) => {
  const r = night(t, { env: { PUBLISH: "publish now" }, fail: "scenes" });
  assert.equal(r.code, 3); assert.deepEqual(r.steps, [BUILD, PREDICT]);
  assert.ok(!r.lines.includes("publish now scenes")); assert.equal(r.lines.at(-1), "finish");
});

test("PARITY=1 digests what the night made, last; the threads can be set", (t) => {
  assert.deepEqual(night(t, { env: { PARITY: "1" } }).steps, [BUILD, PREDICT, SCENES, LIKE, "ml/jobs/parity.py digest /data"]);
  assert.deepEqual(night(t, { env: { OMP_NUM_THREADS: "2" } }).threads, ["2 8 8"]);
});

test("in the shadow a night that trains first predicts with the model it has, and keeps those lists for the digest (AC-13)", (t) => {
  const r = night(t, { day: 7, env: { PARITY: "1" } });
  assert.deepEqual(r.steps, [BUILD, PREDICT, TRAIN, PREDICT, SCENES, LIKE, "ml/jobs/parity.py digest /data"]); assert.deepEqual(r.before, ["11.json", "22.json"]);
  assert.deepEqual(night(t, { day: 7, model: false, env: { PARITY: "1" } }).steps.slice(0, 3), [BUILD, TRAIN, PREDICT], "no model, nothing to predict with first");
  const w = night(t, { env: { PARITY: "1" }, stale: true }); assert.deepEqual(w.before, [], "an earlier Sunday's are gone"); assert.deepEqual(w.steps, [BUILD, PREDICT, SCENES, LIKE, "ml/jobs/parity.py digest /data"]);
  assert.deepEqual(night(t, { day: 7 }).before, []);
});

test("every step computes as on any x86 machine: numpy's AVX-512 paths off and OpenBLAS's kernels pinned (2026-11-26)", (t) => {
  assert.deepEqual(night(t).cpus, ["X86_V4 AVX512_ICL Haswell"], "a machine with AVX-512");
  assert.deepEqual(night(t, { cpu: "" }).cpus, [" Haswell"], "one without: nothing to turn off");
  assert.deepEqual(night(t, { arch: "arm64", cpu: "" }).cpus, ["unset unset"], "not x86: nothing pinned");
  assert.deepEqual(night(t, { env: { NPY_DISABLE_CPU_FEATURES: "AVX512_SPR", OPENBLAS_CORETYPE: "Zen" } }).cpus, ["AVX512_SPR Zen"], "a setting given is kept");
});

test("the server's image carries every file the night sources: the Dockerfile copies it and both ignore files let it through (2026-11-26)", () => {
  const root = path.join(path.dirname(SCRIPT), "../.."), read = (f) => fs.readFileSync(path.join(root, f), "utf8");
  const sourced = [...read("ml/service/nightly-server.sh").matchAll(/^\. "\$ROOT\/(\S+)"/gm)].map((m) => m[1]);
  assert.deepEqual(sourced, ["ml/service/numerics.sh"]);
  for (const f of sourced) {
    assert.match(read("server/Dockerfile"), new RegExp(`^COPY ${f} ${f}$`, "m"), "copied into the image");
    assert.match(read(".dockerignore"), new RegExp(`^!${f}$`, "m"), "let through .dockerignore");
    assert.match(read(".railwayignore"), new RegExp(`^!/${f}$`, "m"), "let through .railwayignore");
  }
});
