"""The training as a job (spec 022 slice B): the newest whole release on the volume -> a model and its report, put as one pair and
made the current one last. A training that did not end, or wrote one file of the two, leaves the current one where it is.

    python ml/jobs/train.py run
"""
from __future__ import annotations
import json, os, re, shutil, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import parity  # noqa: E402
from night import PAIR, Night, Refused, from_env, sha  # noqa: E402

# One step through the night's own account of itself, so a training reads on the page as a night does.
STEP = ". ml/service/numerics.sh; R='python ml/dataset/night_report.py'; $R start; trap '$R finish' EXIT; $R run train -- python ml/local/recs.py train"


class Train(Night):
    KIND, RUN, STALE = "train", re.compile(r"^t-\d{8}-[0-9a-f]{8}$"), 6 * 3_600_000      # asked at 08:50 with the night's, begun at 11:30
    KINDS = ()

    def _own(self, a): return True
    def _command(self): return ["sh", "-c", STEP]
    def _env(self): return {"BANDPASS_DATA": self.data, "BANDPASS_ML": os.path.join(self.root, "ml"), "PYTHONUNBUFFERED": "1", "OMP_NUM_THREADS": "8", "OPENBLAS_NUM_THREADS": "8", "MKL_NUM_THREADS": "8"}

    def _work(self) -> int:
        self.at = "bring"; kept = os.path.join(self.keep, "dataset")
        whole = [int(m[1]) for m in (re.match(r"^v(\d+)$", n) for n in (os.listdir(kept) if os.path.isdir(kept) else [])) if m and os.path.exists(os.path.join(kept, m[0], "manifest.json"))]
        if not whole: raise Refused("no release on the volume")
        v = f"v{max(whole)}"; self._empty(); shutil.copytree(os.path.join(kept, v), os.path.join(self.data, "dataset", v))
        self.at = "steps"; code = self._steps()
        made = [os.path.join(self.data, rel) for rel in PAIR.values()]
        more = {"release_read": v}
        if code == 0 and not all(map(os.path.exists, made)): code = 1; more.update(outcome="failed", failed_step="model")
        if code == 0:
            self.at = "model"; run = self.ask["run"]
            for p in made: self.work.put(p, f"models/{run}/{os.path.basename(p)}")
            self._put_json(self.work, "models/current.json", {"run": run, "trained_at": int(os.path.getmtime(made[1]) * 1000), "files": [{"name": os.path.basename(p), "size": os.path.getsize(p), "sha256": sha(p)} for p in made]})
            self.model = run
            with open(os.path.join(self.data, "night/parity.json"), "w") as f: json.dump({"training": parity.training(self.data)}, f)
        return self._end(code, more)


if __name__ == "__main__":
    if sys.argv[1:] == ["run"]: sys.exit(from_env(Train).run())
    print(__doc__); sys.exit(2)
