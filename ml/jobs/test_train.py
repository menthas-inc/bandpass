"""The training's runner (spec 022 B5): python3 ml/jobs/test_train.py. The same stubs and folders as test_night.py."""
import json, os, shutil, unittest
import test_night as tn
from test_night import NOW, SECRET
import train as tr

RUN = "t-20261129-0a1b2c3d"


class Train(tn.Base):
    def setUp(self):
        super().setUp()
        self.ask = {"run": RUN, "kind": "train", "asked_at": NOW - 160 * 60_000, "upto": 1999, "count": 1999, "rollups": "0" * 64}
    def put_ask(self, **o):
        (self.work.root / "asks").mkdir(exist_ok=True); (self.work.root / "asks/train.json").write_text(json.dumps({**self.ask, **o}))
    def train(self):
        def commit(): self.commits += 1
        return tr.Train(archive=self.archive, work=self.work, releases=self.releases, data=self.data, keep=self.keep, root=tn.ROOT, now=lambda: NOW, out=self.said.append, commit=commit, poll=0.02, path=f"{self.ctl}:{os.environ['PATH']}").run()
    def release(self, v, whole=True):
        d = self.keep / "dataset" / v / "tables"; d.mkdir(parents=True); (d / "collection.parquet").write_text(v)
        if whole: (self.keep / "dataset" / v / "manifest.json").write_text("{}")

    def test_the_newest_whole_release_is_read_and_the_pair_goes_up_before_it_is_current(self):
        for v, whole in (("v9", True), ("v12", True), ("v13", False)): self.release(v, whole)
        (self.keep / "dataset/v14.tmp").mkdir(); self.put_ask(); self.assertEqual(self.train(), 0, self.said)
        self.assertEqual(self.steps(), ["train"]); self.assertEqual(self.ran()[0][1], ["train"]); self.assertEqual(json.loads((self.data / "seen.json").read_text()), ["v12"])
        mine = [k for k in self.work.puts if not k.endswith("progress.json")]
        self.assertEqual(mine, [f"models/{RUN}/ranker.txt", f"models/{RUN}/eval.json", "models/current.json"] + [f"runs/{RUN}/{k}" for k in ("parity.json", "log.txt", "report.json")])
        cur = self.work.json("models/current.json"); self.assertEqual((cur["run"], [f["name"] for f in cur["files"]], cur["trained_at"] > 0), (RUN, ["ranker.txt", "eval.json"], True))
        self.assertEqual(self.work.json(f"runs/{RUN}/parity.json"), {"training": {"release": "v12", "cutoff": "2026-10-26", "val_fans": 3000, "fans_sha": "abc", "recall": 10.9}})
        r = self.work.json(f"runs/{RUN}/report.json"); self.assertEqual([r[k] for k in ("run", "kind", "outcome", "model", "release_read")], [RUN, "train", "ok", RUN, "v12"])
        self.assertEqual(self.archive.puts + self.releases.puts, [])

    def test_the_night_after_takes_the_pair(self):
        self.release("v12"); self.put_ask(); self.train(); shutil.rmtree(self.data)
        (self.work.root / "asks/night.json").write_text(json.dumps({"run": tn.RUN, "kind": "night", "asked_at": NOW, "upto": 1999, "fans": [5], "version": 13, **json.loads((tn.chunks() / "ask").read_text())}))
        self.assertEqual(self.night().run(), 0, self.said); self.assertEqual(json.loads((self.data / "recs/5.json").read_text())["model"], "tonight's tree"); self.assertEqual(self.work.json(f"runs/{tn.RUN}/lists.json")["model"], RUN)

    def test_nothing_is_current_after_a_failure(self):
        (self.work.root / "models").mkdir(); (self.work.root / "models/current.json").write_text("the old one"); self.release("v12")
        self.break_step("train"); self.put_ask(); self.assertEqual(self.train(), 1)
        r = self.work.json(f"runs/{RUN}/report.json"); self.assertEqual((r["outcome"], r["failed_step"], r["model"]), ("failed", "train", None)); self.assertNotIn(f"models/{RUN}/ranker.txt", self.work.puts)
        self.assertTrue(any(l.endswith("exit 1 ValueError") for l in self.said), self.said); self.assertNotIn(SECRET, "\n".join(self.said))
        (self.ctl / "fail").unlink(); (self.work.root / f"runs/{RUN}/report.json").unlink(); (self.ctl / "half").write_text("")     # it ended, and wrote one file of the two
        self.assertEqual(self.train(), 1); self.assertEqual((self.work.root / "models/current.json").read_text(), "the old one"); r = self.work.json(f"runs/{RUN}/report.json"); self.assertEqual((r["outcome"], r["failed_step"]), ("failed", "model"))
        (self.ctl / "half").unlink(); (self.work.root / f"runs/{RUN}/report.json").unlink()
        def at(key):
            if key.endswith("eval.json"): raise tn.nt.BucketError("PUT", 500)
        self.work.at = at; self.assertEqual(self.train(), 1); self.assertEqual((self.work.root / "models/current.json").read_text(), "the old one")

    def test_no_release_no_ask_an_old_one_and_a_nights_each_train_nothing(self):
        self.assertEqual(self.train(), 0); self.assertEqual(self.said, ["no ask"]); self.put_ask(); self.assertEqual(self.train(), 1); self.assertIn("no release", self.said[-1])
        self.release("v12"); self.put_ask(asked_at=NOW - 6 * 3_600_000 - 1); self.assertEqual(self.train(), 0); self.put_ask(run=tn.RUN); self.assertEqual(self.train(), 1); self.put_ask(kind="night"); self.assertEqual(self.train(), 1)
        self.assertEqual(self.ran(), []); self.assertEqual(self.work.puts, [])

    def test_it_needs_no_key_of_the_archive(self):
        env = {"BANDPASS_R2_ENDPOINT": "https://x.example", "BANDPASS_WORK_ID": "a", "BANDPASS_WORK_PASS": "b"}; os.environ.update(env); self.addCleanup(lambda: [os.environ.pop(k) for k in env])
        j = tn.nt.from_env(job=tr.Train); self.assertIsNone(j.archive); self.assertEqual((j.work.name, j.releases.name), ("bandpass-work", "bandpass-releases"))

    def test_the_training_is_given_no_credential_and_the_same_threads(self):
        os.environ["BANDPASS_WORK_PASS"] = "x"; self.addCleanup(os.environ.pop, "BANDPASS_WORK_PASS"); self.release("v12"); self.put_ask(); self.train(); env = self.ran()[0][2]
        self.assertEqual([env[k] for k in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "MKL_NUM_THREADS")], ["8"] * 3); self.assertEqual(sorted(k for k in env if k.startswith("BANDPASS")), ["BANDPASS_DATA", "BANDPASS_ML"])


    def test_the_training_runs_on_the_nights_numerics_baseline(self):
        # 2026-11-26: the night pins numpy and OpenBLAS below AVX-512 on x86; the training on Modal's mixed fleet needs the same.
        (self.ctl / "uname").write_text("#!/bin/sh\necho x86_64\n"); (self.ctl / "uname").chmod(0o755)
        self.release("v12"); self.put_ask(); self.train(); env = self.ran()[0][2]
        self.assertEqual((env.get("NPY_DISABLE_CPU_FEATURES"), env.get("OPENBLAS_CORETYPE")), ("AVX512F AVX512_SKX", "Haswell"))

if __name__ == "__main__":
    unittest.main()
