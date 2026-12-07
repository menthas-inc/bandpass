"""Modal's file (spec 022 B10): python3 ml/jobs/test_pins.py. No Modal account: a stand-in records what the file declares."""
import importlib, os, re, subprocess, sys, types, unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent; ROOT = HERE.parent.parent
# The image of the night (AC-11): ml/jobs/Dockerfile's pins, to the version. Change it there and here together.
PINS = {"numpy": "2.5.4", "pandas": "3.0.6", "pyarrow": "26.0.0", "scipy": "1.18.1", "scikit-learn": "1.9.1", "lightgbm": "4.7.0", "igraph": "1.0.0", "leidenalg": "0.12.0",
        # Spec 025: the candidate model. The night's image runs it on the CPU (the vectors); the weekly training's image on a GPU. The same versions in both.
        "torch": "2.15.0", "lightning": "2.6.6", "safetensors": "0.8.0"}


class Fn:
    def __init__(self, f, o): self.f, self.o, self.calls, self.with_, self.spawned = f, o, [], None, []
    def with_options(self, **o): g = Fn(self.f, {**self.o, **o}); g.with_ = o; Fn.last = g; return g
    def remote(self, *a): self.calls.append(a if (a or self.f.__name__ == "cg") else 1)
    def spawn(self, *a): self.spawned.append(a)


def load(local=True, **env):
    """app.py as `modal deploy` reads it, under an environment."""
    m = types.ModuleType("modal"); m.said = {}
    class App:
        def __init__(self, name): m.said["app"] = name
        def function(self, **o): return lambda f: Fn(f, o)
        def local_entrypoint(self, **_): return lambda f: f
    class Image:
        @staticmethod
        def from_dockerfile(path, **o): m.said.setdefault("images", []).append((str(path), o)); m.said.setdefault("image", (str(path), o)); i = Image(); i.path = str(path); return i
        def workdir(self, p): m.said["workdir"] = p; return self
        def env(self, e): i = Image(); i.path = self.path; i.vars = {**getattr(self, "vars", {}), **e}; return i
    m.App, m.Image, m.Cron = App, Image, lambda s: f"cron {s}"
    m.Volume = types.SimpleNamespace(from_name=lambda n, **o: types.SimpleNamespace(name=n, o=o, reload=lambda: m.said.setdefault("reload", 1), commit=lambda: None))
    m.Secret = types.SimpleNamespace(from_name=lambda n, **o: (n, tuple(o["required_keys"])))
    m.is_local = lambda: local
    old = {k: os.environ.pop(k, None) for k in ("JOBS_NIGHT", "JOBS_TRAIN", "JOBS_CG", "JOBS_RECS", "JOBS_RANKER", "JOBS_TRACKS", "JOBS_PLACE")}; os.environ.update(env); sys.modules["modal"] = m; sys.modules.pop("app", None); sys.path.insert(0, str(HERE))
    try: return importlib.import_module("app"), m
    finally:
        sys.path.remove(str(HERE))
        for k in ("JOBS_NIGHT", "JOBS_TRAIN", "JOBS_CG", "JOBS_RECS", "JOBS_RANKER", "JOBS_TRACKS", "JOBS_PLACE"): os.environ.pop(k, None)
        os.environ.update({k: v for k, v in old.items() if v is not None})


class Pins(unittest.TestCase):
    def test_the_image_is_the_jobs_own_and_its_packages_are_these(self):
        _, m = load(); path, o = m.said["image"]
        self.assertEqual((Path(path), Path(o["context_dir"])), (ROOT / "ml/jobs/Dockerfile", ROOT)); self.assertEqual(set(o), {"context_dir"}, "the .dockerignore decides what goes up"); self.assertEqual(m.said["workdir"], "/app")
        # The night's image alone also has duckdb (030's fans scorer); the GPU image does not need it.
        d = (ROOT / "ml/jobs/Dockerfile").read_text(); self.assertEqual(dict(re.findall(r"([a-z-]+)==([\d.]+)", d)), {**PINS, "duckdb": "2.0.1"});self.assertIn("FROM python:3.12-slim", d); self.assertIn("COPY ml/jobs/ ml/jobs/", d); self.assertIn("WORKDIR /app", d)
        self.assertEqual([l for l in (ROOT / ".dockerignore").read_text().splitlines() if l and l[0] != "#"][0], "*", "everything is left out that is not named: a .env beside it too"); self.assertFalse((ROOT / "ml/jobs/.dockerignore").exists() or (ROOT / "ml/jobs/Dockerfile.dockerignore").exists(), "Modal would read these first")
        self.assertNotIn("pip", (ROOT / "server/Dockerfile").read_text(), "the server's image has no Python since slice D")
        self.assertIn("!ml/jobs/", (ROOT / ".dockerignore").read_text())

    def test_the_candidate_models_packages_are_pinned_alike_in_both_images_and_the_weekly_training_has_a_gpu(self):
        a, m = load(); night_d, gpu_d = (ROOT / "ml/jobs/Dockerfile").read_text(), (ROOT / "ml/jobs/Dockerfile.gpu").read_text()
        self.assertEqual([Path(p) for p, _ in m.said["images"]], [ROOT / "ml/jobs/Dockerfile", ROOT / "ml/jobs/Dockerfile.gpu"])
        self.assertEqual(dict(re.findall(r"([a-z-]+)==([\d.]+)", gpu_d)), PINS, "the GPU image pins every package, to the night's versions")
        self.assertIn("download.pytorch.org/whl/cpu", night_d, "the night has no GPU: the CPU build"); self.assertNotIn("download.pytorch.org/whl/cpu", gpu_d)
        for d in (night_d, gpu_d): self.assertIn("COPY ml/cg/ ml/cg/", d); self.assertIn("import torch, lightning, safetensors", d, "a missing package fails the build, not a training")
        self.assertNotIn("tensorboard", night_d + gpu_d); self.assertIn("!ml/cg/", (ROOT / ".dockerignore").read_text())
        c = a.cg.o
        # Saturdays, so the week's model and the two dated ones the ranker asks for are there before Sunday's training; three at once at most, for a backfill by hand.
        self.assertEqual((c["gpu"], c["schedule"], c["timeout"], c["max_containers"], list(c["volumes"]), Path(c["image"].path).name), ("T4", "cron 0 13 * * 6", 5 * 3600, 3, ["/keep"], "Dockerfile.gpu"), "three trainings of an hour and their steps; a hang is not paid for ten hours")
        self.assertEqual(c["secrets"], [("bandpass-work", ("BANDPASS_R2_ENDPOINT", "BANDPASS_WORK_ID", "BANDPASS_WORK_PASS"))], "it reads the release off the volume: no key of the archive")
        self.assertEqual((Path(a.night.o["image"].path).name, Path(a.train.o["image"].path).name), ("Dockerfile", "Dockerfile"))
        a2, _ = load(JOBS_CG="0"); self.assertEqual((a2.cg.o["schedule"], a2.night.o["schedule"]), (None, "cron 0 9 * * *"))
        a.main("cg"); self.assertEqual(a.cg.calls, [()])
        a.main("cg", as_of="2026-09-13,2026-08-16"); self.assertEqual(a.cg.spawned, [("2026-09-13",), ("2026-08-16",)], "models of earlier days, each a call of its own")
        with self.assertRaises(SystemExit): a.main("cg", as_of="yesterday")
        d = a.dates.o; self.assertEqual((Path(d["image"].path).name, list(d["volumes"]), d.get("gpu"), d.get("schedule")), ("Dockerfile", ["/keep"], None, None))

    def test_the_new_rankers_path_is_one_setting_at_a_deploy_and_gives_the_training_its_room(self):
        a, _ = load(); self.assertEqual(getattr(a.night.o["image"], "vars", {}), {}, "unset, the steps are told nothing and run as they did"); self.assertEqual(a.train.o["memory"], (16_384, 32_768))
        a, _ = load(JOBS_RECS="2"); n, t = a.night.o, a.train.o
        self.assertEqual((n["image"].vars, t["image"].vars), ({"BANDPASS_RECS": "2"}, {"BANDPASS_RECS": "2"}))
        self.assertEqual((t["cpu"], t["memory"], t["timeout"]), ((8, 16), (32_768, 131_072), 10 * 3600), "a table of 12,000 fans and a fit of 87 million rows: the research's sizes")
        self.assertEqual((n["cpu"], n["memory"], n["timeout"]), ((2, 16), (16_384, 32_768), 6 * 3600))
        a, _ = load(JOBS_RECS="2", JOBS_RANKER="base", JOBS_TRACKS="1"); self.assertEqual(a.night.o["image"].vars, {"BANDPASS_RECS": "2", "BANDPASS_RANKER": "base", "LIST_TRACKS": "1"}, "the way back, and tracks in the list: each a setting")
        self.assertEqual(getattr(a.cg.o["image"], "vars", {}), {}, "the candidate model's own job has no such setting")
        a, _ = load(JOBS_RECS="2", JOBS_PLACE="1"); self.assertEqual(a.night.o["image"].vars, {"BANDPASS_RECS": "2", "PLACE": "1"}, "a run by hand may place the scenes atlas on a weekday (031)")

    def test_each_job_has_its_size_its_clock_and_only_its_keys(self):
        a, _ = load(); n, t = a.night.o, a.train.o
        self.assertEqual((n["cpu"], n["memory"], n["schedule"]), ((2, 16), (16_384, 32_768), "cron 0 9 * * *")); self.assertEqual((t["cpu"], t["memory"], t["schedule"]), ((4, 16), (16_384, 32_768), "cron 30 11 * * 0"))
        for o in (n, t): self.assertEqual((o["timeout"], o["retries"], o["max_containers"], list(o["volumes"])), (6 * 3600, 1, 1, ["/keep"])); self.assertNotIn("ephemeral_disk", o, "asking for more disk than comes with a container is billed as memory, 20 to 1")
        self.assertEqual(n["secrets"], [("bandpass-archive-read", ("BANDPASS_R2_ENDPOINT", "BANDPASS_ARCHIVE_ID", "BANDPASS_ARCHIVE_PASS")), ("bandpass-work", ("BANDPASS_R2_ENDPOINT", "BANDPASS_WORK_ID", "BANDPASS_WORK_PASS"))]); self.assertEqual(t["secrets"], n["secrets"][1:], "a training reads no archive")
        self.assertEqual((n["volumes"]["/keep"].name, n["volumes"]["/keep"].o), ("bandpass-keep", {"version": 2, "create_if_missing": True}))

    def test_turning_one_off_leaves_the_other(self):
        a, _ = load(JOBS_NIGHT="0"); self.assertEqual((a.night.o["schedule"], a.train.o["schedule"]), (None, "cron 30 11 * * 0"))
        a, _ = load(JOBS_TRAIN="0"); self.assertEqual((a.night.o["schedule"], a.train.o["schedule"]), ("cron 0 9 * * *", None))

    def test_a_run_by_hand_at_another_size_and_nothing_edited(self):
        a, _ = load(); a.main("train"); self.assertEqual(a.train.calls, [1]); self.assertEqual(a.night.calls, [])
        a.main("night", memory=65_536, cpu=8); self.assertEqual((Fn.last.with_, Fn.last.calls, a.night.calls), ({"memory": 65_536, "cpu": 8}, [1], []))
        a.main("night", memory=65_536); self.assertEqual(Fn.last.with_, {"memory": 65_536})
        with self.assertRaises(SystemExit): a.main("lunch")

    def test_in_the_container_it_runs_the_images_own_code_and_says_when_it_failed(self):
        a, m = load(local=False); seen = []
        for name, kind in (("night", "Night"), ("train", "Train")):
            mod = types.ModuleType(name); setattr(mod, kind, kind); job = types.SimpleNamespace(run=lambda: seen[-1][1]); mod.from_env = lambda job_=None, commit=None, **o: (seen.append((o.get("job", job_), seen_code[0], commit is not None)), job)[1]; sys.modules[name] = mod; self.addCleanup(sys.modules.pop, name, None)
        for code in (0, 1):
            seen_code = [code]
            for f in (a.night, a.train):
                if code:
                    with self.assertRaises(RuntimeError) as e: f.f()
                    self.assertRegex(str(e.exception), r"^(night|train) exit 1$")
                else: f.f()
        self.assertEqual([s[0] for s in seen], ["Night", "Train"] * 2); self.assertTrue(all(s[2] for s in seen)); self.assertIn("reload", m.said); self.assertEqual(sys.path[0], "/app/ml/jobs"); sys.path.remove("/app/ml/jobs")


if __name__ == "__main__":
    unittest.main()
