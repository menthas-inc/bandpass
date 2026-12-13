"""The training's runner (spec 022 B5): python3 ml/jobs/test_train.py. The same stubs and folders as test_night.py."""
import json, os, shutil, unittest
import test_night as tn
from test_night import NOW, SECRET
import train as tr
import cg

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
        mine = [k for k in self.work.puts if not k.endswith(("progress.json", "starts.json"))]
        self.assertEqual(mine, [f"models/{RUN}/ranker.txt", f"models/{RUN}/eval.json", "models/current.json"] + [f"runs/{RUN}/{k}" for k in ("log.txt", "report.json")])
        cur = self.work.json("models/current.json"); self.assertEqual((cur["run"], [f["name"] for f in cur["files"]], cur["trained_at"] > 0), (RUN, ["ranker.txt", "eval.json"], True))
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
        (self.work.root / f"runs/{RUN}/starts.json").unlink()        # an old ask is refused of a run that never began; one that began goes on (below)
        self.release("v12"); self.put_ask(asked_at=NOW - 6 * 3_600_000 - 1); self.assertEqual(self.train(), 0); self.put_ask(run=tn.RUN); self.assertEqual(self.train(), 1); self.put_ask(kind="night"); self.assertEqual(self.train(), 1)
        self.assertEqual(self.ran(), []); self.assertEqual([k for k in self.work.puts if not k.endswith("starts.json")], [], "a start that found no release counted itself and put nothing else")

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

class Recs2(Train):
    """Spec 025 slice 3: with BANDPASS_RECS=2 the training plans its days, is brought what they need, and its gate decides."""
    def setUp(self):
        super().setUp(); os.environ["BANDPASS_RECS"] = "2"; self.addCleanup(os.environ.pop, "BANDPASS_RECS", None); self.release("v12")
    def put(self, key, body):
        p = self.work.root / key; p.parent.mkdir(parents=True, exist_ok=True); p.write_text(body); return {"name": key.split("/")[-1], "size": len(body), "sha256": tn.hashlib.sha256(body.encode()).hexdigest()}
    def dated(self, day, run, kind=None):
        files = [self.put(f"models/{run}/weights.safetensors", "w " + day), self.put(f"models/{run}/catalog.npz", "c " + day)]
        self.put(f"models/dated/{day}.json", json.dumps({"run": run, "T": 1, "release": "v12", "files": files, **({"kind": kind} if kind else {})}))
    def table(self, day, kind=None):
        kind = kind or (cg.ranker_kind("plain") if cg.SRC5 else None)                  # unsaid: a table of the plain model, as the switch makes one (written before kinds were: none)
        t = self.put(f"tables/{day}.parquet", "kept table " + day); self.put(f"tables/{day}.json", json.dumps({"files": [t, self.put(f"tables/{day}.fans.json", json.dumps({"kind": kind}) if kind else "{}")]}))

    def test_a_kept_table_of_another_kind_than_the_gates_model_is_set_aside_and_made_again_from_its_days_model(self):
        # Round 3, a-cg: the candidate model gained the album's time. A ranker is fit on one kind of model's lists, its gate's.
        k = "album_age=True,album_vel=grid,vel_cell_days=7"
        self.served(); self.table("2026-07-12"); self.dated("2026-07-12", "t-20260712-000000b1", kind=k); self.table("2026-08-09", kind=cg.ranker_kind(k)); self.dated("2026-10-25", "t-20261025-000000b4", kind=k)
        self.put_ask(); self.assertEqual(self.train(), 0, self.said); b = json.loads((self.data / "brought.json").read_text())
        self.assertEqual(b["tables"], ["2026-08-09.fans.json", "2026-08-09.parquet"], "a table of the gate's kind comes as it is; one of another kind is set aside")
        self.assertEqual(sorted({x.split("/")[0] for x in b["cg"]}), ["2026-07-12", "2026-10-25"], "and its day's model comes to make it again")
        self.assertEqual((self.work.root / "tables/2026-07-12.parquet").read_text(), "table of 2026-07-12", "the table made again is kept in its place")

    def test_with_the_five_sources_on_a_kept_table_without_them_is_set_aside_and_one_with_them_comes(self):
        # Research 3, b-all: a table's kind says its sources too (cg.ranker_kind); the dated model's pointer says the model's alone.
        k = "album_age=True,album_vel=grid,vel_cell_days=7"; was = cg.SRC5; cg.SRC5 = True; self.addCleanup(setattr, cg, "SRC5", was)
        self.served(); self.table("2026-07-12", kind=k); self.dated("2026-07-12", "t-20260712-000000c1", kind=k); self.table("2026-08-09", kind=k + "+src5"); self.dated("2026-10-25", "t-20261025-000000c4", kind=k)
        self.put_ask(); self.assertEqual(self.train(), 0, self.said); b = json.loads((self.data / "brought.json").read_text())
        self.assertEqual(b["tables"], ["2026-08-09.fans.json", "2026-08-09.parquet"], "the table with the sources comes; the one without them is set aside")
        self.assertEqual(sorted({x.split("/")[0] for x in b["cg"]}), ["2026-07-12", "2026-10-25"], "and its day's model comes to make it again")
        cg.SRC5 = False; self.put_ask(run="t-20261129-0a1b2c3e"); self.assertEqual(self.train(), 0, self.said)
        self.assertNotIn("2026-08-09.parquet", json.loads((self.data / "brought.json").read_text())["tables"], "the switch off: a table with the sources is set aside in turn")
    def served(self):
        files = [self.put("models/t-20261122-00000000/ranker.txt", "the tree in service"), self.put("models/t-20261122-00000000/eval.json", "{}")]
        self.put("models/current.json", json.dumps({"run": "t-20261122-00000000", "trained_at": 1_700_000_000_000, "files": files}))

    def test_the_days_models_and_tables_are_brought_the_new_tables_kept_and_the_pair_of_three_made_current(self):
        self.served(); self.table("2026-07-12"); self.dated("2026-07-12", "t-20260712-000000a1"); self.dated("2026-08-08", "t-20260808-000000a2"); self.dated("2026-10-25", "t-20261025-000000a4")
        self.put_ask(); self.assertEqual(self.train(), 0, self.said); self.assertEqual(self.steps(), ["plan", "table", "train"])
        b = json.loads((self.data / "brought.json").read_text())
        self.assertEqual(b["model"], ["eval.json", "ranker.txt"], "the pair in service, for the gate"); self.assertEqual(b["tables"], ["2026-07-12.fans.json", "2026-07-12.parquet"], "a kept table comes as it is")
        self.assertEqual(b["cg"], [f"{d}/{n}" for d in ("2026-08-08", "2026-10-25") for n in ("catalog.npz", "pointer.json", "weights.safetensors")], "a model only where a table must be made (a day off its target is its day), and the gate's; none for a day with neither")
        mine = [k for k in self.work.puts if not k.endswith(("progress.json", "starts.json"))]
        self.assertEqual(mine, ["tables/2026-08-08.parquet", "tables/2026-08-08.fans.json", "tables/2026-08-08.json"] + [f"models/{RUN}/{n}" for n in ("ranker.txt", "eval.json", "ranker-base.txt")] + ["models/current.json"] + [f"runs/{RUN}/{k}" for k in ("log.txt", "report.json")])
        cur = self.work.json("models/current.json"); self.assertEqual((cur["run"], [f["name"] for f in cur["files"]]), (RUN, ["ranker.txt", "eval.json", "ranker-base.txt"]))
        t = self.work.json("tables/2026-08-08.json"); self.assertEqual([f["name"] for f in t["files"]], ["2026-08-08.parquet", "2026-08-08.fans.json"]); self.assertEqual(t["files"][0]["size"], len("table of 2026-08-08"))
        self.assertEqual(self.work.json(f"runs/{RUN}/report.json")["outcome"], "ok")

    def test_each_table_is_kept_as_it_is_made_so_a_training_that_stops_goes_on_from_there(self):
        self.served(); self.dated("2026-08-08", "t-20260808-000000a2"); self.dated("2026-09-06", "t-20260906-000000a3"); self.dated("2026-10-25", "t-20261025-000000a4"); (self.ctl / "fail").write_text("train")
        self.put_ask(); self.assertEqual(self.train(), 1); self.assertEqual(self.steps(), ["plan", "table", "table", "train"], "a step a table, then the fit, which fails here")
        self.assertEqual([k for k in self.work.puts if k.startswith("tables/")], [f"tables/2026-{d}.{x}" for d in ("08-08", "09-06") for x in ("parquet", "fans.json", "json")], "both are kept though no ranker was made")
        self.assertEqual(self.work.json("models/current.json")["run"], "t-20261122-00000000")

    def test_a_run_that_keeps_starting_is_stopped_by_its_own_count_not_by_the_bill(self):
        # Modal starts a function again when it takes its container back, with no limit of its own; a run counts its starts in the bucket.
        self.served(); self.dated("2026-08-08", "t-20260808-000000a2"); self.dated("2026-10-25", "t-20261025-000000a4")
        self.put_ask(); (self.work.root / f"runs/{RUN}").mkdir(parents=True, exist_ok=True); (self.work.root / f"runs/{RUN}/starts.json").write_text(json.dumps({"n": tr.Train.MAX_STARTS}))
        self.assertEqual(self.train(), 1); self.assertEqual(self.ran(), [], "nothing is run"); self.assertTrue(any("started" in l for l in self.said), self.said)
        r = self.work.json(f"runs/{RUN}/report.json"); self.assertEqual((r["outcome"], r["failed_step"]), ("failed", "restarts"))
        self.said.clear(); self.assertEqual(self.train(), 0); self.assertEqual(self.said, ["no ask"], "and its report ends the asking: a further start does nothing")

    def test_a_run_that_began_in_time_goes_on_after_a_restart_past_the_asks_age(self):
        # 2026-12-13: a training's third restart came six hours and a half after its ask and said "no ask", five tables short.
        self.served(); self.put_ask(asked_at=NOW - 6 * 3_600_000 - 1)
        (self.work.root / f"runs/{RUN}").mkdir(parents=True, exist_ok=True); (self.work.root / f"runs/{RUN}/starts.json").write_text(json.dumps({"n": 1}))
        self.train(); self.assertNotIn("no ask", self.said); self.assertEqual(self.work.json(f"runs/{RUN}/starts.json")["n"], 2, "it counted this start and went on")

    def test_a_ranker_the_gate_does_not_take_is_kept_and_what_serves_stays(self):
        self.served(); self.dated("2026-09-06", "t-20260906-000000a3"); self.dated("2026-10-25", "t-20261025-000000a4"); (self.ctl / "worse").write_text("")
        self.put_ask(); self.assertEqual(self.train(), 0, self.said)
        self.assertEqual(self.work.json("models/current.json")["run"], "t-20261122-00000000"); self.assertIn(f"models/{RUN}/ranker.txt", self.work.puts, "kept, for whoever looks into it")
        r = self.work.json(f"runs/{RUN}/report.json"); self.assertEqual((r["outcome"], r["gate"], r["model"]), ("ok", "kept", None))

    def test_a_model_or_a_table_that_is_not_the_one_named_is_not_brought(self):
        self.served(); self.dated("2026-09-06", "t-20260906-000000a3"); self.dated("2026-10-25", "t-20261025-000000a4"); self.table("2026-08-09")
        (self.work.root / "models/t-20260906-000000a3/catalog.npz").write_text("another"); (self.work.root / "tables/2026-08-09.parquet").write_text("another")
        self.put_ask(); self.train(); b = json.loads((self.data / "brought.json").read_text())
        self.assertEqual((b["tables"], sorted({x.split("/")[0] for x in b["cg"]})), ([], ["2026-10-25"]), "each is whole and the one its list names, or absent")

    def test_a_cutoff_with_no_day_of_its_own_is_brought_a_kept_table_within_two_weeks(self):
        # The plan's cutoffs: 07-12, 08-09, 09-06. 08-09 has a model a day off (its day); 09-06 has neither and takes the table of two weeks before; 07-12 has nothing within two weeks.
        self.served(); self.table("2026-08-23"); self.table("2026-06-27"); self.dated("2026-08-08", "t-20260808-000000a2"); self.dated("2026-10-25", "t-20261025-000000a4")
        self.put_ask(); self.train(); b = json.loads((self.data / "brought.json").read_text())
        self.assertEqual(b["tables"], ["2026-08-23.fans.json", "2026-08-23.parquet"]); self.assertEqual(sorted({x.split("/")[0] for x in b["cg"]}), ["2026-08-08", "2026-10-25"])

    def test_the_night_takes_a_pair_of_three_and_refuses_a_name_that_is_not_the_pairs(self):
        files = [self.put(f"models/{RUN}/{n}", n) for n in ("ranker.txt", "eval.json", "ranker-base.txt")]; self.put("models/current.json", json.dumps({"run": RUN, "trained_at": 1, "files": files}))
        ask = {"run": tn.RUN, "kind": "night", "asked_at": NOW, "upto": 1999, "fans": [5], "version": 13, **json.loads((tn.chunks() / "ask").read_text())}
        (self.work.root / "asks").mkdir(exist_ok=True); (self.work.root / "asks/night.json").write_text(json.dumps(ask))
        self.assertEqual(self.night().run(), 0, self.said); self.assertEqual((self.data / "recs/model/ranker-base.txt").read_text(), "ranker-base.txt")
        self.assertEqual(self.ran()[1][2].get("BANDPASS_RECS"), "2", "the night's steps are told which path they are on")
        shutil.rmtree(self.data); (self.work.root / f"runs/{tn.RUN}").exists() and shutil.rmtree(self.work.root / f"runs/{tn.RUN}")
        files.append(self.put(f"models/{RUN}/run.py", "x")); self.put("models/current.json", json.dumps({"run": RUN, "trained_at": 1, "files": files}))
        self.assertEqual(self.night().run(), 1); self.assertTrue(any("not one" in l for l in self.said), self.said)


for _name in [n for n in vars(Train) if n.startswith("test_")]: setattr(Recs2, _name, None)       # Train's own tests are Train's: here only its helpers are wanted


if __name__ == "__main__":
    unittest.main()
