"""The new night's ranker (spec 025 slice 3): a tiny release, tiny candidate models trained on a CPU, the week's training and the
night's lists. Needs lightgbm, torch, lightning, safetensors, pandas, pyarrow (the jobs' image; on the Mac, in Docker:
docker run --rm -i --memory 6g -v "$PWD/ml":/work -v bandpass-ml-cache:/root/.cache -w /work bandpass-ml sh -c "pip install -q lightning==2.6.6 && python local/test_recs2.py")."""
import json, os, shutil, sys, tempfile, unittest, warnings
from pathlib import Path
import numpy as np, pandas as pd

warnings.filterwarnings("ignore")
HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parent / "cg"), str(HERE.parent / "jobs"), str(HERE.parent / "research/v2-models/bench")]
import recs, recs2 as R2  # noqa: E402
import cg  # noqa: E402

DAY = recs.DAY
T0 = int(pd.Timestamp("2026-06-07", tz="UTC").timestamp() * 1000)      # a Sunday
TINY = {"epochs": 2, "batch": 16, "uniform": 8, "lr": 0.02, "warmup": 2, "dim": 64, "depth": 1, "heads": 2, "log_every": 2, "workers": 0}


def world(root: Path, v="v3", weeks=60):
    """Two scenes of 145 albums and five singles each; every fan buys two things a week inside their scene, from forty weeks before T0 to twenty after."""
    rng = np.random.default_rng(0); rows = []
    for f in range(1, 241):
        s = f % 2
        for w in range(weeks):
            for a in rng.choice(150, 2, replace=False):
                at = T0 + (w - 40) * 7 * DAY + int(rng.integers(0, 6 * DAY))
                rows.append((f, "t", 9000 + s * 10 + (a - 145), np.nan, 90 + s, at) if a >= 145 else (f, "a", 1000 + s * 200 + a, 1000.0 + s * 200 + a, s * 20 + a % 10, at))
    P = pd.DataFrame([{"fan_id": f, "item_type": k, "item_id": i, "album": al, "band_id": float(b), "label_id": np.nan, "genre_id": float(b % 2), "sale_item_type": "a" if k == "a" else "t",
                       "purchased": float(at), "is_person": f == 1} for f, k, i, al, b, at in rows]).drop_duplicates(["fan_id", "item_type", "item_id"])
    d = root / "dataset" / v / "tables"; d.mkdir(parents=True); P.to_parquet(d / "collection.parquet")
    pd.DataFrame({"kind": "coll", "fan_id": P.fan_id.unique(), "deep": 0, "fetched_at": T0 + 25 * 7 * DAY}).to_parquet(d / "pages.parquet")
    (root / "dataset" / v / "manifest.json").write_text("{}")
    return P


class Pure(unittest.TestCase):
    def test_the_purchases_are_the_rounds(self):
        import bench as B
        with tempfile.TemporaryDirectory() as d:
            P = world(Path(d))
            C = R2.frame(P); want = B.purchases(P.drop(columns="sale_item_type"))
            self.assertTrue(C[["fan_id", "album", "band_id", "t", "is_person"]].equals(want[["fan_id", "album", "band_id", "t", "is_person"]])); self.assertTrue((C.album < 0).any())
            self.assertTrue((C.ent == C.album).all()); P.loc[P.index[0], "sale_item_type"] = "s"
            self.assertEqual(int((R2.frame(P).ent != R2.frame(P).album).sum()), 1, "a subscription's delivery is its band, for the scenes, as the night's loader has it")

    def test_recall_counts_every_purchase_and_the_niche_row_only_albums_with_5_to_49_buyers(self):
        T = 100 * DAY
        C = pd.DataFrame([(f, 1, 50 * DAY) for f in range(1, 8)] + [(f, 2, 50 * DAY) for f in range(1, 4)] + [(9, 1, 101 * DAY), (9, 2, 101 * DAY), (9, 3, 102 * DAY), (8, 1, 101 * DAY)], columns=["fan_id", "album", "t"])
        F = pd.DataFrame({"fan": [9, 9, 9, 8], "album": [1, 2, 7, 1], "y": [1, 1, 0, 1], "pop": np.log1p([7, 3, 60, 7])})
        r = R2.recalls(F, [0.9, 0.1, 0.5, 1.0], C, T, k=1); self.assertEqual((round(r[9], 4), r[8]), (round(1 / 3, 4), 1.0), "fan 9 bought three things; one is first")
        n = R2.recalls(F, [0.9, 0.1, 0.5, 1.0], C, T, k=2, niche=True); self.assertEqual(n.to_dict(), {8: 1.0, 9: 1.0}, "album 1 has seven buyers; album 2 has three and album 3 none: not in the row, above or below the line")
        self.assertEqual(R2.recalls(F, [0.1, 0.9, 0.5, 1.0], C, T, k=1, niche=True)[9], 0.0)

    def test_the_gate_replaces_unless_worse(self):
        self.assertEqual(R2.verdict([0.0, -0.4, 0.4], 10.0, 10.0)[0], True); self.assertEqual(R2.verdict([-0.3, -0.7, 0.1], 10.0, 10.4)[0], True, "a tie, and inside the guard")
        self.assertEqual(R2.verdict([-0.5, -0.9, -0.1], 12.0, 10.0), (False, "recall@100 clearly below the one in service"))
        self.assertEqual(R2.verdict([0.5, 0.1, 0.9], 9.4, 10.0), (False, "albums with 5 to 49 buyers fell past the guard"))
        a, b = pd.Series({1: 1.0, 2: 0.5}), pd.Series({1: 0.5, 3: 1.0}); d = R2.paired(a, b); self.assertEqual(d[0], round((0.5 + 0.5 - 1.0) / 3 * 100, 2)); self.assertLessEqual(d[1], d[0]); self.assertGreaterEqual(d[2], d[0])

    def test_a_cutoff_takes_the_model_nearest_its_day_within_three(self):
        have = {"2026-09-05": R2.day_ms("2026-09-05") + 9 * 3_600_000, "2026-09-13": R2.day_ms("2026-09-13"), "2026-08-01": R2.day_ms("2026-08-01")}
        self.assertEqual([R2.nearest(t, have) for t in ("2026-09-06", "2026-09-13", "2026-09-10", "2026-08-05", "2026-07-01")], ["2026-09-05", "2026-09-13", "2026-09-13", None, None])
        self.assertIsNone(R2.nearest("2026-09-06", {}))

    def test_a_cutoff_with_no_day_of_its_own_takes_a_kept_table_within_two_weeks_and_a_table_serves_one_cutoff(self):
        ms = R2.day_ms; kept = {d: ms(d) for d in ("2026-05-17", "2026-06-14", "2026-07-12", "2026-08-09", "2026-09-06")}
        # The week after the first training: every cutoff is seven days on. The newest has its model; the others take last week's tables.
        self.assertEqual(R2.assign(["2026-05-24", "2026-06-21", "2026-07-19", "2026-08-16", "2026-09-13"], kept, {"2026-09-13": ms("2026-09-13")}), ["2026-05-17", "2026-06-14", "2026-07-12", "2026-08-09", "2026-09-13"])
        # Two weeks on, each is between two tables: five different days all the same.
        got = R2.assign(["2026-05-31", "2026-06-28", "2026-07-26", "2026-08-23", "2026-09-20"], kept | {"2026-09-13": ms("2026-09-13")}, {"2026-09-20": ms("2026-09-20")})
        self.assertEqual((len(set(got)), got[-1], None in got), (5, "2026-09-20", False))
        # A day of its own comes first; a model alone is never stretched; fifteen days is too far.
        self.assertEqual(R2.assign(["2026-09-06", "2026-09-20"], kept, {}), ["2026-09-06", None])
        self.assertEqual(R2.assign(["2026-08-16"], {}, {"2026-08-09": ms("2026-08-09")}), [None]); self.assertEqual(R2.assign(["2026-09-21"], kept, {}), [None])


    def test_the_five_sources_read_no_purchase_from_T_on(self):
        # Research 3, b-all: a purchase planted after T changes no source's score or list; the same one before T does (so the plant reaches it).
        T, H = 300 * DAY, 3_600_000; rng = np.random.default_rng(3)
        C0 = pd.DataFrame([(f, int(a), float(a % 60), T + int(d) * DAY) for f in range(1, 91) for a, d in zip(rng.choice(np.arange(1, 421), 40, replace=False), rng.integers(-200, 0, 40))],
                          columns=["fan_id", "album", "band_id", "t"]).assign(label_id=np.nan).sort_values("t", kind="stable").reset_index(drop=True)
        U = rng.normal(size=(91, 8)).astype(np.float32); U /= np.linalg.norm(U, axis=1, keepdims=True); ui = pd.Index(np.arange(1, 92))
        def run(C):
            g = recs.Graph(C, T); M, new = R2.more(g, R2.sourced(g, C, U, ui), [1, 2, 3], {f: g.ents[:5] for f in (1, 2, 3)})
            return M.set_index(["fan", "album"]).sort_index(), {f: sorted(v) for f, v in new.items()}
        plant = lambda C, rows: pd.concat([C, pd.DataFrame(rows, columns=["fan_id", "album", "t"]).assign(band_id=lambda d: (d.album % 60).astype(float), label_id=np.nan)[C.columns]], ignore_index=True).sort_values("t", kind="stable").reset_index(drop=True)
        mine, held = set(C0.album[C0.fan_id == 1]), C0.album.value_counts()
        u = int(C0[C0.album.isin(mine) & (C0.fan_id != 1)].fan_id.iloc[0]); theirs = set(C0.album[C0.fan_id == u])
        z = int(next(a for a in held.index[held >= 2] if a not in mine and a not in theirs))
        seed = int(C0[C0.fan_id == 1].album.iloc[-1])                                  # fan 1's newest purchase: a cart seed
        Cs = plant(C0, [(u, seed, T - H)]) if seed not in theirs else C0                 # u's newest cart opens an hour before T with it
        for name, cols, C, after, before in (("wdecay", ["src_wdecay"], C0, [(1, z, T + DAY)], [(1, z, T - DAY)]),
                                             ("wr", ["wr180", "wr365", "src_wr180", "src_wr365"], C0, [(u, z, T + DAY)], [(u, z, T - DAY)]),
                                             ("knn", ["knn", "src_knn"], C0, [(u, z, T + DAY)], [(u, z, T - DAY)]),
                                             ("cart", ["cart", "src_cart"], Cs, [(u, z, T + H)], [(u, z, T - 2 * H)])):
            (b, bn), (a, an), (m, _) = run(C), run(plant(C, after)), run(plant(C, before))
            self.assertTrue(a[cols].equals(b[cols]) and an == bn, f"{name}: a purchase after T reached it")
            self.assertFalse(m[cols].reindex(b.index).fillna(-1).equals(b[cols].fillna(-1)) and len(m) == len(b), f"{name}: the plant before T must move it")

    def test_a_share_of_the_list_is_kept_for_bands_the_fan_has_nothing_from(self):
        # 300 known-band albums scored above 100 new-band ones: the ranker alone would list known bands only
        F = pd.DataFrame({"album": np.arange(400), "own_band": np.r_[np.full(300, 1.0), np.zeros(100)], "score": np.r_[np.linspace(10, 5, 300), np.linspace(4, 1, 100)]})
        L = R2.share(F)
        self.assertEqual(len(L), 200)
        self.assertEqual(int((L.own_band == 0).sum()), R2.NEW_SHARE)
        self.assertEqual(L.album.tolist(), [*range(200 - R2.NEW_SHARE), *range(300, 300 + R2.NEW_SHARE)], "the known bands' best, then the new bands' best, in score order")
        few = R2.share(F.head(310))                                    # ten new-band albums: the rest of the list is known bands
        self.assertEqual(int((few.own_band == 0).sum()), 10); self.assertEqual(len(few), 200)
        ahead = F.assign(score=-F.score)                               # new bands already ahead: the ranker's own top 200, untouched
        self.assertEqual(R2.share(ahead).album.tolist(), ahead.sort_values("score", ascending=False).head(200).album.tolist())


class Week(unittest.TestCase):
    """One world and its models for the class: a model as of each day the plan names."""
    @classmethod
    def setUpClass(cls):
        cls.t = Path(tempfile.mkdtemp()); cls.data = cls.t / "data"; world(cls.data)
        cls.was = (recs.DATA, recs.OUT, recs.N_WALK, recs.N_EASE, recs.N_NEW, recs.EASE_ITEMS); recs.DATA, recs.OUT = str(cls.data), str(cls.data / "recs")
        recs.N_WALK, recs.N_EASE, recs.N_NEW, recs.EASE_ITEMS = 30, 30, 10, 200         # the night's 300 each is more than this world's albums
        cls.plan = R2.plan()
        import test_night as tn
        cls.work = tn.Folder(cls.t / "work")
        for day in (cls.plan["gate"], *cls.plan["anchors"][-3:]):
            assert cg.weekly(cls.work, str(cls.data), out=lambda *_: None, train=lambda out, **k: cg.train(out, cfg=TINY, accelerator="cpu"), cfg=TINY, as_of=day) == 0
            p = cls.work.json(f"models/dated/{day}.json"); d = cls.data / "cg-at" / day; d.mkdir(parents=True)
            for f in p["files"]: shutil.copy(cls.work.root / f"models/{p['run']}/{f['name']}", d / f["name"])
            (d / "pointer.json").write_text(json.dumps({"run": p["run"], "T": p["T"]}))
    @classmethod
    def tearDownClass(cls): recs.DATA, recs.OUT, recs.N_WALK, recs.N_EASE, recs.N_NEW, recs.EASE_ITEMS = cls.was; shutil.rmtree(cls.t, True)

    def test_1_the_plan_is_on_the_weekly_calendar(self):
        p = self.plan; days = [pd.Timestamp(d) for d in (p["gate"], *p["anchors"])]
        self.assertTrue(all(d.dayofweek == 6 for d in days)); self.assertEqual([(days[0] - d).days for d in days[1:]], [49 + 28 * k for k in (4, 3, 2, 1, 0)])
        self.assertEqual(json.loads((self.data / "recs/plan.json").read_text()), p); self.assertGreater(p["gate_fans"], 10)

    def test_2_a_table_has_the_models_albums_as_rows_its_score_on_every_row_it_can_place_and_the_label(self):
        C, A, person, _ = R2.load(); day = self.plan["anchors"][-1]; folder, T = R2.models()[day]
        fans = recs.sample_fans(C, T, person, ("train",), 30, day, recs.last_read("v3"))
        F = R2.table(C, A, fans, folder, T, TINY)
        self.assertEqual(set(F.fan), set(fans)); self.assertTrue(set(R2.CG_FEATURES) <= set(F.columns) and "cg_top" not in F and "src_extra" not in F)
        self.assertTrue(F.cg.notna().all(), "a model made as of the table's own day places every row"); self.assertGreater(int(F.src_cg.sum()), 0); self.assertGreater(int(F.y.sum()), 0)
        self.assertTrue((F["T"] == T).all()); self.assertFalse(F.duplicated(["fan", "album"]).any())
        own_ = {f: set(C[(C.fan_id == f) & (C.t < T)].album) for f in fans}; self.assertFalse(any(a in own_[f] for f, a in zip(F.fan, F.album)), "nothing a fan holds is a row")
        self.assertTrue((F[F.album < 0].album.isin(C.album)).all())
        # A model a week older than the table: an album first sold in that week is placed by its band and genre, and a row it cannot place keeps no score.
        older, To = R2.models()[self.plan["anchors"][-2]]; G = R2.table(C, A, fans[:10], older, T, TINY)
        self.assertEqual(set(G.fan), set(fans[:10])); self.assertGreaterEqual(int(G.cg.notna().sum()), int(0.9 * len(G)))

    def test_3_the_week_fits_two_rankers_gates_the_new_one_and_keeps_its_tables(self):
        # A table at a time first (the runner keeps each as it is made, so a training stopped halfway goes on from there): the first of the plan's with none, and how many are left.
        td = self.data / "recs/tables"; first = [f"{self.plan['anchors'][-3]}.{x}" for x in ("fans.json", "parquet")]
        self.assertEqual(R2.table_next(TINY, n_fans=60), 2); self.assertEqual(sorted(os.listdir(td)), first); made = {f: os.path.getmtime(td / f) for f in first}
        self.assertEqual(R2.table_next(TINY, n_fans=60), 1); self.assertEqual(json.loads((self.data / "recs/left.json").read_text()), {"left": 1}); self.assertEqual(len(os.listdir(td)), 4)
        ev = R2.train(TINY, n_fans=60, n_gate=40); md = self.data / "recs/model"; self.assertEqual({f: os.path.getmtime(td / f) for f in first}, made, "the training reads a table made before it")
        self.assertEqual(R2.table_next(TINY, n_fans=60), 0, "none to make: none made")
        self.assertEqual(sorted(os.listdir(md)), ["eval.json", "ranker-base.txt", "ranker.txt"]); self.assertEqual(json.loads((md / "eval.json").read_text()), ev)
        self.assertEqual((ev["serve"], ev["gate"], ev["cutoffs"], ev["cutoff"]), ("cg", {"replace": True, "why": "nothing in service to compare with", "served": None}, self.plan["anchors"][-3:], self.plan["gate"]))
        self.assertEqual(ev["features"], recs.FEATURES + R2.CG_FEATURES + (R2.SRC_FEATURES if cg.SRC5 else [])); self.assertEqual(ev["features_base"], recs.FEATURES); self.assertEqual(set(ev["recall100"]), {"cg", "base", "blend", "model"}); self.assertIn("cg", ev["niche300"])
        tabs = sorted(os.listdir(self.data / "recs/tables")); self.assertEqual(tabs, sorted(f"{d}.{x}" for d in self.plan["anchors"][-3:] for x in ("fans.json", "parquet")))
        at = {f: os.path.getmtime(self.data / "recs/tables" / f) for f in tabs}
        # The week after: the tables are read, not made again, and the new ranker is set against the one in service on the same rows.
        ev2 = R2.train(TINY, n_fans=60, n_gate=40)
        self.assertEqual({f: os.path.getmtime(self.data / "recs/tables" / f) for f in tabs}, at); self.assertEqual(ev2["gate"]["served"], "cg"); self.assertIn("served", ev2["recall100"])
        self.assertEqual(ev2["cg_minus_served"][0], 0.0, "the same tables, seed and settings: the same ranker"); self.assertTrue(ev2["gate"]["replace"])
        # With too few cutoffs it stops, and what is in service stands.
        hide = self.data / "cg-hidden"; os.rename(self.data / "cg-at", hide); shutil.rmtree(self.data / "recs/tables")
        try:
            with self.assertRaises(SystemExit): R2.train(TINY, n_fans=60, n_gate=40)
            self.assertEqual(json.loads((md / "eval.json").read_text()), ev2)
        finally: os.rename(hide, self.data / "cg-at")

    def test_4_the_night_lists_through_the_model_or_without_it_and_never_a_lone_track_until_asked(self):
        if not (self.data / "recs/model/ranker.txt").exists(): R2.train(TINY, n_fans=60, n_gate=40)
        cgd = self.data / "cg"; src = self.data / "cg-at" / self.plan["gate"]
        shutil.copytree(src, cgd, dirs_exist_ok=True)
        got = R2.predict([2, 3, 99999], TINY); self.assertEqual(sorted(got), ["2.json", "3.json"])
        L = json.loads((self.data / "recs/2.json").read_text()); self.assertEqual((L["served"], L["fan_id"], L["cg"]), ("cg", 2, json.loads((cgd / "pointer.json").read_text())["run"]))
        self.assertTrue(0 < len(L["items"]) <= 200 and all("album_id" in i and i["album_id"] > 0 for i in L["items"])); self.assertEqual([i["rank"] for i in L["items"]], list(range(1, len(L["items"]) + 1)))
        held = set(R2.load()[0].query("fan_id == 2").album); self.assertFalse(held & {i["album_id"] for i in L["items"]})
        os.environ["BANDPASS_RANKER"] = "base"
        try: R2.predict([2], TINY); self.assertEqual(json.loads((self.data / "recs/2.json").read_text())["served"], "base")
        finally: del os.environ["BANDPASS_RANKER"]
        shutil.rmtree(cgd); R2.predict([2], TINY); B = json.loads((self.data / "recs/2.json").read_text()); self.assertEqual(B["served"], "base"); self.assertNotIn("cg", B)
        # A model that is there and cannot be read costs the night nothing.
        cgd.mkdir(); (cgd / "weights.safetensors").write_text("not one"); shutil.copy(src / "catalog.npz", cgd / "catalog.npz"); (cgd / "pointer.json").write_text("{}")
        R2.predict([2], TINY); self.assertEqual(json.loads((self.data / "recs/2.json").read_text())["served"], "base"); shutil.rmtree(cgd)
        # No pair of the new kind: the night's own path.
        ev = json.loads((self.data / "recs/model/eval.json").read_text()); (self.data / "recs/model/eval.json").write_text(json.dumps({**ev, "serve": "blend"}))
        was, asked = recs.predict, []; recs.predict = lambda fans=None: asked.append(fans) or "the night's own"
        try: self.assertEqual(R2.predict([2], TINY), "the night's own"); self.assertEqual(asked, [[2]])
        finally: recs.predict = was; (self.data / "recs/model/eval.json").write_text(json.dumps(ev))

    def test_5_asked_for_a_track_sold_on_its_own_is_an_item_of_its_own_with_its_own_words(self):
        if not (self.data / "recs/model/ranker.txt").exists(): R2.train(TINY, n_fans=60, n_gate=40)
        d = self.data / "dataset/parts/singles"; d.mkdir(parents=True, exist_ok=True); ids = [9000 + s * 10 + k for s in (0, 1) for k in range(5)]
        # Two rows a track: a page's, then the release's own answer, which wins. An album's words part holds one album with a single's number.
        pd.DataFrame([{"rid": r, "track_id": t, "band_id": 90 + (t // 10) % 2, "title": f"{src} {t}", "artist": f"band of {t}", "art_id": t + 1, "src": src} for t in ids for r, src in ((1, "details"), (2, "page"))]).to_parquet(d / "c000000.parquet")
        w = self.data / "dataset/parts/words"; w.mkdir(parents=True, exist_ok=True)
        pd.DataFrame([{"rid": 1, "album_id": 9000, "band_id": 5, "title": "an album with a single's number", "artist": "x", "art_id": 7, "track_id": 8, "src": "details"}]).to_parquet(w / "c000000.parquet")
        os.environ["LIST_TRACKS"] = "1"
        try: R2.predict([2, 3], TINY)
        finally: del os.environ["LIST_TRACKS"]
        items = [i for f in (2, 3) for i in json.loads((self.data / f"recs/{f}.json").read_text())["items"]]; lone = [i for i in items if "album_id" not in i]
        self.assertTrue(lone, "the world's singles are bought as often as its albums: one is ranked"); self.assertTrue(all(i["track_id"] in ids for i in lone))
        for i in lone: self.assertEqual((i["title"], i["artist"], i["art_id"], i["band_id"]), (f"details {i['track_id']}", f"band of {i['track_id']}", i["track_id"] + 1, 90 + (i["track_id"] // 10) % 2))
        self.assertTrue(all(("album_id" in i) != (i.get("track_id") in ids) for i in items), "an item is an album or a lone track, never both")
        R2.predict([2], TINY); self.assertTrue(all("album_id" in i for i in json.loads((self.data / "recs/2.json").read_text())["items"]), "unasked, none")

    def test_6_with_the_five_sources_on_the_week_makes_its_tables_and_ranker_with_them_and_the_night_feeds_each_ranker_its_own(self):
        # Research 3, b-all `cg2+src5`. The switch decides what the week makes; the night follows the ranker it has.
        if not (self.data / "recs/model/ranker.txt").exists(): R2.train(TINY, n_fans=60, n_gate=40)
        cgd = self.data / "cg"; shutil.copytree(self.data / "cg-at" / self.plan["gate"], cgd, dirs_exist_ok=True)
        widened, real = [], R2.widen; R2.widen = lambda *a, **k: widened.append(1) or real(*a, **k)
        lists = R2.N_CG, R2.N_THIN; R2.N_CG, R2.N_THIN = 10, 5; self.addCleanup(setattr, R2, "N_CG", lists[0]); self.addCleanup(setattr, R2, "N_THIN", lists[1])   # the model's 600 would be this world's whole catalogue: nothing left to add
        was = cg.SRC5; cg.SRC5 = True
        try:
            ev0 = json.loads((self.data / "recs/model/eval.json").read_text())
            if not R2.wide(ev0["cg_kind"]):                                                # a ranker fit without them, the switch on: served as it was, on the table it knows
                R2.predict([2], TINY); self.assertEqual((json.loads((self.data / "recs/2.json").read_text())["served"], widened), ("cg", []))
            else: shutil.rmtree(self.data / "recs/tables")                               # made with the model's 600 by the tests before: made again with the short lists
            ev = R2.train(TINY, n_fans=60, n_gate=40)
        finally: cg.SRC5 = was
        self.assertTrue(R2.wide(ev["cg_kind"])); self.assertEqual(ev["features"], recs.FEATURES + R2.CG_FEATURES + R2.SRC_FEATURES)
        for d in ev["cutoffs"]:
            t = pd.read_parquet(self.data / f"recs/tables/{d}.parquet"); self.assertTrue(R2.wide(json.loads((self.data / f"recs/tables/{d}.fans.json").read_text())["kind"]), "a table without the sources is made again")
            self.assertTrue(set(R2.SRC_FEATURES) <= set(t.columns) and "cg_top" not in t and "old" not in t); self.assertFalse(t.duplicated(["fan", "album"]).any())
            only = (t[["src_walk", "src_ease", "src_new", "src_cg", "src_thin"]].sum(axis=1) == 0)
            self.assertTrue((t[R2.SRC_FLAGS].sum(axis=1)[only] > 0).all() and only.any(), "a row no other source names is one of the five's, and there are such rows")
        widened.clear(); cg.SRC5 = False
        try: R2.predict([2, 3], TINY)
        finally: cg.SRC5 = was; R2.widen = real
        L = json.loads((self.data / "recs/2.json").read_text()); self.assertEqual(L["served"], "cg"); self.assertTrue(0 < len(L["items"]) <= 200)
        self.assertEqual(len(widened), 2, "the switch off, a ranker fit with the sources is still fed them, a fan at a time")


if __name__ == "__main__":
    unittest.main()
