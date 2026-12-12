"""The training as a job (spec 022 slice B): the newest whole release on the volume -> a model and its report, put as one pair and
made the current one last. A training that did not end, or wrote one file of the two, leaves the current one where it is.

    python ml/jobs/train.py run
"""
from __future__ import annotations
import calendar, json, os, re, shutil, sys, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from night import PAIR, PAIR_MORE, BucketError, Night, Refused, from_env, sha, whole  # noqa: E402

# One step through the night's own account of itself, so a training reads on the page as a night does.
STEP = ". ml/service/numerics.sh; R='python ml/dataset/night_report.py'; $R start; trap '$R finish' EXIT; $R run train -- python ml/local/recs.py train"


# Spec 025 slice 3 (BANDPASS_RECS=2): the plan is a step of its own, before the runner brings what it names. A plan that fails ends the run's account there.
PLAN = ". ml/service/numerics.sh; R='python ml/dataset/night_report.py'; $R start; $R run plan -- python ml/local/recs.py plan || { $R finish; exit 1; }"
# A table a step, each kept as it is made: a training that stops (a failed fit, a container taken back) goes on from the tables it has.
TABLE = ". ml/service/numerics.sh; R='python ml/dataset/night_report.py'; $R run table -- python ml/local/recs.py table || { $R finish; exit 1; }"
NEAR, LOOSE = 3, 14      # days: a model or a table made within NEAR of a cutoff's day is that cutoff's; with neither, a kept table within LOOSE (recs2.assign)


class Train(Night):
    KIND, RUN, STALE = "train", re.compile(r"^t-\d{8}-[0-9a-f]{8}$"), 6 * 3_600_000      # asked at 08:50 with the night's, begun at 11:30
    KINDS = ()
    MAX_STARTS = 4       # each table is kept as it is made, so a start is seldom all lost; the fits (35 minutes each) are

    def _own(self, a): return True
    def _command(self): return ["sh", "-c", STEP]
    def _env(self): return {"BANDPASS_DATA": self.data, "BANDPASS_ML": os.path.join(self.root, "ml"), "PYTHONUNBUFFERED": "1", "OMP_NUM_THREADS": "8", "OPENBLAS_NUM_THREADS": "8", "MKL_NUM_THREADS": "8"}

    def _work(self) -> int:
        self.at = "bring"; kept = os.path.join(self.keep, "dataset")
        whole = [int(m[1]) for m in (re.match(r"^v(\d+)$", n) for n in (os.listdir(kept) if os.path.isdir(kept) else [])) if m and os.path.exists(os.path.join(kept, m[0], "manifest.json"))]
        if not whole: raise Refused("no release on the volume")
        v = f"v{max(whole)}"; self._empty(); shutil.copytree(os.path.join(kept, v), os.path.join(self.data, "dataset", v))
        recs2 = os.environ.get("BANDPASS_RECS") == "2"
        if recs2:
            # Spec 025 slice 3: the week plans its days, is brought what they need (the steps hold no key), and trains.
            self.at = "plan"; code = self._steps(["sh", "-c", PLAN])
            if code == 0:
                self.at = "needs"; had = self._needs(); self.at = "steps"
                for _ in range(12):                           # the first training makes five; a week after, one
                    code = self._steps(["sh", "-c", TABLE])
                    if code: break
                    self._tables(had)
                    try:
                        with open(os.path.join(self.data, "recs/left.json")) as f: left = json.load(f)["left"]
                    except (OSError, ValueError, KeyError, TypeError): left = 0
                    if not left: break
                if code == 0: code = self._steps(["sh", "-c", STEP.replace("$R start; ", "")])
        else:
            self.at = "steps"; code = self._steps()
        names = [*PAIR, *(n for n, rel in PAIR_MORE.items() if os.path.exists(os.path.join(self.data, rel)))] if recs2 else list(PAIR)
        made = [os.path.join(self.data, {**PAIR, **PAIR_MORE}[n]) for n in names]
        more = {"release_read": v}
        if code == 0 and not all(map(os.path.exists, made)): code = 1; more.update(outcome="failed", failed_step="model")
        if code == 0:
            self.at = "model"; run = self.ask["run"]
            for p in made: self.work.put(p, f"models/{run}/{os.path.basename(p)}")
            keep = False
            if recs2:
                try:
                    with open(made[1]) as f: keep = json.load(f).get("gate", {}).get("replace") is False
                except (OSError, ValueError, AttributeError): keep = False
            if keep: more["gate"] = "kept"                    # the gate did not take it: put for whoever looks into it, and what serves stays (AC-12)
            else:
                self._put_json(self.work, "models/current.json", {"run": run, "trained_at": int(os.path.getmtime(made[1]) * 1000), "files": [{"name": os.path.basename(p), "size": os.path.getsize(p), "sha256": sha(p)} for p in made]})
                self.model = run
        return self._end(code, more)

    def _needs(self) -> set:
        """What the plan's days need, onto the disk: the pair in service (the gate scores it); for each cutoff its kept table, or
        its day's model where no table is kept; the gate's model. A day's is the one named within NEAR days of it. Each is
        whole and the one its list names, or it is left out and the training does without it. Returns the tables brought."""
        try:
            pair = self._json(self.work, "models/current.json")
            if pair is not None: self._pair(pair); self.model = None
        except (Refused, BucketError, KeyError, TypeError) as e:
            shutil.rmtree(os.path.join(self.data, "recs/model"), ignore_errors=True); os.makedirs(os.path.join(self.data, "recs/model")); self.out(f"{self.ask['run']} pair {type(e).__name__}")
        with open(os.path.join(self.data, "recs/plan.json")) as f: plan = json.load(f)
        day = re.compile(r"^(?:models/dated|tables)/(\d{4}-\d{2}-\d{2})\.json$")
        ms = lambda d: calendar.timegm(time.strptime(d, "%Y-%m-%d")) * 1000
        near = lambda target, days, within=NEAR: min((d for d in days if abs(ms(d) - ms(target)) <= within * 86_400_000), key=lambda d: abs(ms(d) - ms(target)), default=None)
        dated = sorted(m[1] for m in map(day.match, self.work.list("models/dated/")) if m); tables = sorted(m[1] for m in map(day.match, self.work.list("tables/")) if m)
        had = set()
        # A ranker is fit on one kind of model's lists, its gate model's (recs2.one_kind): a kept table of another kind is set
        # aside, so its day's model is brought and the table made again (round 3, a-cg). Written before kinds were: plain.
        g = near(plan.get("gate", "1970-01-01"), dated)
        try: kind = (self._json(self.work, f"models/dated/{g}.json") or {}).get("kind", "plain") if g else "plain"
        except (Refused, BucketError, AttributeError, ValueError): kind = "plain"
        from cg import ranker_kind                            # a table of this week's sources too (research 3, b-all): one made without them is set aside
        kind = ranker_kind(kind)
        def table(d):
            try:
                t = self._json(self.work, f"tables/{d}.json")
                if [f.get("name") for f in t["files"]] != [f"{d}.parquet", f"{d}.fans.json"]: raise Refused("its list is not one")
                for f in t["files"]: self._bring_file(f"tables/{f['name']}", f, f"recs/tables/{f['name']}")
                with open(os.path.join(self.data, "recs/tables", f"{d}.fans.json")) as f:
                    if (json.load(f) or {}).get("kind", "plain") != kind: raise Refused("of another kind than the gate's model")
                had.add(d); return True
            except (Refused, BucketError, KeyError, TypeError, AttributeError, ValueError) as e:
                for n in (f"{d}.parquet", f"{d}.fans.json"):
                    if os.path.exists(os.path.join(self.data, "recs/tables", n)): os.remove(os.path.join(self.data, "recs/tables", n))
                self.out(f"{self.ask['run']} table {d} {type(e).__name__}"); return False
        def model(d):
            to = os.path.join(self.data, "cg-at", d)
            try:
                p = self._json(self.work, f"models/dated/{d}.json")
                if sorted(f.get("name") for f in p["files"]) != ["catalog.npz", "weights.safetensors"] or not re.match(r"^t-\d{8}-[0-9a-f]{8}$", str(p.get("run"))) or not whole(p.get("T")): raise Refused("its pointer is not one")
                for f in p["files"]: self._bring_file(f"models/{p['run']}/{f['name']}", f, f"cg-at/{d}/{f['name']}")
                with open(os.path.join(to, "pointer.json"), "w") as f: json.dump({"run": p["run"], "T": p["T"]}, f)
            except (Refused, BucketError, KeyError, TypeError, AttributeError) as e:
                shutil.rmtree(to, ignore_errors=True); self.out(f"{self.ask['run']} model {d} {type(e).__name__}")
        os.makedirs(os.path.join(self.data, "recs/tables"), exist_ok=True)
        used = set()                                          # a day serves one cutoff
        for target in plan.get("anchors", []):
            free = [d for d in tables if d not in used]
            t = near(target, free)
            if t and table(t): used.add(t); continue
            m = near(target, [d for d in dated if d not in used])
            if m: model(m); used.add(m); continue
            t = near(target, free, LOOSE)
            if t and table(t): used.add(t)
        if g: model(g)
        return had

    def _tables(self, had: set):
        """The tables this week made, kept for the weeks that will use them again: the files, then the list that names them.
        `had` gains each, so one is put once."""
        d = os.path.join(self.data, "recs/tables")
        for name in sorted(n[:-8] for n in (os.listdir(d) if os.path.isdir(d) else []) if n.endswith(".parquet") and n[:-8] not in had):
            had.add(name)
            files = []
            for n in (f"{name}.parquet", f"{name}.fans.json"):
                p = os.path.join(d, n); self.work.put(p, f"tables/{n}"); files.append({"name": n, "size": os.path.getsize(p), "sha256": sha(p)})
            self._put_json(self.work, f"tables/{name}.json", {"files": files})


if __name__ == "__main__":
    if sys.argv[1:] == ["run"]: sys.exit(from_env(Train).run())
    print(__doc__); sys.exit(2)
