"""The night's runner (spec 022 B4, B6): python3 ml/jobs/test_night.py

The real nightly-server.sh and the real night_report.py run, on the server's own chunk files, with stub steps (a `python` first
on the path that stands in for build, predict, scenes, the index and the digest) and folders in the buckets' place."""
import hashlib, json, os, shutil, sqlite3, stat, subprocess, sys, tempfile, time, unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
sys.path.insert(0, str(HERE))
import night as nt  # noqa: E402

NOW = 1_795_600_000_000
RUN = "n-20261125-0a1b2c3d"
SECRET = "A Secret Title"
CHUNKS = None   # two chunk files with their lists, made once by the server's own code


def chunks() -> Path:
    global CHUNKS
    if CHUNKS is None:
        CHUNKS = Path(tempfile.mkdtemp())
        js = f"""import {{ writeChunk, rollups }} from "{ROOT}/server/seal.mjs"; import {{ row }} from "{ROOT}/server/fixtures.mjs"; import fs from "node:fs";
        const all = []; let count = 0;
        for (const c of [0, 1, 2]) {{ const rows = []; for (let i = c * 1000 || 1; i < (c + 1) * 1000; i++) {{ const r = row(i); rows.push({{ ...r, requesters: JSON.stringify(r.requesters), body: Buffer.from(r.body, "base64") }}); }}
          const m = await writeChunk(`{CHUNKS}/c00000${{c}}.db`, c, rows); fs.writeFileSync(`{CHUNKS}/c00000${{c}}.json`, JSON.stringify(m)); if (c < 2) {{ all.push(m.rollup); count += m.count; }} }}
        console.log(JSON.stringify({{ count, rollups: rollups(all) }}));"""
        out = subprocess.run(["node", "--no-warnings", "--input-type=module", "-e", js], capture_output=True, text=True, check=True).stdout
        (CHUNKS / "ask").write_text(out)
        (CHUNKS / "backlog.json").write_text("{}")
    return CHUNKS


class Killed(BaseException):
    """The container going away: nothing in the runner may catch it."""


class Folder:
    """A bucket as a folder. `at` is called before each put and may raise."""
    def __init__(self, root):
        self.root = Path(root); self.root.mkdir(parents=True); self.puts = []; self.at = lambda key: None
    def get(self, key, to):
        if not (self.root / key).exists(): return False
        Path(to).parent.mkdir(parents=True, exist_ok=True); shutil.copyfile(self.root / key, to); return True
    def put(self, file, key):
        self.at(key); self.puts.append(key); (self.root / key).parent.mkdir(parents=True, exist_ok=True); shutil.copyfile(file, self.root / key)
    def sync(self, prefix, to):
        Path(to).mkdir(parents=True, exist_ok=True)
        for p in (self.root / prefix).iterdir(): shutil.copyfile(p, Path(to) / p.name)
    def list(self, prefix): return sorted(str(p.relative_to(self.root)) for p in self.root.rglob("*") if p.is_file() and str(p.relative_to(self.root)).startswith(prefix))
    def json(self, key): return json.loads((self.root / key).read_text())
    def tree(self): return {str(p.relative_to(self.root)): p.read_bytes() for p in sorted(self.root.rglob("*")) if p.is_file()}


STEP = r'''
import json, os, sqlite3, sys
D = os.environ["DATA_DIR"]; CTL = os.path.dirname(os.path.abspath(__file__)); name = os.path.basename(sys.argv[1]); a = sys.argv[2:]
def put(rel, text):
    p = os.path.join(D, rel); os.makedirs(os.path.dirname(p), exist_ok=True)
    with open(p, "w") as f: f.write(text)
opt = lambda k: a[a.index(k) + 1]
kind = {"build.py": "build", "recs.py": a[0] if a else "", "scenes2.py": a[0] if a else "", "like_index.py": "like", "cg.py": a[0] if a else ""}[name]
with open(os.path.join(CTL, "ran"), "a") as f: f.write(json.dumps([kind, a, {k: v for k, v in os.environ.items()}]) + "\n")
print("a step prints A Secret Title")
if os.path.exists(os.path.join(CTL, "fail")) and open(os.path.join(CTL, "fail")).read() == kind: raise ValueError("A Secret Title")
if kind == "build":
    n = sqlite3.connect(os.path.join(D, "archive.db")).execute("select count(*) from responses where id <= ?", (int(opt("--upto")),)).fetchone()[0]
    for c in (0, 1): put(f"dataset/parts/resp/c00000{c}.parquet", f"part {c}")
    put("dataset/parts/state.json", json.dumps({"sealed": [0, 1]}))
    v = opt("--version"); seen = sorted(os.listdir(os.path.join(D, "dataset")))
    put(f"dataset/{v}/tables/collection.parquet", f"{n} answers"); put(f"dataset/{v}/bench.py", "bench"); put(f"dataset/{v}/DATACARD.md", "card")
    put(f"dataset/{v}/manifest.json", json.dumps({"version": v, "files": {"tables/collection.parquet": {}}}))
    put("seen.json", json.dumps(seen))
elif kind == "predict":
    m = os.path.join(D, "recs/model/ranker.txt"); model = open(m).read() if os.path.exists(m) else "blend"
    for f in opt("--fans").split(","):
        if f != "77": put(f"recs/{f}.json", json.dumps({"fan": f, "model": model}))
    put("recs/latest.json", "not a fan's")
elif kind == "place":
    before = os.path.join(D, "scenes2/atlas.db"); n = int(open(before).read().split()[-1]) + 1 if os.path.exists(before) else 1
    put("scenes2/atlas.db", f"atlas {n}"); put("scenes2/place.json", json.dumps({"placed": n, "waiting": 0}))
elif kind == "cuts":
    for f in opt("--fans").split(","):
        if f != "77": put(f"scenes/{f}.json", json.dumps({"v": 2, "built_at": 0, "nodes": []}))
elif kind == "plan":
    put("recs/plan.json", json.dumps({"release": "v12", "gate": "2026-10-25", "anchors": ["2026-07-12", "2026-08-09", "2026-09-06"]}))
elif kind == "table":
    # Spec 025 slice 3: what the runner brought is written down for the test (once), then one table is made, for the first day that has a model and none, and how many are left is said.
    here = lambda d: sorted(os.path.relpath(os.path.join(r, f), os.path.join(D, d)) for r, _, fs in os.walk(os.path.join(D, d)) for f in fs)
    if not os.path.exists(os.path.join(D, "brought.json")): put("brought.json", json.dumps({"model": here("recs/model"), "cg": here("cg-at"), "tables": here("recs/tables")}))
    todo = [day for day in (sorted(os.listdir(os.path.join(D, "cg-at"))) if os.path.isdir(os.path.join(D, "cg-at")) else []) if day != "2026-10-25" and not os.path.exists(os.path.join(D, "recs/tables", day + ".parquet"))]
    for day in todo[:1]: put(f"recs/tables/{day}.parquet", "table of " + day); put(f"recs/tables/{day}.fans.json", "{}")
    put("recs/left.json", json.dumps({"left": max(0, len(todo) - 1)}))
elif kind == "train" and os.environ.get("BANDPASS_RECS") == "2":
    put("recs/model/ranker.txt", "the new tree"); put("recs/model/ranker-base.txt", "the tree without the model")
    put("recs/model/eval.json", json.dumps({"serve": "cg", "cutoff": "2026-10-25", "recall100": {"model": 12.9, "blend": 4.7}, "gate": {"replace": not os.path.exists(os.path.join(CTL, "worse")), "why": "x"}}))
elif kind == "train":
    put("recs/model/ranker.txt", "tonight's tree")
    if not os.path.exists(os.path.join(CTL, "half")): put("recs/model/eval.json", json.dumps({"release": "v12", "cutoff": "2026-10-26", "val_fans": 3000, "fans_sha": "abc", "recall100": {"model": 10.9, "blend": 4.7}, "serve": "model"}))
    put("seen.json", json.dumps(sorted(os.listdir(os.path.join(D, "dataset")))))
elif kind == "like": put("like/index.db", "index")
elif kind == "vectors":
    w = os.path.join(D, "cg/weights.safetensors")
    if os.path.exists(w): put("vectors/vectors.db", "vectors of " + open(w).read())
'''


class Base(unittest.TestCase):
    def setUp(self):
        self.t = Path(tempfile.mkdtemp()); self.addCleanup(shutil.rmtree, self.t, True)
        self.archive, self.work, self.releases = (Folder(self.t / n) for n in ("archive", "work", "releases"))
        self.ctl = self.t / "ctl"; self.ctl.mkdir(); (self.ctl / "step.py").write_text(STEP)
        py = self.ctl / "python"
        py.write_text(f'#!/bin/sh\ncase "$1" in -c) echo "AVX512F AVX512_SKX";; *night_report.py) exec "{sys.executable}" "$@";; *) exec "{sys.executable}" "{self.ctl}/step.py" "$@";; esac\n'); py.chmod(py.stat().st_mode | stat.S_IEXEC)
        (self.archive.root / "v1").mkdir()
        for p in chunks().iterdir():
            if p.name != "ask": shutil.copyfile(p, self.archive.root / "v1" / p.name)
        self.keep, self.data = self.t / "keep", self.t / "data"; self.said = []; self.commits = 0
        self.ask = {"run": RUN, "kind": "night", "asked_at": NOW - 600_000, "upto": 1999, "fans": [5, 900, 77], "version": 12, **json.loads((chunks() / "ask").read_text())}
        os.environ["PLACE"] = "0"; self.addCleanup(os.environ.pop, "PLACE", None)      # the real calendar day must not decide what a test asserts
    def put_ask(self, **o):
        (self.work.root / "asks").mkdir(exist_ok=True); (self.work.root / "asks/night.json").write_text(json.dumps({**self.ask, **o}))
    def night(self, **o):
        def commit(): self.commits += 1
        return nt.Night(archive=self.archive, work=self.work, releases=self.releases, data=self.data, keep=self.keep, root=ROOT, now=lambda: NOW, out=self.said.append, commit=commit, poll=0.02,
                        path=f"{self.ctl}:{os.environ['PATH']}", **o)
    def run_night(self, **o): return self.night(**o).run()
    def ran(self): return [json.loads(l) for l in (self.ctl / "ran").read_text().splitlines()] if (self.ctl / "ran").exists() else []
    def steps(self): return [r[0] for r in self.ran()]
    def break_step(self, step): (self.ctl / "fail").write_text(step)
    def kept(self): return {str(p.relative_to(self.keep)): p.read_bytes() for p in sorted(self.keep.rglob("*")) if p.is_file()} if self.keep.exists() else {}
    def seed(self, releases=("v10", "v11")):
        for v in releases:
            (self.keep / "dataset" / v).mkdir(parents=True); (self.keep / "dataset" / v / "manifest.json").write_text("{}")
        (self.keep / "dataset/parts/resp").mkdir(parents=True); (self.keep / "dataset/parts/resp/c000000.parquet").write_text("part 0"); (self.keep / "dataset/parts/state.json").write_text('{"sealed": [0]}')


class Asked(Base):
    def test_no_ask_an_old_one_and_one_already_reported_each_do_nothing(self):
        self.assertEqual(self.run_night(), 0); self.assertEqual(self.said, ["no ask"])
        self.put_ask(asked_at=NOW - 2 * 3_600_000 - 1); self.assertEqual(self.run_night(), 0)
        self.put_ask(); (self.work.root / f"runs/{RUN}").mkdir(parents=True); (self.work.root / f"runs/{RUN}/report.json").write_text("{}"); self.assertEqual(self.run_night(), 0)
        self.assertEqual(self.said, ["no ask"] * 3); self.assertEqual(self.ran(), []); self.assertEqual(self.work.puts, []); self.assertEqual(self.kept(), {}); self.assertFalse(self.data.exists())

    def test_an_ask_that_is_not_one_is_refused(self):
        for bad in ({"run": "../x"}, {"run": "t-20261125-0a1b2c3d"}, {"kind": "train"}, {"upto": "1999"}, {"upto": True}, {"upto": 1998}, {"fans": ["5; rm -rf /"]}, {"fans": []}, {"version": "v12"}, {"rollups": 5}):
            self.put_ask(**bad); self.assertEqual(self.run_night(), 1, bad); self.assertEqual(self.ran(), []); self.assertEqual(self.work.puts, [])

    def test_a_data_folder_that_is_not_the_jobs_own_is_never_touched(self):
        self.put_ask(); self.data.mkdir(); (self.data / "archive.db").write_text("the server's own")
        self.assertEqual(self.run_night(), 1); self.assertEqual((self.data / "archive.db").read_text(), "the server's own"); self.assertEqual(self.ran(), [])


class Whole(Base):
    def test_a_night_reads_the_ask_and_nothing_else(self):
        self.seed(); self.put_ask(); self.assertEqual(self.run_night(), 0, self.said)
        self.assertEqual(self.steps(), ["build", "predict", "like", "vectors", "cuts"])
        build = self.ran()[0]
        self.assertEqual([build[1][build[1].index(k) + 1] for k in ("--person", "--upto", "--version")], ["5", "1999", "v12"])
        self.assertEqual(self.ran()[1][1], ["predict", "--fans", "5,900,77"])
        db = sqlite3.connect(self.data / "archive.db"); self.assertEqual(db.execute("select count(*), max(id) from responses").fetchone(), (1999, 1999)); db.close()
        self.assertEqual(json.loads((self.data / "seen.json").read_text()), ["parts", "v10", "v11"], "the last releases are there for the growth check")

    def test_the_steps_are_given_no_credential_and_nothing_of_the_machines(self):
        os.environ["BANDPASS_WORK_PASS"] = "x"; self.addCleanup(os.environ.pop, "BANDPASS_WORK_PASS")
        self.put_ask(); self.run_night()
        for kind, _, env in self.ran():
            self.assertEqual(set(env) - {"PATH", "HOME", "DATA_DIR", "FANS", "TRAIN", "PLACE", "UPTO", "VERSION", "PUBLISH", "PARITY", "PWD", "OLDPWD", "SHLVL", "_", "BANDPASS_DATA", "BANDPASS_ML", "PYTHONUNBUFFERED",
                                         "OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "MKL_NUM_THREADS", "LC_CTYPE", "__CF_USER_TEXT_ENCODING", "LC_ALL", "LANG"}, set(), kind)
            self.assertEqual(env["TRAIN"], "0"); self.assertNotIn("PARITY", env)

    def test_each_kind_is_published_whole_its_list_last(self):
        self.put_ask(); self.assertEqual(self.run_night(), 0)
        mine = [k for k in self.work.puts if not k.endswith(("progress.json", "starts.json"))]
        self.assertEqual(mine, [f"runs/{RUN}/{k}" for k in ("start.json", "lists/5.json", "lists/900.json", "lists.json", "like/index.db", "like.json", "scenes/5.json", "scenes/900.json", "scenes.json", "log.txt", "report.json")])
        lists = self.work.json(f"runs/{RUN}/lists.json"); body = (self.work.root / f"runs/{RUN}/lists/5.json").read_bytes()
        self.assertEqual({**lists, "files": lists["files"][0]}, {"run": RUN, "kind": "lists", "built_at": NOW, "upto": 1999, "model": None, "not_scored": [77], "files": {"name": "5.json", "size": len(body), "sha256": hashlib.sha256(body).hexdigest()}})
        self.assertEqual([self.work.json(f"runs/{RUN}/{k}.json")["not_scored"] for k in ("scenes", "like")], [[77], []])
        self.assertEqual([f["name"] for f in self.work.json(f"runs/{RUN}/like.json")["files"]], ["index.db"])

    def test_the_release_goes_to_its_bucket_manifest_last_and_one_there_is_left(self):
        self.put_ask(); self.run_night()
        self.assertEqual(self.releases.puts, ["v12/DATACARD.md", "v12/bench.py", "v12/tables/collection.parquet", "v12/manifest.json"])
        self.assertEqual((self.releases.root / "v12/tables/collection.parquet").read_text(), "1999 answers")
        (self.work.root / f"runs/{RUN}/report.json").unlink(); self.releases.puts.clear(); self.run_night(); self.assertEqual(self.releases.puts, [])

    def test_the_volume_keeps_the_parts_and_the_two_newest_releases(self):
        self.seed(); self.put_ask(); self.run_night(); k = self.kept()
        self.assertEqual(sorted({p.split("/")[1] for p in k if p.startswith("dataset/")}), ["parts", "v11", "v12"])
        self.assertEqual(json.loads(k["dataset/parts/state.json"]), {"sealed": [0, 1]}); self.assertIn("dataset/parts/resp/c000001.parquet", k); self.assertIn("archive/c000001.db", k); self.assertGreaterEqual(self.commits, 2)

    def test_the_run_is_accounted_for(self):
        self.put_ask(); self.run_night(); r = self.work.json(f"runs/{RUN}/report.json")
        self.assertEqual([r[k] for k in ("run", "kind", "upto", "version", "model", "outcome")], [RUN, "night", 1999, 12, None, "ok"])
        self.assertEqual([s["name"] for s in r["steps"]], ["build", "predict", "follow", "like", "vectors", "scenes2_cuts"])
        self.assertIn(SECRET, (self.work.root / f"runs/{RUN}/log.txt").read_text())
        p = self.work.json(f"runs/{RUN}/progress.json"); self.assertEqual([s["name"] for s in p["steps"]], ["build", "predict", "follow", "like", "vectors", "scenes2_cuts"])
        self.assertEqual([l.split()[:2] + l.split()[3:] for l in self.said],
                         [[RUN, s, "exit", "0"] for s in ("build", "predict")] + [[RUN, "follow", "exit", "1", "KeyError"]] + [[RUN, s, "exit", "0"] for s in ("like", "vectors", "scenes2_cuts")], self.said)


class Pair(Base):
    def pair(self, run="t-20261122-00000000", text="the tree"):
        files = {}
        for name, body in (("ranker.txt", text), ("eval.json", "{}")):
            p = self.work.root / f"models/{run}/{name}"; p.parent.mkdir(parents=True, exist_ok=True); p.write_text(body)
            files[name] = {"name": name, "size": len(body), "sha256": hashlib.sha256(body.encode()).hexdigest()}
        (self.work.root / "models/current.json").write_text(json.dumps({"run": run, "trained_at": 1_700_000_000_000, "files": list(files.values())}))
    def cg(self, run="t-20261129-0000000c", files=(("weights.safetensors", "w7"), ("catalog.npz", "c7")), **o):
        """Spec 025: the candidate model in use, named by its own pointer beside the ranker pair's."""
        out = []
        for name, body in files:
            p = self.work.root / f"models/{run}/{name}"; p.parent.mkdir(parents=True, exist_ok=True); p.write_text(body)
            out.append({"name": name, "size": len(body), "sha256": hashlib.sha256(body.encode()).hexdigest()})
        (self.work.root / "models/cg.json").write_text(json.dumps({"run": run, "trained_at": 1_700_600_000_000, "files": out, **o}))
    def scenes2(self, version="v23-ee592b54f0f0", files=(("tree.npz", "a frozen tree"), ("albums.npz", "frozen albums"), ("names.json", "{}")), **o):
        """Spec 031: the scenes atlas's frozen source, by a pointer like cg()'s own."""
        out = []
        for name, body in files:
            p = self.work.root / f"models/scenes2/{version}/{name}"; p.parent.mkdir(parents=True, exist_ok=True); p.write_text(body)
            out.append({"name": name, "size": len(body), "sha256": hashlib.sha256(body.encode()).hexdigest()})
        (self.work.root / "models/scenes2.json").write_text(json.dumps({"version": version, "files": out, **o}))

    def picks(self, run="p-20261201-0000abcd", files=(("picks.db", "a picks file"),), **o):
        """Spec 036: the week's picks file, by a pointer of its own beside the candidate model's."""
        out = []
        for name, body in files:
            p = self.work.root / f"models/picks/{run}/{name}"; p.parent.mkdir(parents=True, exist_ok=True); p.write_text(body)
            out.append({"name": name, "size": len(body), "sha256": hashlib.sha256(body.encode()).hexdigest()})
        (self.work.root / "models/picks.json").write_text(json.dumps({"run": run, "trained_at": 1_700_700_000_000, "files": out, **o}))

    def test_the_picks_file_in_use_is_brought_and_published_last_of_all(self):
        self.pair(); self.picks(); self.put_ask(); self.assertEqual(self.run_night(), 0, self.said)
        self.assertEqual((self.data / "picks/picks.db").read_text(), "a picks file")
        mine = [k for k in self.work.puts if not k.endswith(("progress.json", "starts.json"))]; i = mine.index(f"runs/{RUN}/picks/picks.db")
        self.assertEqual(mine[i:i + 2], [f"runs/{RUN}/picks/picks.db", f"runs/{RUN}/picks.json"]); self.assertLess(mine.index(f"runs/{RUN}/scenes.json"), i, "last of all")
        v = self.work.json(f"runs/{RUN}/picks.json"); self.assertEqual(([f["name"] for f in v["files"]], v["kind"], v["not_scored"]), (["picks.db"], "picks", []))
        self.assertEqual(self.work.json(f"runs/{RUN}/report.json")["outcome"], "ok")

    def test_with_no_picks_pointer_the_night_ends_as_before_and_publishes_nothing_of_it(self):
        self.pair(); self.put_ask(); self.assertEqual(self.run_night(), 0, self.said)
        self.assertFalse((self.data / "picks").exists()); self.assertFalse(any("picks" in k for k in self.work.puts), self.work.puts); self.assertEqual(self.said, [l for l in self.said if "picks" not in l])

    def test_a_picks_pointer_that_is_not_the_one_named_is_left_out_and_the_night_goes_on(self):
        for bad in ({"run": "../../etc"}, {"files": (("picks.db", "x"), ("run.py", "y"))}, {"files": (("catalog.npz", "x"),)}, {"files": ()}, {"run": "t-20261201-0000abcd"}, "bytes"):
            with self.subTest(bad=str(bad)[:40]):
                self.setUp(); self.pair(); self.picks(**(bad if isinstance(bad, dict) else {}))
                if bad == "bytes": (self.work.root / "models/picks/p-20261201-0000abcd/picks.db").write_text("not the bytes named")
                self.put_ask(); self.assertEqual(self.run_night(), 0, self.said)
                self.assertFalse((self.data / "picks").exists() and any((self.data / "picks").iterdir()), "nothing of it is left")
                self.assertIn(f"runs/{RUN}/lists.json", self.work.puts); self.assertFalse(any("picks" in k for k in self.work.puts), self.work.puts)
                self.assertTrue(any(l.endswith("picks Refused") for l in self.said), self.said)

    def test_put_picks_publishes_the_kept_file_under_the_picks_kind(self):
        n = self.night(); n.ask = self.ask; n.tmp = tempfile.mkdtemp(); self.addCleanup(shutil.rmtree, n.tmp, True)
        (self.data / "picks").mkdir(parents=True); (self.data / "picks/picks.db").write_text("picks"); n._put_picks()
        self.assertEqual((self.work.root / f"runs/{RUN}/picks/picks.db").read_text(), "picks"); self.assertEqual(self.work.json(f"runs/{RUN}/picks.json")["kind"], "picks")

    def test_a_pair_that_is_not_what_was_named_ends_the_run_before_a_step(self):
        self.pair(); (self.work.root / "models/t-20261122-00000000/eval.json").unlink(); self.put_ask(); self.assertEqual(self.run_night(), 1); self.assertEqual(self.ran(), [])

    def test_the_candidate_model_in_use_is_brought_and_its_vectors_are_published(self):
        self.pair(); self.cg(); self.put_ask(); self.assertEqual(self.run_night(), 0, self.said)
        self.assertEqual((self.data / "cg/weights.safetensors").read_text(), "w7"); self.assertEqual(int((self.data / "cg/catalog.npz").stat().st_mtime), 1_700_600_000)
        self.assertEqual(json.loads((self.data / "cg/pointer.json").read_text())["run"], "t-20261129-0000000c", "the step names the model its vectors are from")
        self.assertEqual(self.steps()[-1], "cuts", "the scenes atlas's cuts step always runs last, placement or not")
        self.assertGreater(self.steps().index("cuts"), self.steps().index("vectors"))
        mine = [k for k in self.work.puts if not k.endswith(("progress.json", "starts.json"))]
        i = mine.index(f"runs/{RUN}/vectors/vectors.db")
        self.assertEqual(mine[i:i + 2], [f"runs/{RUN}/{k}" for k in ("vectors/vectors.db", "vectors.json")])
        v = self.work.json(f"runs/{RUN}/vectors.json"); self.assertEqual(([f["name"] for f in v["files"]], v["kind"], v["not_scored"]), (["vectors.db"], "vectors", []))
        self.assertEqual((self.work.root / f"runs/{RUN}/vectors/vectors.db").read_text(), "vectors of w7")
        self.assertEqual(json.loads((self.work.root / "models/current.json").read_text())["run"], "t-20261122-00000000", "the ranker pair's pointer is its own")

    def test_with_no_candidate_model_the_step_runs_and_nothing_is_published(self):
        self.pair(); self.put_ask(); self.assertEqual(self.run_night(), 0, self.said)
        self.assertIn("vectors", self.steps()); self.assertNotIn(f"runs/{RUN}/vectors.json", self.work.puts); self.assertEqual(self.work.json(f"runs/{RUN}/report.json")["outcome"], "ok")

    def test_a_vectors_step_that_fails_costs_the_night_nothing(self):
        self.cg(); self.break_step("vectors"); self.put_ask(); self.assertEqual(self.run_night(), 0, self.said)
        r = self.work.json(f"runs/{RUN}/report.json"); self.assertEqual((r["outcome"], r.get("failed_step"), r["soft_failed"]), ("ok", None, ["follow", "vectors"]))
        self.assertIn(f"runs/{RUN}/scenes.json", self.work.puts); self.assertNotIn(f"runs/{RUN}/vectors.json", self.work.puts)

    def test_a_candidate_model_that_is_not_the_one_named_is_left_out_and_the_night_goes_on(self):
        for bad in ({"files": (("weights.safetensors", "w7"), ("catalog.npz", "c7"))}, {"run": "../../etc"}, {"files": (("weights.safetensors", "w7"), ("catalog.npz", "c7"), ("run.py", "x"))}, {"files": (("weights.safetensors", "w7"),)}):
            with self.subTest(bad=str(bad)[:40]):
                self.setUp(); self.pair(); self.cg(**bad)
                if "run" not in bad and len(bad["files"]) == 2: (self.work.root / "models/t-20261129-0000000c/catalog.npz").write_text("c8")     # not the bytes its pointer names
                self.put_ask(); self.assertEqual(self.run_night(), 0, self.said)
                self.assertFalse((self.data / "cg").exists() and any((self.data / "cg").iterdir()), "nothing of it is left for a step to read")
                self.assertIn(f"runs/{RUN}/lists.json", self.work.puts); self.assertNotIn(f"runs/{RUN}/vectors.json", self.work.puts)
                self.assertTrue(any(l.endswith("cg Refused") for l in self.said), self.said)

    def test_the_scenes_atlas_source_is_brought_in_every_night_not_only_the_week_placement_runs(self):
        self.pair(); self.scenes2(); self.put_ask(); self.assertEqual(self.run_night(), 0, self.said)
        self.assertEqual((self.data / "scenes2/source/tree.npz").read_text(), "a frozen tree")
        self.assertEqual((self.data / "scenes2/source/albums.npz").read_text(), "frozen albums")

    def test_with_no_scenes2_pointer_the_night_runs_and_nothing_is_brought(self):
        self.pair(); self.put_ask(); self.assertEqual(self.run_night(), 0, self.said)
        self.assertFalse((self.data / "scenes2/source/tree.npz").exists())
        self.assertEqual(self.work.json(f"runs/{RUN}/report.json")["outcome"], "ok")

    def test_a_scenes2_pointer_that_is_not_the_one_named_is_left_out_and_the_night_goes_on(self):
        self.pair(); self.scenes2(files=(("tree.npz", "t"), ("tree.npz", "t2")))        # a repeated name
        self.put_ask(); self.assertEqual(self.run_night(), 0, self.said)
        self.assertFalse((self.data / "scenes2/source").exists() and any((self.data / "scenes2/source").iterdir()))
        self.assertTrue(any(l.endswith("scenes2 Refused") for l in self.said), self.said)

    def test_put_atlas_publishes_the_kept_file_under_the_atlas_kind(self):
        n = self.night(); n.ask = self.ask; n.tmp = tempfile.mkdtemp(); self.addCleanup(shutil.rmtree, n.tmp, True)
        (self.data / "scenes2").mkdir(parents=True); (self.data / "scenes2/atlas.db").write_text("an atlas")
        n._put_atlas()
        self.assertEqual((self.work.root / f"runs/{RUN}/atlas/atlas.db").read_text(), "an atlas")
        self.assertEqual(self.work.json(f"runs/{RUN}/atlas.json")["kind"], "atlas")


class Broken(Base):
    def test_an_archive_that_is_not_the_asked_one_ends_the_run_before_a_step_and_says_both_counts(self):
        for o in ({"count": 1998}, {"rollups": "0" * 64}):
            self.put_ask(**o); self.assertEqual(self.run_night(), 1); self.assertEqual(self.ran(), []); r = self.work.json(f"runs/{RUN}/report.json")
            self.assertEqual((r["outcome"], r["failed_step"], r["archive"]), ("failed", "archive", {"asked": o.get("count", 1999), "held": 1999})); (self.work.root / f"runs/{RUN}/report.json").unlink()
        (self.archive.root / "v1/c000001.db").write_bytes(b"not a chunk"); shutil.rmtree(self.keep); self.put_ask(); self.assertEqual(self.run_night(), 1); self.assertEqual(self.ran(), [])

    def test_a_step_that_fails_ends_the_run_and_what_was_published_stands(self):
        self.break_step("like"); self.put_ask(); self.assertEqual(self.run_night(), 1)
        self.assertEqual(self.steps(), ["build", "predict", "like"]); r = self.work.json(f"runs/{RUN}/report.json"); self.assertEqual((r["outcome"], r["failed_step"]), ("failed", "like"))
        self.assertIn(f"runs/{RUN}/lists.json", self.work.puts); self.assertNotIn(f"runs/{RUN}/like.json", self.work.puts); self.assertEqual(self.work.puts[-1], f"runs/{RUN}/report.json")

    def test_a_publish_that_fails_ends_the_run(self):
        def at(key):
            if key.endswith("lists/900.json"): raise nt.BucketError("PUT", 500)
        self.work.at = at; self.put_ask(); self.assertEqual(self.run_night(), 1); self.assertEqual(self.steps(), ["build", "predict"]); self.assertNotIn(f"runs/{RUN}/lists.json", self.work.puts)
        r = self.work.json(f"runs/{RUN}/report.json"); self.assertEqual((r["outcome"], r["failed_step"]), ("failed", "publish"))

    def test_a_title_reaches_the_runs_own_file_and_nothing_else(self):
        self.break_step("cuts"); self.put_ask(); self.run_night()
        self.assertIn(SECRET, (self.work.root / f"runs/{RUN}/log.txt").read_text())
        self.assertTrue(any(l.endswith("exit 1 ValueError") and " scenes2_cuts " in l for l in self.said), self.said)
        self.assertNotIn(SECRET, "\n".join(self.said))
        for k in ("progress.json", "report.json"): self.assertNotIn(SECRET, (self.work.root / f"runs/{RUN}/{k}").read_text())

    def test_what_the_runner_itself_raises_is_said_as_its_class(self):
        def at(key): raise RuntimeError(SECRET)
        for bucket, where in ((self.releases, "publish-build"), (self.work, "starts")):       # a run that cannot count its starts does not start
            bucket.at = at; self.put_ask(); self.assertEqual(self.run_night(), 1); self.assertEqual([l for l in self.said if "RuntimeError" in l][-1:], [f"{RUN} {where} RuntimeError"]); self.assertNotIn(SECRET, "\n".join(self.said))
            bucket.at = lambda key: None; shutil.rmtree(self.work.root / "runs", True)

    def test_a_progress_that_cannot_be_put_costs_nothing(self):
        def at(key):
            if key.endswith("progress.json"): raise nt.BucketError("PUT", 500)
        self.work.at = at; self.put_ask(); self.assertEqual(self.run_night(), 0); self.assertIn(f"runs/{RUN}/like.json", self.work.puts)


class Interrupted(Base):
    def kill_at(self, bucket, end):
        def at(key):
            if key.endswith(end): raise Killed()
        bucket.at = at
        with self.assertRaises(Killed): self.run_night()
        bucket.at = lambda key: None

    def test_a_run_killed_during_the_build_leaves_the_volume_as_it_was(self):
        self.seed(); before = {k: v for k, v in self.kept().items() if k.startswith("dataset/")}; self.put_ask()
        self.kill_at(self.releases, "v12/DATACARD.md")
        self.assertEqual({k: v for k, v in self.kept().items() if k.startswith("dataset/")}, before)

    def test_started_again_it_ends_as_one_that_was_not_interrupted(self):
        clean = None
        for end in (None, "lists/5.json", "scenes.json", "like.json", "report.json"):
            for d in (self.work, self.releases): shutil.rmtree(d.root); d.root.mkdir(); d.puts.clear()
            for d in (self.keep, self.data): shutil.rmtree(d, True)
            self.seed(); self.put_ask()
            if end: self.kill_at(self.work, end)
            self.assertEqual(self.run_night(), 0, (end, self.said))
            got = {**{f"w/{k}": v for k, v in self.work.tree().items() if not k.endswith(("report.json", "progress.json", "log.txt", "starts.json"))}, **{f"r/{k}": v for k, v in self.releases.tree().items()}, **{f"k/{k}": v for k, v in self.kept().items()}}
            clean = clean or got
            self.assertEqual({k: got.get(k) for k in set(got) | set(clean) if got.get(k) != clean.get(k)}, {}, end)

    def test_the_steps_die_with_the_runner(self):
        (self.ctl / "step.py").write_text(STEP.replace('elif kind == "like":', 'elif kind == "like": __import__("time").sleep(60);'))
        self.put_ask(); n = self.night(); seen = []
        def at(key):
            if key.endswith("progress.json") and "like" in (self.data / "night/current.json").read_text() if (self.data / "night/current.json").exists() else False: seen.append(n.child.pid); raise Killed()
        self.work.at = at
        with self.assertRaises(Killed): n.run()
        self.assertIsNotNone(n.child.poll()); left = lambda: subprocess.run(["pgrep", "-g", str(seen[0])], capture_output=True).stdout
        for _ in range(100):        # killed at once; the machine may take a moment to clear them away
            if not left(): break
            time.sleep(0.1)
        self.assertEqual(left(), b"")


if __name__ == "__main__":
    unittest.main()
