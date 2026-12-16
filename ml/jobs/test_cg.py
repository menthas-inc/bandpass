"""The candidate model in the jobs (spec 025 slice 1): python ml/jobs/test_cg.py (torch, lightning, safetensors, pandas, pyarrow).
A tiny release, a tiny model trained on a CPU, and folders in the buckets' place."""
import json, os, shutil, sqlite3, sys, tempfile, unittest, warnings
from pathlib import Path
import numpy as np, pandas as pd

warnings.filterwarnings("ignore")
HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parent / "cg"), str(HERE.parent / "local")]
import cg  # noqa: E402
import data as D  # noqa: E402
from recs import bucket  # noqa: E402

DAY = D.DAY
T = 2_000 * DAY
TINY = {"epochs": 2, "batch": 16, "uniform": 8, "lr": 0.02, "warmup": 2, "dim": 64, "depth": 1, "heads": 2, "log_every": 2, "workers": 0}
RUN = "t-20261206-0000cafe"


def release(root: Path, v="v3", extra=()):
    """Two scenes of twelve albums; a fan buys in one, a cart a week. `extra`: rows added (fan, kind, item, album, band, days from T)."""
    rng = np.random.default_rng(0); rows = []
    for f in range(1, 81):
        for w in range(6):
            for a in rng.choice(12, 2, replace=False):
                rows.append((f, "a", 100 + (f % 2) * 12 + a, 100.0 + (f % 2) * 12 + a, (f % 2) * 10 + a % 3, (w - 6) * 7))
    rows += [(f, "t", 900, np.nan, 3, -3) for f in range(1, 9)]                     # a track sold on its own, with eight buyers
    rows += list(extra)
    P = pd.DataFrame([{"fan_id": f, "item_type": k, "item_id": i, "album": al, "band_id": float(b), "label_id": np.nan, "genre_id": np.nan if b == 777 else 1.0,
                       "purchased": float(T + d * DAY + (hash((f, i)) % 3_600_000)), "is_person": f == 1} for f, k, i, al, b, d in rows])
    d = root / "dataset" / v / "tables"; d.mkdir(parents=True); P.to_parquet(d / "collection.parquet"); (root / "dataset" / v / "manifest.json").write_text("{}")
    return root / "dataset" / v


class Made(unittest.TestCase):
    """One prepared and trained model for the class: the training is the slow part."""
    @classmethod
    def setUpClass(cls):
        cls.t = Path(tempfile.mkdtemp()); cls.rel = release(cls.t / "keep"); cls.out = cls.t / "model"
        cls.prep = cg.prep(str(cls.rel), str(cls.out)); cls.card = cg.train(str(cls.out), cfg=TINY, accelerator="cpu")
    @classmethod
    def tearDownClass(cls): shutil.rmtree(cls.t, True)

    def test_prep_keeps_the_catalogue_and_the_training_fans_as_arrays(self):
        self.assertEqual(sorted(os.listdir(self.out))[:2], ["card.json", "catalog.npz"]); cat = D.Catalog.load(str(self.out / "catalog.npz")); fans = D.Fans.load(str(self.out / "fans.npz"))
        self.assertTrue(all(bucket(int(f)) == "train" for f in fans.fans) and 20 < len(fans) < 80, "the fans the round trains on: the validation and locked fans stay unseen")
        self.assertEqual((self.prep["fans"], self.prep["albums"]), (len(fans), len(cat.albums))); self.assertIn(-900, cat.albums.tolist())
        self.assertGreater(cat.T, T - 4 * DAY); self.assertTrue(os.path.exists(self.out / "weights.safetensors")); self.assertEqual(self.card["steps"], 2 * (len(fans) // 16))

    def test_the_check_reports_and_refuses_only_what_is_not_a_number_until_its_bands_are_set(self):
        h = cg.check(str(self.out), cfg=TINY); self.assertEqual((h["finite"], h["ok"], h["enforced"]), (True, True, False)); self.assertGreater(h["effective_rank"], 1)
        self.assertEqual(json.loads((self.out / "health.json").read_text()), h); self.assertNotIn("overlap100", h, "no model before it to compare with")
        again = self.t / "again"; shutil.copytree(self.out, again); h2 = cg.check(str(again), prev=str(self.out), release=str(self.rel), fans=[2, 3, 5], cfg=TINY)
        self.assertEqual(h2["overlap100"], 1.0, "against itself every list is the same"); self.assertAlmostEqual(h2["prev_effective_rank"], h["effective_rank"], places=4)
        from safetensors.torch import load_file, save_file
        w = load_file(str(again / "weights.safetensors")); k = next(iter(w)); w[k][0, 0] = float("nan"); save_file(w, str(again / "weights.safetensors"))
        bad = cg.check(str(again), cfg=TINY); self.assertEqual((bad["finite"], bad["ok"]), (False, False), "a weight that is not a number is refused from the first week")

    def night(self, extra=(), fans=(2, 3, 999)):
        d = Path(tempfile.mkdtemp()); self.addCleanup(shutil.rmtree, d, True)
        release(d, "v4", extra); (d / "cg").mkdir(); (d / "vectors").mkdir()
        for n in ("weights.safetensors", "catalog.npz"): shutil.copy(self.out / n, d / "cg" / n)
        (d / "cg/pointer.json").write_text(json.dumps({"run": RUN, "trained_at": 1}))
        return d, cg.vectors(str(d), list(fans), cfg=TINY)

    def rows(self, d, table):
        db = sqlite3.connect(d / "vectors/vectors.db")
        try: return {i: np.frombuffer(v, "<f4") for i, v in db.execute(f"select id, v from {table}")}
        finally: db.close()

    def test_the_nights_vectors_cover_the_catalogue_the_new_albums_it_can_place_and_the_listed_fans(self):
        extra = [(2, "a", 500, 500.0, 11, 2), (3, "a", 501, 501.0, 777, 2), (2, "t", 901, np.nan, 12, 2), (2, "a", 103, 103.0, 0, 3)]   # first sold after the model: a known band, an unknown one, a single of a known band; and one more purchase of an old album
        d, made = self.night(extra)
        cat = D.Catalog.load(str(self.out / "catalog.npz")); A = self.rows(d, "album"); F = self.rows(d, "fan")
        self.assertTrue(set(cat.albums.tolist()) <= set(A) and all(v.shape == (64,) and abs(float(np.linalg.norm(v)) - 1) < 1e-4 for v in A.values()))
        self.assertIn(500, A); self.assertIn(-901, A); self.assertNotIn(501, A, "nothing the model knows of it: no row, not a zero")
        m = cg.model_of(str(self.out), cat, TINY)                                                       # with no id of its own, an album is the sum of its band's and its genre's vectors
        for album, band in ((500, 11.0), (-901, 12.0)):
            want = (m.m.emb["band"].weight[int(cat.codes("band", [band])[0])] + m.m.emb["genre"].weight[int(cat.codes("genre", [1.0])[0])]).detach().numpy()
            self.assertTrue(np.allclose(A[album], want / np.linalg.norm(want), atol=1e-5), album)
        self.assertEqual(sorted(F), [2, 3], "a listed fan with no purchase in the release has no row"); self.assertEqual((made["albums"], made["fans"]), (len(A), 2))
        db = sqlite3.connect(d / "vectors/vectors.db"); meta = dict(db.execute("select k, v from meta")); tables = sorted(r[0] for r in db.execute("select name from sqlite_master where type = 'table'"))
        # What the server's take checks before it serves the file (server/take.mjs #vectors): nothing but tables and indexes, and every vector a blob of 64 floats.
        self.assertEqual(db.execute("select count(*) from sqlite_master where type not in ('table', 'index')").fetchone()[0], 0)
        self.assertEqual([db.execute(f"select count(*) from {t} where typeof(v) != 'blob' or length(v) != 256").fetchone()[0] for t in ("album", "fan")], [0, 0])
        self.assertEqual(db.execute("pragma journal_mode").fetchone()[0], "delete"); db.close()
        self.assertEqual((meta["cg_run"], meta["dim"], tables), (RUN, 64, ["album", "fan", "meta", "near"])); self.assertGreater(meta["built_at"], 1_700_000_000)
        self.assertEqual(self.rows(d, "near"), {})
        # A fan's vector is from their purchases up to tonight: with the purchases since the model was trained taken away it is another vector.
        d2, _ = self.night(); F2 = self.rows(d2, "fan"); self.assertLess(float(F[2] @ F2[2]), 0.9999); self.assertGreater(float(F[2] @ F2[2]), 0.5)
        self.assertTrue(np.allclose(A[100], self.rows(d2, "album")[100]), "an album's vector is the model's, whatever the night")

    def test_each_album_with_an_id_gets_its_nearest_in_order_itself_left_out_and_no_score(self):
        import torch
        a, b = self.t / "near-a", self.t / "near-b"
        for d in (a, b): shutil.copytree(self.out, d, dirs_exist_ok=True)
        made = cg.near(str(a), k=5, block=2, cfg=TINY); cg.near(str(b), k=5, block=1000, cfg=TINY)
        self.assertEqual((a / "near.bin").read_bytes(), (b / "near.bin").read_bytes(), "the blocks are how it is computed, not what it is")
        cat = D.Catalog.load(str(self.out / "catalog.npz")); N = np.fromfile(a / "near.bin", dtype="<i8").reshape(-1, 6)
        keys = cat.albums[cat.ids - 1]; self.assertEqual(N[:, 0].tolist(), keys.tolist()); self.assertEqual(made, {"albums": len(keys), "k": 5})
        m = cg.model_of(str(self.out), cat, TINY)
        with torch.no_grad(): V = torch.nn.functional.normalize(m.m.items(torch.as_tensor(cat.ids)), dim=-1).numpy()
        S = V @ V.T; np.fill_diagonal(S, -np.inf)
        for i in (0, 7, len(keys) - 1):
            want = keys[np.argsort(-S[i], kind="stable")[:5]]
            self.assertEqual(N[i, 1:].tolist(), want.tolist()); self.assertNotIn(int(keys[i]), N[i, 1:].tolist())
        # More asked for than there are albums: the rest of a row is zeros, which is no album.
        cg.near(str(b), k=100, block=64, cfg=TINY); wide = np.fromfile(b / "near.bin", dtype="<i8").reshape(-1, 101)
        self.assertTrue((wide[:, len(keys):] == 0).all() and (wide[:, 1:len(keys)] != 0).all())
        # The night puts them beside the vectors, a row an album.
        d, _ = self.night(); shutil.copy(b / "near.bin", d / "cg/near.bin"); cg.vectors(str(d), [2], cfg=TINY)
        db = sqlite3.connect(d / "vectors/vectors.db"); got = {i: np.frombuffer(v, "<i8") for i, v in db.execute("select id, v from near")}; db.close()
        self.assertEqual(sorted(got), sorted(keys.tolist())); self.assertEqual(got[int(keys[7])].tolist(), wide[7, 1:].tolist())

    def test_with_no_candidate_model_the_night_makes_no_vectors_and_an_old_file_is_not_left(self):
        d = Path(tempfile.mkdtemp()); self.addCleanup(shutil.rmtree, d, True); release(d, "v4"); (d / "vectors").mkdir(); (d / "vectors/vectors.db").write_text("yesterday's")
        self.assertIsNone(cg.vectors(str(d), [2])); self.assertEqual(os.listdir(d / "vectors"), [])

    def test_weights_that_are_not_safetensors_are_never_opened(self):
        d = Path(tempfile.mkdtemp()); self.addCleanup(shutil.rmtree, d, True); release(d, "v4"); (d / "cg").mkdir(); (d / "vectors").mkdir()
        shutil.copy(self.out / "catalog.npz", d / "cg/catalog.npz"); (d / "cg/weights.safetensors").write_bytes(b"\x80\x04\x95 a pickle under another name"); (d / "cg/pointer.json").write_text(json.dumps({"run": RUN}))
        with self.assertRaises(Exception) as e: cg.vectors(str(d), [2], cfg=TINY)
        self.assertNotIn("pickle", type(e.exception).__module__); self.assertEqual(os.listdir(d / "vectors"), [])


TIMED = {**TINY, "album_age": True, "album_vel": "grid", "vel_cell_days": 7}
CUT = T - 14 * DAY


class Timed(unittest.TestCase):
    """A model with the album's age and week of sales on the scored side (round 3, a-cg's `agevel-grid7`), made as of CUT and
    listed later. Albums 600 and 601 share a band and genre, 600 first sold 400 days before T and 601 twenty; 500 is first
    sold after CUT."""
    EXTRA = [*[(f, "a", 600, 600.0, 5, -400) for f in range(1, 7)], *[(f, "a", 601, 601.0, 5, -20) for f in range(1, 7)],
             *[(f, "a", 500, 500.0, 11, -3) for f in range(2, 5)], (7, "a", 601, 601.0, 5, -2)]

    @classmethod
    def setUpClass(cls):
        cls.t = Path(tempfile.mkdtemp()); cls.rel = release(cls.t / "keep", extra=cls.EXTRA); cls.out = cls.t / "model"
        cg.prep(str(cls.rel), str(cls.out), CUT, cfg=TIMED); cg.train(str(cls.out), cfg=TIMED, accelerator="cpu")
        cls.C = cg.read(str(cls.rel)); cls.T1 = int(cls.C.t.max()) + 1
    @classmethod
    def tearDownClass(cls): shutil.rmtree(cls.t, True)

    def test_prep_keeps_each_albums_first_sale_and_sales_from_before_the_cutoff_only(self):
        cat = D.Catalog.load(str(self.out / "catalog.npz")); self.assertTrue((self.out / "times.npz").exists(), "a timed model's prep keeps the album times for its training")
        z = np.load(self.out / "times.npz", allow_pickle=False); first, sales = D.album_times(self.C[self.C.t < CUT], cat)
        self.assertTrue(np.array_equal(z["first"], first) and np.array_equal(z["sales"], sales))
        self.assertLess(int((z["sales"] & ((1 << 42) - 1)).max()), CUT); self.assertNotIn(500, cat.albums.tolist())
        plain = self.t / "plain"; cg.prep(str(self.rel), str(plain), CUT, cfg=TINY); self.assertFalse((plain / "times.npz").exists(), "an untimed model's prep is as it was")

    def test_the_training_holds_no_file_of_the_volume_open(self):
        # 2026-12-12: a container that started again could not reload the volume, "times.npz is open" (an NpzFile held through the fit).
        import run as R
        opened = []; load, fit = np.load, R.fit
        def spy(*a, **k): z = load(*a, **k); opened.append(z); return z
        def fake(cfg, cat, fans, *a, **k):
            self.assertEqual(len(cat.first), len(cat.albums) + 1); self.assertTrue(opened and all(z.fid is None for z in opened), "a file is still open as the fit starts")
            return {}
        np.load, R.fit = spy, fake
        try: cg.train(str(self.out), cfg=TIMED, accelerator="cpu")
        finally: np.load, R.fit = load, fit

    def test_a_model_says_the_config_that_trained_it_and_one_that_says_none_is_read_as_it_was(self):
        import recs2, torch
        from safetensors.torch import load_file, save_file, save_model
        import run as R
        self.assertEqual({k: cg.config(str(self.out))[k] for k in ("album_age", "album_vel", "vel_cell_days", "depth")}, {"album_age": True, "album_vel": "grid", "vel_cell_days": 7, "depth": 1})
        fans = [2, 3, 5]
        L = recs2.model_lists(str(self.out), self.C, fans, self.T1, k=5)          # today's FINAL has no time: the model's own config is read
        self.assertTrue(len(L) and L.cg.notna().all())
        # A model saved before configs travelled: its file says nothing and it is read as the untimed FINAL it was trained as,
        # whatever FINAL says now.
        old = self.t / "old"; old.mkdir(); shutil.copy(self.out / "catalog.npz", old / "catalog.npz")
        cat = D.Catalog.load(str(old / "catalog.npz")); torch.manual_seed(0)
        save_model(R.CG({**R.DEFAULTS, **{k: v for k, v in cg.FINAL.items() if k not in cg.TIMED}, "pool": "all"}, cat, {"overfit": True}), str(old / "weights.safetensors"))
        save_file(load_file(str(old / "weights.safetensors")), str(old / "weights.safetensors"))       # no metadata, as every file before
        before = recs2.model_lists(str(old), self.C, fans, self.T1, k=5)
        was = dict(cg.FINAL); cg.FINAL.update(album_age=True, album_vel="grid", vel_cell_days=7)
        try: after = recs2.model_lists(str(old), self.C, fans, self.T1, k=5)
        finally: cg.FINAL.clear(); cg.FINAL.update(was)
        pd.testing.assert_frame_equal(before, after)
        self.assertFalse(cg.config(str(old))["album_age"])

    def test_taste_reads_each_album_as_scored_on_the_lists_day_and_near_reads_its_parts_alone(self):
        import torch
        import run as R
        from safetensors import safe_open
        from safetensors.torch import load_file, save_file
        m0 = self.t / "alike"; shutil.copytree(self.out, m0); p = str(m0 / "weights.safetensors")
        cat = D.Catalog.load(str(m0 / "catalog.npz")); a, b = (int(cat.id_of[r]) for r in cat.rows([600, 601])); self.assertTrue(a and b)
        with safe_open(p, "pt") as f: meta = f.metadata()
        w = load_file(p); g = torch.Generator().manual_seed(0); w["m.emb.id.weight"][b] = w["m.emb.id.weight"][a]        # 601's parts made 600's
        for k in ("m.alb_age.weight", "m.alb_vel.weight"): w[k] = torch.randn(w[k].shape, generator=g)
        save_file(w, p, metadata=meta)
        cg.near(str(m0), k=3); N = {int(r[0]): r[1:].tolist() for r in np.fromfile(m0 / "near.bin", dtype="<i8").reshape(-1, 4)}
        self.assertEqual((N[600][0], N[601][0]), (601, 600), "alike in their parts, each is the other's nearest, whatever their ages")
        with torch.no_grad(): V = torch.nn.functional.normalize(cg.model_of(str(m0), cat).m.items(torch.as_tensor(cat.ids)), dim=-1).numpy()
        keys = cat.albums[cat.ids - 1]; S = V @ V.T; np.fill_diagonal(S, -np.inf)
        self.assertEqual({int(k): N[int(k)] for k in keys}, {int(k): keys[np.argsort(-S[i], kind="stable")[:3]].tolist() for i, k in enumerate(keys)}, "the order is the parts' own")
        d = Path(tempfile.mkdtemp()); self.addCleanup(shutil.rmtree, d, True); shutil.copytree(self.rel, d / "dataset" / "v3"); (d / "cg").mkdir(); (d / "vectors").mkdir()
        for n in ("weights.safetensors", "catalog.npz"): shutil.copy(m0 / n, d / "cg" / n)
        (d / "cg/pointer.json").write_text(json.dumps({"run": RUN})); cg.vectors(str(d), [2, 3])
        db = sqlite3.connect(d / "vectors/vectors.db"); A, F = ({i: np.frombuffer(v, "<f4") for i, v in db.execute(f"select id, v from {t}")} for t in ("album", "fan")); db.close()
        self.assertGreater(abs(float(F[2] @ A[600]) - float(F[2] @ A[601])), 1e-3, "and to a fan's taste their ages differ")
        # Each album as the model scores it on the night's day: its parts, plus its age and its week of sales then, read from
        # the night's purchases; 500 was first sold after the model's cutoff.
        ext = cat.appended([500], band=[11.0], label=[np.nan], genre=[1.0]); m = cg.model_of(str(m0), ext); E = self.C[self.C.t < self.T1]
        for album in (601, 500):
            t = E.t[E.album == album].to_numpy(); n = int(((t >= self.T1 - 7 * DAY) & (t < self.T1)).sum())
            with torch.no_grad():
                v = m.m.items(torch.as_tensor(ext.rows([album]))) + m.m.alb_age.weight[R.age_of(torch.tensor([(self.T1 - t.min()) // DAY]))] + m.m.alb_vel.weight[R.vel_of(torch.tensor([n]))]
            self.assertTrue(np.allclose(A[album], (v / v.norm())[0].numpy(), atol=1e-5), album)

    def test_a_ranker_is_fit_and_served_on_one_kind_of_model_its_gates(self):
        import recs, recs2
        plain = self.t / "plain-model"; cg.prep(str(self.rel), str(plain), CUT); cg.train(str(plain), cfg=TINY, accelerator="cpu")
        timed = "album_age=True,album_vel=grid,vel_cell_days=7"
        self.assertEqual((cg.kind(str(plain)), cg.kind(str(self.out))), ("plain", timed))
        out = self.t / "recs"; (out / "tables").mkdir(parents=True); was = recs.OUT; recs.OUT = str(out); self.addCleanup(setattr, recs, "OUT", was)
        ms = lambda d: int(pd.Timestamp(d, tz="UTC").timestamp() * 1000)
        rk = cg.ranker_kind                                                                           # the tables' kind: the model's, and the sources when cg.SRC5 is on
        for day, k in (("2026-07-12", None), ("2026-08-09", rk(timed)), ("2026-09-06", rk("plain"))):      # a table kept before kinds were written is plain
            pd.DataFrame({"T": [ms(day)]}).to_parquet(out / "tables" / f"{day}.parquet"); (out / "tables" / f"{day}.fans.json").write_text(json.dumps({} if k is None else {"kind": k}))
        M = {"2026-07-13": (str(plain), ms("2026-07-13")), "2026-09-05": (str(self.out), ms("2026-09-05")), "2026-10-25": (str(self.out), ms("2026-10-25"))}
        p = {"gate": "2026-10-25", "anchors": ["2026-07-12", "2026-08-09", "2026-09-06"]}
        kind, M2 = recs2.one_kind(p, M); kept, each = recs2._days(p, M2, kind)
        self.assertEqual((kind, sorted(M2), sorted(kept)), (rk(timed), ["2026-09-05", "2026-10-25"], ["2026-08-09"]))
        self.assertEqual(each, [("2026-07-12", None), ("2026-08-09", "2026-08-09"), ("2026-09-06", "2026-09-05")], "a table or a model of another kind is no cutoff's")
        self.assertEqual((recs2.one_kind({"gate": "2026-10-25"}, {})[0]), rk("plain"), "no gate model: the kind every model was before")
        # The night lists through the model only with a ranker fit on its kind; one fit on another kind is not fed it.
        self.assertTrue(recs2.same_kind({"cg_kind": timed}, str(self.out))); self.assertTrue(recs2.same_kind({}, str(plain)))
        self.assertFalse(recs2.same_kind({}, str(self.out))); self.assertFalse(recs2.same_kind({"cg_kind": timed}, str(plain)))
        # Research 3, b-all: the five sources are in a table's and a ranker's kind; the switch decides what is made, the ranker what it is fed.
        for on in (True, False):
            was = cg.SRC5; cg.SRC5 = on
            try: kind, M2 = recs2.one_kind(p, M); kept, _ = recs2._days(p, M2, kind)
            finally: cg.SRC5 = was
            self.assertEqual((kind, recs2.wide(kind), sorted(kept)), (timed + "+src5" if on else timed, on, ["2026-08-09"] if on == cg.SRC5 else []), "the table was written as the switch stands; a table without the sources is set aside when they are on, and one with them when they are off")
        self.assertTrue(recs2.same_kind({"cg_kind": timed + "+src5"}, str(self.out))); self.assertFalse(recs2.same_kind({"cg_kind": "plain+src5"}, str(self.out)))
        self.assertTrue(recs2.wide(timed + "+src5")); self.assertFalse(recs2.wide(timed))


class Weekly(unittest.TestCase):
    def setUp(self):
        import test_night as tn
        self.t = Path(tempfile.mkdtemp()); self.addCleanup(shutil.rmtree, self.t, True)
        self.work = tn.Folder(self.t / "work"); self.keep = self.t / "keep"; self.said = []; self.commits = 0; self.trained = 0
    def weekly(self, **o):
        def commit(): self.commits += 1
        def train(out, **k): self.trained += 1; return cg.train(out, cfg=TINY, accelerator="cpu")
        return cg.weekly(**{"work": self.work, "keep": str(self.keep), "now": lambda: 1_796_500_000_000, "out": self.said.append, "commit": commit, "train": train, "cfg": TINY, "picks": None, **o})

    def test_a_week_makes_a_model_from_the_newest_whole_release_puts_it_and_points_at_it_last(self):
        release(self.keep, "v3"); release(self.keep, "v4"); (self.keep / "dataset/v5").mkdir(); (self.work.root / "models").mkdir(parents=True); (self.work.root / "models/current.json").write_text("the ranker's")
        (self.work.root / "asks").mkdir(); (self.work.root / "asks/night.json").write_text(json.dumps({"fans": [2, 3]}))
        self.assertEqual(self.weekly(), 0, self.said); p = self.work.json("models/cg.json"); run = p["run"]
        self.assertRegex(run, r"^t-\d{8}-[0-9a-f]{8}$"); self.assertEqual(sorted(f["name"] for f in p["files"]), ["catalog.npz", "health.json", "near.bin", "weights.safetensors"]); self.assertEqual(p["release"], "v4")
        mine = [k for k in self.work.puts]; self.assertEqual(mine[-1], "models/cg.json"); self.assertEqual({k for k in mine[:-1] if "/dated/" not in k}, {f"models/{run}/{n}" for n in ("catalog.npz", "health.json", "near.bin", "weights.safetensors")})
        self.assertEqual(len([k for k in mine if k.startswith("models/dated/")]), 1, "and its pointer by day, for the ranker's training")
        self.assertEqual((self.work.root / "models/current.json").read_text(), "the ranker's", "the ranker pair's pointer is not this job's to write")
        for f in p["files"]: self.assertEqual(os.path.getsize(self.work.root / f"models/{run}/{f['name']}"), f["size"])
        self.assertNotIn("fans.npz", [f["name"] for f in p["files"]], "the training fans' purchases are for the training step and are not kept in the bucket")
        # Started again the same day (a container replaced), nothing is trained twice and the pointer is the same.
        self.assertEqual(self.weekly(), 0, self.said); self.assertEqual(self.trained, 1); self.assertEqual(self.work.json("models/cg.json")["run"], run)
        # The week after, the check compares with the model in use.
        self.work.puts.clear(); self.assertEqual(self.weekly(now=lambda: 1_796_500_000_000 + 7 * 86_400_000), 0, self.said)
        p2 = self.work.json("models/cg.json"); self.assertNotEqual(p2["run"], run); self.assertEqual(self.trained, 2)
        self.assertIn("overlap100", json.loads((self.work.root / f"models/{p2['run']}/health.json").read_text()))

    def test_every_model_is_named_by_its_day_and_one_as_of_a_day_is_cut_there_and_serves_nobody(self):
        release(self.keep, "v3"); (self.work.root / "models").mkdir(parents=True)
        self.assertEqual(self.weekly(targets=[]), 0, self.said); run = self.work.json("models/cg.json")["run"]
        day = str(pd.Timestamp(D.Catalog.load(str(self.keep / "cg" / run / "catalog.npz")).T, unit="ms").date())
        d = self.work.json(f"models/dated/{day}.json"); self.assertEqual((d["run"], sorted(f["name"] for f in d["files"])), (run, ["catalog.npz", "weights.safetensors"]))
        self.assertEqual(d["T"], D.Catalog.load(str(self.keep / "cg" / run / "catalog.npz")).T)
        as_of = str(pd.Timestamp(T - 20 * DAY, unit="ms").date()); self.work.puts.clear()
        self.assertEqual(self.weekly(as_of=as_of), 0, self.said)
        a = self.work.json(f"models/dated/{as_of}.json"); cat = D.Catalog.load(str(self.keep / "cg" / a["run"] / "catalog.npz")); fans = D.Fans.load(str(self.keep / "cg" / a["run"] / "fans.npz"))
        cut = int(pd.Timestamp(as_of, tz="UTC").timestamp() * 1000)
        self.assertEqual((cat.T, a["T"]), (cut, cut)); self.assertLess(int(fans.t.max()), cut); self.assertNotEqual(a["run"], run)
        self.assertEqual(self.work.json("models/cg.json")["run"], run, "a model of the past is for the ranker's training: it is never the one in use")
        self.assertFalse(any(k.endswith(("near.bin", "cg.json")) for k in self.work.puts), self.work.puts)
        self.assertTrue(os.path.isdir(self.keep / "cg" / run), "another run's working files are not this run's to remove")

    def test_the_week_also_makes_the_models_the_rankers_training_will_ask_for_once(self):
        release(self.keep, "v3"); (self.work.root / "models").mkdir(parents=True)
        day = lambda k: str(pd.Timestamp(T - k * DAY, unit="ms").normalize().date())
        self.assertEqual(self.weekly(targets=[day(20), day(27)]), 0, self.said); self.assertEqual(self.trained, 3)
        self.assertEqual(len(self.work.list("models/dated/")), 3)
        # A week later the same two days are there (one of them two days off its target): nothing is trained for them again.
        self.assertEqual(self.weekly(now=lambda: 1_796_500_000_000 + 7 * 86_400_000, targets=[day(22), day(27)]), 0, self.said); self.assertEqual(self.trained, 4, "the week's own and no other")

    def test_the_days_the_ranker_will_ask_for_are_sundays_on_its_calendar(self):
        rel = release(self.keep, "v3"); P = pd.read_parquet(rel / "tables/collection.parquet")
        pd.DataFrame({"kind": "coll", "fan_id": P.fan_id.unique(), "deep": 0, "fetched_at": T + 45 * DAY}).to_parquet(rel / "tables/pages.parquet")
        got = cg.dates(str(self.keep)); days = [pd.Timestamp(d) for d in (got["gate"], *got["anchors"])]
        self.assertTrue(all(d.dayofweek == 6 for d in days), got); self.assertEqual(len(got["anchors"]), 5)
        self.assertEqual([(days[0] - d).days for d in days[1:]], [49 + 28 * k for k in (4, 3, 2, 1, 0)]); self.assertEqual(got["needed"], [got["gate"], got["anchors"][-1]])

    def test_the_week_runs_the_picks_step_after_the_pointer_and_nothing_it_does_costs_the_week(self):
        release(self.keep, "v3"); (self.work.root / "models").mkdir(parents=True); calls = []
        old = self.keep / "picks/picks.db"; old.parent.mkdir(parents=True); old.write_text("last week's"); os.utime(old, (1, 1))
        def spy(work, keep):
            calls.append((work.json("models/cg.json")["run"], keep)); raise RuntimeError("a picks step that falls over")
        self.assertEqual(self.weekly(picks=spy, targets=[]), 0, self.said); run = self.work.json("models/cg.json")["run"]
        self.assertEqual(calls, [(run, str(self.keep))], "once, with the week's model already in service"); self.assertTrue(any(l.endswith("picks RuntimeError") for l in self.said), self.said)
        self.assertEqual(sorted(f["name"] for f in self.work.json("models/cg.json")["files"]), ["catalog.npz", "health.json", "near.bin", "weights.safetensors"], "its file is not the model's")
        self.assertEqual(old.read_text(), "last week's", "the cleanup of old runs is of keep/cg and no other folder")
        self.said.clear(); self.assertEqual(self.weekly(picks=lambda w, k: 3, targets=[]), 0, self.said); self.assertTrue(any(l.endswith("picks exit 3") for l in self.said), self.said)
        # Never for a model of an earlier day, nor for one that failed its check.
        calls.clear(); self.weekly(as_of=str(pd.Timestamp(T - 20 * DAY, unit="ms").date()), picks=spy); self.assertEqual(calls, [])

    def test_the_default_step_is_picks_py_as_a_process_of_its_own(self):
        seen = []
        class R: returncode = 3
        real = cg.subprocess.run; cg.subprocess.run = lambda cmd, **k: (seen.append(cmd), R())[1]; self.addCleanup(setattr, cg.subprocess, "run", real)
        self.assertEqual(cg.run_picks(self.work, "/keep"), 3); self.assertEqual((seen[0][0], os.path.basename(seen[0][1]), seen[0][2:]), (sys.executable, "picks.py", ["run", "/keep"]))

    def test_a_model_that_fails_its_check_is_put_and_not_pointed_at(self):
        release(self.keep, "v3"); (self.work.root / "models").mkdir(parents=True); (self.work.root / "models/cg.json").write_text(json.dumps({"run": "t-20261129-00000001", "files": []}))
        def broken(out, **k):
            card = cg.train(out, cfg=TINY, accelerator="cpu")
            from safetensors.torch import load_file, save_file
            w = load_file(os.path.join(out, "weights.safetensors")); k0 = next(iter(w)); w[k0][0, 0] = float("inf"); save_file(w, os.path.join(out, "weights.safetensors")); return card
        self.assertEqual(cg.weekly(work=self.work, keep=str(self.keep), now=lambda: 1_796_500_000_000, out=self.said.append, commit=lambda: None, train=broken, cfg=TINY, picks=None), 1)
        self.assertEqual(self.work.json("models/cg.json")["run"], "t-20261129-00000001", "last week's serves on"); self.assertTrue(any("check" in l for l in self.said), self.said)
        self.assertFalse(any(k.endswith("near.bin") for k in self.work.puts), "no neighbours are made from a model that is not fit to serve")

    def test_a_training_keeps_its_checkpoints_through_the_volumes_commit_and_a_chain_that_keeps_starting_stops(self):
        # Modal starts a function again when it takes its container back, with no limit of its own (its documentation, 2026-12-03).
        release(self.keep, "v3"); got = []
        def taken_back(out, **k): got.append(k); raise RuntimeError("taken back")
        commits = []
        for n in range(cg.MAX_STARTS):
            with self.assertRaises(RuntimeError): cg.weekly(work=self.work, keep=str(self.keep), now=lambda: 1_796_500_000_000, out=self.said.append, commit=lambda: commits.append(1), train=taken_back, cfg=TINY, picks=None)
        self.assertEqual(len(got), cg.MAX_STARTS); before = len(commits); got[0]["kept"](); self.assertEqual(len(commits), before + 1, "the training is handed the volume's commit, to call after each checkpoint it keeps")
        self.assertEqual(cg.weekly(work=self.work, keep=str(self.keep), now=lambda: 1_796_500_000_000, out=self.said.append, commit=lambda: None, train=taken_back, cfg=TINY, picks=None), 1)
        self.assertEqual(len(got), cg.MAX_STARTS, "one start too many trains nothing"); self.assertTrue(any("started" in l and "stopped" in l for l in self.said), self.said)
        self.assertEqual(self.work.puts, [])
        # A training that ends clears the count: the next day's chain is its own.
        self.said.clear(); self.assertEqual(self.weekly(now=lambda: 1_796_500_000_000 + 86_400_000), 0, self.said)

    def test_no_whole_release_is_no_model(self):
        (self.keep / "dataset/v9").mkdir(parents=True)
        self.assertEqual(self.weekly(), 1); self.assertEqual(self.work.puts, []); self.assertTrue(any("no release" in l for l in self.said))


if __name__ == "__main__":
    unittest.main()
