"""The night as a job (spec 022 slice B): reads the server's ask, brings the data, runs the server's own night script, and puts
each kind in the bucket as it is made. No Modal here: ml/jobs/app.py calls `Night(...).run()`; by hand, `python ml/jobs/night.py run`.

    python ml/jobs/night.py run               one night, from the environment
    python ml/jobs/night.py publish <kind>    called by the script after each kind: asks the runner to put it, and waits

What it prints goes to the provider's log: the run, a step's name, its time, its exit code, and the class of an error. Everything
else a step prints goes to the run's own file (BP-6). The steps hold no credential: the runner puts, they ask (SEC-1).
"""
from __future__ import annotations
import glob, hashlib, json, os, re, shutil, signal, subprocess, sys, tempfile, time

SHA = re.compile(r"^[0-9a-f]{64}$")
MARK = ".bandpass-job"     # in the data folder: this one is the job's own and may be emptied
PAIR = {"ranker.txt": "recs/model/ranker.txt", "eval.json": "recs/model/eval.json"}
PAIR_MORE = {"ranker-base.txt": "recs/model/ranker-base.txt"}     # spec 025 slice 3: the week's ranker without a candidate model, in a pair of the new kind
PASSED = ("BANDPASS_RECS", "BANDPASS_RANKER", "LIST_TRACKS", "PLACE")      # the settings a step is told, when they are set: which path it is on, and nothing that opens anything
KINDS = ("build", "lists", "scenes", "like", "vectors", "atlas", "picks")
# Spec 025: the candidate model in use, named by a pointer of its own (models/cg.json): the training writes the pair's pointer whole.
CG = {"weights.safetensors": True, "catalog.npz": True, "near.bin": False, "health.json": False}      # name -> needed
PICKS = re.compile(r"^p-\d{8}-[0-9a-f]{8}$")      # spec 036: the week's picks file, named by a pointer of its own (models/picks.json), never by cg.json's
ERROR = re.compile(r"^(?:[A-Za-z_]\w*\.)*([A-Za-z_]\w{0,60}(?:Error|Exception|Interrupt|Exit))(?::|$)")


class BucketError(Exception):
    """A call that failed, as the client says it: the method and the status, no more."""


class Refused(Exception):
    """The ask, or what it names, is not what it should be. The reason is ours and holds no data."""


class Bucket:
    """One bucket, through the server's own client (server/bucket.mjs), with its own credential."""
    def __init__(self, name, root, endpoint, id_, pass_):
        self.name, self.root = name, root
        self.env = {"PATH": os.environ.get("PATH", ""), "BANDPASS_R2_ENDPOINT": endpoint, "BANDPASS_R2_ID": id_, "BANDPASS_R2_PASS": pass_}
    def _call(self, *args):
        r = subprocess.run(["node", "--no-warnings", os.path.join(self.root, "server/bucket.mjs"), self.name, *map(str, args)], capture_output=True, text=True, env=self.env)
        if r.returncode: raise BucketError(r.stderr.strip()[-200:])
    def get(self, key, to) -> bool:
        os.makedirs(os.path.dirname(str(to)), exist_ok=True)
        try: self._call("get", key, to)
        except BucketError as e:
            if str(e).endswith("not there"): return False
            raise
        return True
    def put(self, file, key): self._call("put", file, key)
    def sync(self, prefix, to): self._call("sync", prefix, to)
    def list(self, prefix) -> list:
        """The keys under a prefix (spec 025: the dated candidate models)."""
        r = subprocess.run(["node", "--no-warnings", os.path.join(self.root, "server/bucket.mjs"), self.name, "list", prefix], capture_output=True, text=True, env=self.env)
        if r.returncode: raise BucketError(r.stderr.strip()[-200:])
        return [l.split("\t", 1)[1] for l in r.stdout.splitlines() if "\t" in l]


def sha(path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        while b := f.read(1 << 20): h.update(b)
    return h.hexdigest()


def whole(v) -> bool: return type(v) is int and v >= 0


def copy_whole(src, dst):
    """One file, whole or not at all, with its time."""
    os.makedirs(os.path.dirname(dst), exist_ok=True); shutil.copy2(src, dst + ".part"); os.replace(dst + ".part", dst)


class Night:
    KIND, RUN, STALE = "night", re.compile(r"^n-\d{8}-[0-9a-f]{8}$"), 2 * 3_600_000
    KINDS = KINDS
    MAX_STARTS = 2       # a night taken back once is made again from its start (49 minutes); a third start is something else

    def __init__(self, *, archive, work, releases, data, keep, root, now=lambda: int(time.time() * 1000), out=print, commit=lambda: None, poll=1.0, path=None):
        self.archive, self.work, self.releases, self.data, self.keep, self.root = archive, work, releases, str(data), str(keep), str(root)
        self.now, self.out, self.commit, self.poll, self.path = now, out, commit, poll, path or os.environ.get("PATH", "")
        self.child = None; self.shown = 0; self.last = None; self.model = None; self.at = "start"

    def run(self) -> int:
        """The exit code. What goes wrong in the runner is said as its class; a container going away is nobody's to catch."""
        self.tmp = tempfile.mkdtemp()
        try:
            self.ask = self._ask()
            if self.ask is None:
                self.out("no ask"); return 0
            # Modal starts a function again when it takes its container back, and names no limit to it (its documentation, 2026-12-03).
            # A run counts its own starts where a new container can read them; one too many ends with a report, which ends the asking.
            self.at = "starts"; n = self._json(self.work, self._key("starts.json")); n = (n.get("n", 0) if isinstance(n, dict) and whole(n.get("n", 0)) else 0) + 1
            if n > self.MAX_STARTS:
                self.out(f"{self.ask['run']} stopped: started {n - 1} times and never ended"); self._report({"outcome": "failed", "failed_step": "restarts"}); return 1
            self._put_json(self.work, self._key("starts.json"), {"n": n})
            return self._work()
        except Exception as e:
            self.out(f"{getattr(self, 'ask', None) and self.ask['run'] or self.KIND} {self.at} {type(e).__name__}{': ' + str(e) if isinstance(e, Refused) else ''}")
            return 1
        finally:
            self._kill(); shutil.rmtree(self.tmp, ignore_errors=True)

    # ---- the ask ----
    def _json(self, bucket, key):
        p = os.path.join(self.tmp, "json")
        if not bucket.get(key, p): return None
        with open(p) as f: return json.load(f)
    def _put_json(self, bucket, key, value):
        p = os.path.join(self.tmp, "put.json")
        with open(p, "w") as f: json.dump(value, f)
        bucket.put(p, key)
    def _key(self, rest): return f"runs/{self.ask['run']}/{rest}"

    def _ask(self):
        a = self._json(self.work, f"asks/{self.KIND}.json")
        if a is None: return None
        ok = (isinstance(a, dict) and a.get("kind") == self.KIND and isinstance(a.get("run"), str) and self.RUN.match(a["run"]) and whole(a.get("asked_at")) and whole(a.get("upto")) and a["upto"] % 1000 == 999
              and whole(a.get("count")) and isinstance(a.get("rollups"), str) and SHA.match(a["rollups"]) and self._own(a))
        if not ok: raise Refused("the ask is not one")
        if self._json(self.work, f"runs/{a['run']}/report.json") is not None: return None
        # An ask's age is for a run not yet begun: one that began in time goes on after a restart (2026-12-13: a training's third
        # restart came past six hours and ended five tables short). Its own count of starts (MAX_STARTS) is what ends it.
        if self.now() - a["asked_at"] > self.STALE and self._json(self.work, f"runs/{a['run']}/starts.json") is None: return None
        return a
    def _own(self, a) -> bool:
        return whole(a.get("version")) and a["version"] > 0 and isinstance(a.get("fans"), list) and bool(a["fans"]) and all(whole(f) and f > 0 for f in a["fans"])

    # ---- the night ----
    def _work(self) -> int:
        self.at = "bring"; self._bring()
        held = self._assemble()
        if held is not None:
            self.out(f"{self.ask['run']} archive exit 1"); self._report({"outcome": "failed", "failed_step": "archive", "archive": {"asked": self.ask["count"], "held": held}}); return 1
        self.at = "state"; self._state(); self._cg(); self._scenes2(); self._picks()
        self.at = "steps"; code = self._steps()
        return self._end(code)

    def _end(self, code: int, more: dict | None = None) -> int:
        """The run's own files, then its account, last of all."""
        self.at = "report"
        if os.path.exists(os.path.join(self.data, "night/log.txt")): self.work.put(os.path.join(self.data, "night/log.txt"), self._key("log.txt"))
        try:
            with open(os.path.join(self.data, "night/latest.json")) as f: r = json.load(f)
        except (OSError, ValueError): r = {"outcome": "failed"}
        if code and r.get("outcome") == "ok": r = {**r, "outcome": "failed", "failed_step": "publish"}
        self._report({**r, **(more or {})})
        self.commit()
        return 1 if code else 0

    def _report(self, r):
        a = self.ask; self._put_json(self.work, self._key("report.json"), {**r, "run": a["run"], "kind": self.KIND, "upto": a["upto"], "version": a.get("version"), "model": self.model})

    def _empty(self):
        """The container's own disk, laid out as the server's /data: emptied only when it is the job's."""
        if os.path.isdir(self.data) and os.listdir(self.data) and not os.path.exists(os.path.join(self.data, MARK)): raise Refused("the data folder is not the job's own")
        os.makedirs(self.data, exist_ok=True)
        open(os.path.join(self.data, MARK), "w").close()
        for n in os.listdir(self.data):
            p = os.path.join(self.data, n)
            if n != MARK: shutil.rmtree(p) if os.path.isdir(p) else os.remove(p)
        for d in ("night", "recs/model", "scenes", "like", "vectors", "scenes2/source", ".publish"): os.makedirs(os.path.join(self.data, d))

    def _bring(self):
        self._empty(); kept = os.path.join(self.keep, "dataset")
        if os.path.isdir(kept): shutil.copytree(kept, os.path.join(self.data, "dataset"), ignore=lambda _, names: [n for n in names if n.endswith((".part", ".tmp"))])
        self.archive.sync("v1/", os.path.join(self.keep, "archive"))

    def _assemble(self):
        """archive.db out of the chunk files, by the server's own code. None when it is the asked one; else how many it holds."""
        self.at = "archive"; a = self.ask
        r = subprocess.run(["node", "--no-warnings", os.path.join(self.root, "server/seal.mjs"), "restore", os.path.join(self.keep, "archive"), os.path.join(self.data, "archive.db"), str(a["upto"])],
                           capture_output=True, text=True, env={"PATH": os.environ.get("PATH", "")})
        m = re.search(r"^\d+ chunks, (\d+) answers up to (\d+), checksum [0-9a-f]{64}, roll-ups ([0-9a-f]{64})$", r.stdout.strip())
        if r.returncode or not m: return 0
        return None if (int(m[1]), int(m[2]), m[3]) == (a["count"], a["upto"], a["rollups"]) else int(m[1])

    def _bring_file(self, key, f, rel):
        to = os.path.join(self.data, rel)
        if not self.work.get(key, to) or os.path.getsize(to) != f["size"] or sha(to) != f["sha256"]: raise Refused(f"{os.path.basename(rel)} is not the one named")
        if whole(f.get("at")): os.utime(to, (f["at"] / 1000, f["at"] / 1000))     # the report reads `trained_at` off the file

    def _state(self):
        """What a night starts from: the current pair, written down under this run the first time, so that a run
        started again starts from the same."""
        start = self._json(self.work, self._key("start.json"))
        if start is None:
            start = {"pair": self._json(self.work, "models/current.json")}
            self._put_json(self.work, self._key("start.json"), start)
        pair = start["pair"]
        if pair is None: return
        self._pair(pair)

    def _pair(self, pair):
        """The pair in service onto the disk: the two files every pair has, and the third a pair of the new kind has; no other name."""
        names = [f.get("name") for f in pair["files"]] if isinstance(pair, dict) and isinstance(pair.get("files"), list) and all(isinstance(f, dict) for f in pair["files"]) else None
        if names is None or not re.match(r"^t-\d{8}-[0-9a-f]{8}$", str(pair.get("run"))) or len(set(names)) != len(names) or not set(PAIR) <= set(names) <= set(PAIR) | set(PAIR_MORE):
            raise Refused("the current model is not one")
        for f in pair["files"]: self._bring_file(f"models/{pair['run']}/{f['name']}", {**f, "at": pair["trained_at"]}, {**PAIR, **PAIR_MORE}[f["name"]])
        self.model = pair["run"]

    def _cg(self):
        """The candidate model in use into <data>/cg, or nothing at all: a pointer or a file that is not what it should be costs
        the night its vectors and nothing else."""
        to = os.path.join(self.data, "cg")
        try:
            cg = self._json(self.work, "models/cg.json")
            if cg is None: return
            names = [f.get("name") for f in cg["files"]] if isinstance(cg, dict) and isinstance(cg.get("files"), list) and all(isinstance(f, dict) for f in cg["files"]) else None
            if names is None or not re.match(r"^t-\d{8}-[0-9a-f]{8}$", str(cg.get("run"))) or len(set(names)) != len(names) or any(n not in CG for n in names) or any(need and n not in names for n, need in CG.items()):
                raise Refused("the candidate model is not one")
            os.makedirs(to, exist_ok=True)
            for f in cg["files"]: self._bring_file(f"models/{cg['run']}/{f['name']}", {**f, "at": cg.get("trained_at")}, f"cg/{f['name']}")
            with open(os.path.join(to, "pointer.json"), "w") as f: json.dump({"run": cg["run"], "trained_at": cg.get("trained_at")}, f)     # the vectors name the model they are from
        except (Refused, BucketError, KeyError, TypeError, OSError) as e:
            shutil.rmtree(to, ignore_errors=True); self.out(f"{self.ask['run']} cg {type(e).__name__}")

    def _scenes2(self):
        """The scenes atlas's frozen source files into <data>/scenes2/source, from a pointer like _cg()'s (spec
        031): a one-time upload to the bucket, never a volume mount. Absent is not an error — scenes2.py place()'s
        own bootstrap just has nothing to bootstrap from yet, the same way a fresh server with no cg pointer falls
        back to the base ranker."""
        to = os.path.join(self.data, "scenes2", "source")
        try:
            p = self._json(self.work, "models/scenes2.json")
            if p is None: return
            names = [f.get("name") for f in p["files"]] if isinstance(p, dict) and isinstance(p.get("files"), list) and all(isinstance(f, dict) for f in p["files"]) else None
            if names is None or not isinstance(p.get("version"), str) or not p["version"] or len(set(names)) != len(names):
                raise Refused("the scenes atlas source is not one")
            os.makedirs(to, exist_ok=True)
            for f in p["files"]: self._bring_file(f"models/scenes2/{p['version']}/{f['name']}", f, f"scenes2/source/{f['name']}")
        except (Refused, BucketError, KeyError, TypeError, OSError) as e:
            shutil.rmtree(to, ignore_errors=True); self.out(f"{self.ask['run']} scenes2 {type(e).__name__}")

    def _picks(self):
        """The week's picks file into <data>/picks/picks.db, from models/picks.json: absent is not an error, and one that is not what it names is left out
        (spec 036): the night goes on, and publishes no picks."""
        to = os.path.join(self.data, "picks")
        try:
            p = self._json(self.work, "models/picks.json")
            if p is None: return
            files = p["files"] if isinstance(p, dict) and isinstance(p.get("files"), list) else None
            if files is None or len(files) != 1 or not isinstance(files[0], dict) or files[0].get("name") != "picks.db" or not PICKS.match(str(p.get("run"))): raise Refused("the picks file is not one")
            os.makedirs(to, exist_ok=True); self._bring_file(f"models/picks/{p['run']}/picks.db", files[0], "picks/picks.db")
        except (Refused, BucketError, KeyError, TypeError, OSError) as e:
            shutil.rmtree(to, ignore_errors=True); self.out(f"{self.ask['run']} picks {type(e).__name__}")

    # ---- the steps ----
    def _steps(self, command=None) -> int:
        env = {"PATH": self.path, "HOME": os.environ.get("HOME", "/root"), "DATA_DIR": self.data, **self._env(), **{k: os.environ[k] for k in PASSED if os.environ.get(k)}}
        with open(os.path.join(self.data, "night/log.txt"), "ab") as log:
            self.child = subprocess.Popen(command or self._command(), cwd=self.root, env=env, stdin=subprocess.DEVNULL, stdout=log, stderr=log, start_new_session=True)
        while self.child.poll() is None:
            self._look(); time.sleep(self.poll)
        self._look()
        return self.child.returncode
    def _command(self): return ["sh", os.path.join(self.root, "ml/service/nightly-server.sh")]
    def _env(self):
        a = self.ask
        return {"FANS": ",".join(map(str, a["fans"])), "TRAIN": "0", "UPTO": str(a["upto"]), "VERSION": str(a["version"]),
                "PUBLISH": f"{sys.executable} {os.path.abspath(__file__)} publish"}

    def _kill(self):
        if self.child is not None:
            try: os.killpg(self.child.pid, signal.SIGKILL)
            except ProcessLookupError: pass
            self.child.wait()

    def _look(self):
        """One turn beside the steps: what they have done goes to the log and to progress.json; a kind they ask for is put."""
        steps = []
        try:
            with open(os.path.join(self.data, "night/steps.jsonl")) as f: steps = [r for r in map(json.loads, f) if "name" in r]
        except (OSError, ValueError): pass
        for s in steps[self.shown:]:
            self.out(f"{self.ask['run']} {s['name']} {s['seconds']}s exit {s['code']}{' ' + self._error() if s['code'] else ''}".rstrip())
        self.shown = len(steps)
        try:
            with open(os.path.join(self.data, "night/current.json")) as f: current = json.load(f)
        except (OSError, ValueError): current = None
        if (steps, current) != self.last:
            self.last = (steps, current)
            try: self._put_json(self.work, self._key("progress.json"), {"run": self.ask["run"], "kind": self.KIND, "steps": steps, "current": current})
            except BucketError as e: self.out(f"{self.ask['run']} progress {type(e).__name__}")       # the page's, and the next one replaces it
        for kind in self.KINDS:
            asked, done = (os.path.join(self.data, ".publish", f"{kind}.{x}") for x in ("ask", "done"))
            if os.path.exists(asked) and not os.path.exists(done):
                code = 0
                try: getattr(self, "_put_" + kind)()
                except Exception as e: code = 1; self.out(f"{self.ask['run']} publish-{kind} {type(e).__name__}")
                with open(done + ".tmp", "w") as f: f.write(str(code))
                os.replace(done + ".tmp", done)

    def _error(self) -> str:
        """The class of the last error in the run's file. Never its message."""
        try:
            with open(os.path.join(self.data, "night/log.txt"), "rb") as f:
                f.seek(max(0, os.path.getsize(f.name) - 65_536)); text = f.read().decode("utf-8", "replace")
        except OSError: return ""
        _, found, tail = text.rpartition("Traceback (most recent call last):")
        return next((m[1] for m in map(ERROR.match, tail.splitlines()) if m), "") if found else ""

    # ---- what is put, kind by kind ----
    def _files(self, kind, files, not_scored):
        """The files, then the list that makes them a kind."""
        a = self.ask; out = []
        for rel, name in files:
            p = os.path.join(self.data, rel); self.work.put(p, self._key(f"{kind}/{name}")); out.append({"name": name, "size": os.path.getsize(p), "sha256": sha(p)})
        self._put_json(self.work, self._key(f"{kind}.json"), {"run": a["run"], "kind": kind, "built_at": self.now(), "upto": a["upto"], "model": self.model, "files": out, "not_scored": not_scored})
    def _fans(self, kind, folder):
        have = [f for f in self.ask["fans"] if os.path.exists(os.path.join(self.data, folder, f"{f}.json"))]
        self._files(kind, [(f"{folder}/{f}.json", f"{f}.json") for f in have], [f for f in self.ask["fans"] if f not in have])

    def _put_build(self):
        v = f"v{self.ask['version']}"; here = os.path.join(self.data, "dataset", v); p = os.path.join(self.tmp, "manifest")
        if not self.releases.get(f"{v}/manifest.json", p):        # whole once its manifest is there, and then never written again
            with open(os.path.join(here, "manifest.json")) as f: named = json.load(f)["files"]
            for name in sorted({*named, "DATACARD.md", "bench.py"}): self.releases.put(os.path.join(here, name), f"{v}/{name}")
            self.releases.put(os.path.join(here, "manifest.json"), f"{v}/manifest.json")
        self._keep(v)
    def _put_lists(self): self._fans("lists", "recs")
    def _put_scenes(self): self._fans("scenes", "scenes")
    def _put_like(self): self._files("like", [("like/index.db", "index.db")], [])
    def _put_vectors(self): self._files("vectors", [("vectors/vectors.db", "vectors.db")], [])
    def _put_atlas(self): self._files("atlas", [("scenes2/atlas.db", "atlas.db")], [])
    def _put_picks(self): self._files("picks", [("picks/picks.db", "picks.db")], [])

    def _keep(self, v):
        """The parts and the release onto the volume, now that the build has ended: parts first, their sealed list last."""
        src, dst = os.path.join(self.data, "dataset"), os.path.join(self.keep, "dataset")
        for p in sorted(glob.glob(os.path.join(src, "parts", "*", "*"))):
            to = os.path.join(dst, os.path.relpath(p, src))
            if not os.path.exists(to) or (os.path.getsize(to), int(os.path.getmtime(to))) != (os.path.getsize(p), int(os.path.getmtime(p))): copy_whole(p, to)
        copy_whole(os.path.join(src, "parts", "state.json"), os.path.join(dst, "parts", "state.json"))
        tmp = os.path.join(dst, v + ".tmp"); shutil.rmtree(tmp, ignore_errors=True); shutil.copytree(os.path.join(src, v), tmp)
        shutil.rmtree(os.path.join(dst, v), ignore_errors=True); os.rename(tmp, os.path.join(dst, v))
        old = sorted((int(m[1]) for m in (re.match(r"^v(\d+)$", n) for n in os.listdir(dst)) if m))[:-2]
        for n in old: shutil.rmtree(os.path.join(dst, f"v{n}"))
        self.commit()


def publish(kind: str, data: str) -> int:
    d = os.path.join(data, ".publish"); done = os.path.join(d, f"{kind}.done")
    open(os.path.join(d, f"{kind}.ask"), "w").close()
    while not os.path.exists(done): time.sleep(0.05)
    with open(done) as f: return int(f.read())


def from_env(job=Night, commit=lambda: None):
    e = os.environ; root = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "../.."))
    bucket = lambda name, who: Bucket(name, root, e["BANDPASS_R2_ENDPOINT"], e[f"BANDPASS_{who}_ID"], e[f"BANDPASS_{who}_PASS"])
    return job(archive=bucket("bandpass-archive", "ARCHIVE") if "BANDPASS_ARCHIVE_ID" in e else None, work=bucket("bandpass-work", "WORK"), releases=bucket("bandpass-releases", "WORK"), data=e.get("DATA_DIR", "/data"), keep=e.get("BANDPASS_KEEP", "/keep"), root=root, commit=commit)


if __name__ == "__main__":
    if sys.argv[1:] == ["run"]: sys.exit(from_env().run())
    elif len(sys.argv) == 3 and sys.argv[1] == "publish" and sys.argv[2] in KINDS: sys.exit(publish(sys.argv[2], os.environ["DATA_DIR"]))
    else: print(__doc__); sys.exit(2)
