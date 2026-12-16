"""The track pick's weekly file (spec 036 A1): python ml/jobs/test_picks.py (torch, pandas, pyarrow; the check's own code is read from
ml/research/tracks2 as the oracle). The file is scored here in plain numpy, as the server will, against the research's count_mean."""
import json, os, shutil, sqlite3, sys, tempfile, unittest, warnings
from pathlib import Path
import numpy as np, pandas as pd

warnings.filterwarnings("ignore")
HERE = Path(__file__).resolve().parent
sys.path[:0] = [str(HERE), str(HERE.parent / "cg"), str(HERE.parent / "local"), str(HERE.parent / "research" / "tracks2")]
import picks  # noqa: E402
import cg, data as D  # noqa: E402
import contexts as K, pick as P, radio_tracks as RT  # noqa: E402  (the research's, read only)

SD = 0.3          # the synthetic world's own spread: the contract's deviations are for the real one
D64 = 64


def unit(x):
    x = np.asarray(x, np.float64); return (x / np.linalg.norm(x, axis=-1, keepdims=True)).astype(np.float32)


def world():
    """Forty fans in two clusters; album 500 and 501 with single-track buyers of both."""
    rng = np.random.default_rng(3); fans = np.arange(1, 41)
    cA, cB = unit(rng.normal(size=D64)), unit(rng.normal(size=D64))
    U = unit(np.where((fans <= 20)[:, None], cA, cB) + rng.normal(size=(40, D64)) * 0.08)
    rows = [(f, 500, 5001, 1) for f in (1, 2, 3)] + [(f, 500, 5002, 2) for f in (21, 22, 23)] + [(f, 500, 5003, 3) for f in (24, 25)] + [(4, 500, 5004, 4)] \
        + [(f, 500, 5005, 5) for f in (5, 6, 7, 8, 9)] + [(f, 501, 5011, 1) for f in (1, 2)] + [(f, 501, 5012, 2) for f in (21, 22)] + [(f, 501, 5013, 3) for f in (3, 23, 24)]
    ev = pd.DataFrame(rows, columns=["fan", "album", "track", "num"])
    return ev, fans, U, pd.Series({500: 5002, 501: 5012}), cA, cB


def oracle(ev, fans, U, feat, c, b, k, sd):
    """count_mean's pick of every album, from the research's code, on the same buyers."""
    z = (U[np.searchsorted(fans, ev.fan.to_numpy())] @ c) / sd
    pairs = pd.DataFrame({"case": ev.album.to_numpy(), "track": ev.track.to_numpy(), "z": z})
    tr = ev.drop_duplicates(["album", "track"]).rename(columns={"album": "case"})
    tr = tr.assign(featured=tr.track.to_numpy() == tr.case.map(feat).fillna(-1).to_numpy(), hit=False)
    return P.choose(tr, K.count_mean(pairs, b, k, P.FLOOR)).track.to_dict()


class Core(unittest.TestCase):
    def setUp(self):
        self.t = Path(tempfile.mkdtemp()); self.addCleanup(shutil.rmtree, self.t, True)
        self.ev, self.fans, self.U, self.feat, self.cA, self.cB = world()
        self.g = picks.make_groups(self.ev, self.fans, self.U, self.feat); self.db = str(self.t / "picks.db")
        keys = np.array([500, 501, -7]); V = np.zeros((3, D64), np.float32); V[0], V[1] = self.cA, self.cB
        picks.write(self.db, self.g, keys, V, {"built_at": 1, "cg_run": "t-20261206-0000cafe", "release": "v3"}, {})

    def rows(self, sql):
        db = sqlite3.connect(self.db)
        try: return db.execute(sql).fetchall()
        finally: db.close()

    def test_the_records_stand_in_the_order_ties_are_settled_and_only_where_two_buyers_stand(self):
        got = {int(r["track"]): int(r["n"]) for r in picks.records(self.rows("select v from pick where album = 500")[0][0])}
        self.assertEqual(list(got), [5005, 5002, 5001, 5003], "n, then featured, then the number, then the id; the track of one buyer has no record")
        self.assertEqual(list(got.values()), [5, 3, 3, 2])
        self.assertEqual([r[0] for r in self.rows("select album from pick order by album")], [500, 501])
        picks.verify(self.db)

    def test_the_pick_is_what_count_mean_picks_for_a_fan_context_and_for_a_seed_context(self):
        picks.FAN_SD = picks.SEED_SD = SD                                     # restored below; the real constants are for the real world
        self.addCleanup(lambda: [setattr(picks, k, v) for k, v in (("FAN_SD", 0.1486), ("SEED_SD", 0.1532))])
        picks.write(self.db, self.g, np.array([500]), self.cA[None], {"built_at": 1}, {})
        mixed = unit(self.cA + 0.3 * self.cB); seen = {}
        for name, by, (b, k) in (("fan", "fan", (picks.FAN_B, picks.FAN_K)), ("seed", "seed", (picks.SEED_B, picks.SEED_K))):
            for cn, c in (("A", self.cA), ("B", self.cB), ("mix", mixed)):
                want = oracle(self.ev, self.fans, self.U, self.feat, c, b, k, SD)
                self.assertEqual(picks.check(self.db, [500, 501], c, by), want, (name, cn)); seen[(name, cn)] = want[500]
        # The file carries its own b, k and deviation: the score reads them there, and every one of them moves it (oracle at the same values).
        moved = set()
        for b, k, sd in ((8.0, 0.5, SD), (6.0, 40.0, SD), (3.0, 3.0, 0.05), (1.0, 3.0, 2.0)):
            db = sqlite3.connect(self.db); db.executemany("update meta set v = ? where k = ?", [(b, "fan_b"), (k, "fan_k"), (sd, "fan_sd")]); db.commit(); db.close()
            for c in (self.cA, self.cB, mixed):
                want = oracle(self.ev, self.fans, self.U, self.feat, c, b, k, sd); self.assertEqual(picks.check(self.db, [500, 501], c, "fan"), want, (b, k, sd)); moved.add(want[500])
        self.assertGreater(len(moved), 1)
        self.assertGreater(len(set(seen.values())), 1, "a test that always picks the same track proves nothing")
        self.assertNotEqual(set(seen.values()), {5005}, "and one that always picks the most bought neither")
        self.assertEqual(picks.check(self.db, [500, 501, 999], None, "popular"), {500: 5005, 501: 5013}, "most bought is the first record, the featured among equals; an album with none is not there")

    def test_the_file_is_what_the_server_takes_and_a_pick_of_one_buyer_is_refused(self):
        self.assertEqual(sorted(r[0] for r in self.rows("select name from sqlite_master where type = 'table'")), ["meta", "pick", "second", "vec"])
        self.assertEqual(self.rows("select count(*) from sqlite_master where type not in ('table', 'index')"), [(0,)])
        meta = dict(self.rows("select k, v from meta")); self.assertEqual((meta["dim"], meta["floor"], meta["fan_b"], meta["fan_k"], meta["seed_b"], meta["seed_k"], meta["fan_sd"], meta["seed_sd"]), (64, 2, 2, 3, 4, 10, 0.1486, 0.1532))
        self.assertEqual(self.rows("select id, length(v) from vec order by id"), [(500, 64), (501, 64)], "no vector of zeros")
        self.assertEqual(self.rows("select count(*) from pick where length(v) % 80 != 0"), [(0,)])
        rec = np.zeros(1, picks.REC); rec["track"], rec["n"] = 1, 1
        db = sqlite3.connect(self.db); db.execute("insert into pick values (9, ?)", (rec.tobytes(),)); db.commit(); db.close()
        with self.assertRaises(AssertionError): picks.verify(self.db)

    def test_a_track_is_its_buyers_mean_less_the_albums_with_the_buyers_under_the_floor_in_it(self):
        by = {int(r["track"]): (int(r["n"]), float(r["scale"]), r["q"].astype(np.float64)) for r in picks.records(self.rows("select v from pick where album = 500")[0][0])}
        rows = self.ev[self.ev.album == 500]; mean = self.U[np.searchsorted(self.fans, rows.fan.to_numpy())].mean(0)
        for t in (5001, 5005):
            u = self.U[np.searchsorted(self.fans, rows[rows.track == t].fan.to_numpy())].mean(0)
            n, scale, q = by[t]; self.assertTrue(np.allclose(q * scale, u - mean, atol=scale), t)


class Evidence(unittest.TestCase):
    def test_the_rules_of_the_check(self):
        cols = ["fan_id", "item_type", "item_id", "album", "purchased", "is_person", "is_private", "hidden"]
        rows = [(10, "t", 5001, 500, 1.0, False, False, False), (10, "t", 5001, 500, 2.0, False, False, False),   # twice: once
                (11, "t", 5001, 500, np.nan, False, False, False),                                              # no day
                (12, "t", 5001, 500, 1.0, False, True, False), (13, "t", 5001, 500, 1.0, False, False, True),    # private, hidden
                (14, "t", 5001, 500, 1.0, True, False, False),                                                  # the person's
                (15, "t", 5009, 500, 1.0, False, False, False),                                                 # not in the tracks table
                (16, "t", 6001, 600, 1.0, False, False, False),                                                 # an album of one track
                (17, "a", 500, 500, 1.0, False, False, False), (18, "t", 5002, np.nan, 1.0, False, False, False),  # not a track of an album
                (19, "t", 5002, 500, 3.0, False, False, False),
                (21, "t", 5003, 500, 1.0, False, False, False),                                                 # a track the page named, not the release
                (22, "t", 5004, 500, 1.0, False, False, False)]                                                 # no number
        raw = pd.DataFrame(rows, columns=cols)
        tracks = pd.DataFrame([(5001, 500, 1, "details"), (5002, 500, 2, "details"), (5003, 500, 3, "page"), (5004, 500, np.nan, "details"), (6001, 600, 1, "details")],
                              columns=["track_id", "album_id", "track_num", "src"])
        ev = picks.evidence(raw, tracks)
        self.assertEqual(sorted(zip(ev.fan, ev.track, ev.num)), [(10, 5001, 1), (19, 5002, 2)])


class Second(unittest.TestCase):
    def test_second_is_the_near_definition_of_addendum_4_on_the_research_code(self):
        rng = np.random.default_rng(5); fans = np.arange(1, 61); U = unit(rng.normal(size=(60, D64)))
        rows, tid = [], 1
        for a in range(1, 9):
            for t in range(3):
                for f in rng.choice(60, rng.integers(1, 6), replace=False) + 1: rows.append((int(f), a, a * 10 + t, t + 1))
        ev = pd.DataFrame(rows, columns=["fan", "album", "track", "num"]).drop_duplicates(["fan", "track"])
        g = picks.make_groups(ev, fans, U, pd.Series(dtype="int64"))
        radio = pd.DataFrame([(7, a) for a in (1, 2, 3, 4, 5, 6)] + [(9, a) for a in (3, 4, 7, 8)], columns=["node", "album"])
        got = picks.second(pg := g, pd.concat([radio, pd.DataFrame({"node": [7, 9], "album": [0, 0]})]))
        pos = np.searchsorted(fans, ev.fan.to_numpy()); ec = ev.groupby(["album", "track"]).size().rename("n").reset_index()
        vec = unit(pd.DataFrame(U[pos]).groupby([ev.album.to_numpy(), ev.track.to_numpy()]).sum().to_numpy()); key = ec.set_index(["album", "track"]).index
        vec = pd.DataFrame(vec, index=pd.MultiIndex.from_arrays([ec.album, ec.track]))
        Rs = RT.rstar_tracks(ec, 2); cases, d, tr, nsc = [], [], [], []
        for node, rg in radio.groupby("node"):
            R = Rs[Rs.album.isin(rg.album)]; Rv = vec.loc[list(zip(R.album, R.track))].to_numpy()
            for a in rg.album:
                c = ec[ec.album == a]; cid = len(cases); cases.append((node, a))
                near, _ = RT.nearness(vec.loc[list(zip(c.album, c.track))].to_numpy(), Rv, (R.album.to_numpy()[None, :] != a) & np.ones((len(c), 1), bool), 10)
                d.append(pd.DataFrame({"case": cid, "track": c.track.to_numpy(), "n": c.n.to_numpy(), "near": near}))
                tr.append(pd.DataFrame({"case": cid, "track": c.track.to_numpy(), "num": c.track.to_numpy() % 10, "featured": False, "hit": False}))
                nsc.append(pd.DataFrame({"case": cid, "track": c.track.to_numpy(), "score": c.n.to_numpy(float)})[c.n.to_numpy() >= 2])
        d, tr, nsc = pd.concat(d), pd.concat(tr), pd.concat(nsc)
        sec = P.choose(tr, RT.radio_score(d, picks.NEAR_B, picks.NEAR_K, 2)).track; pop = P.choose(tr, nsc).track
        want = {}
        for cid, (node, a) in enumerate(cases):
            if cid in sec.index and cid in pop.index and sec[cid] != pop[cid]: want.setdefault(node, []).append((a, int(sec[cid])))
        self.assertTrue(want, "the test must have a pick that differs from most bought")
        self.assertEqual({n: [tuple(x) for x in np.frombuffer(v, "<i8").reshape(-1, 2).tolist()] for n, v in got.items()}, want)

    def test_the_chosen_setting_is_on_and_is_round_3s(self):
        self.assertEqual((picks.SECOND, picks.NEAR_B, picks.NEAR_K, picks.NEAR_TOP), ("near", 4.0, 3.0, 10))
        self.assertEqual(json.load(open(HERE.parent / "research/tracks2/round3.json"))["selection"]["chosen"], f"near|b={picks.NEAR_B}|k={picks.NEAR_K}")

    def test_with_no_atlas_the_table_is_empty_and_the_job_goes_on(self):
        self.assertEqual(picks.read_radio(str(Path(tempfile.mkdtemp()) / "none.db")).shape[0], 0)


class Built(unittest.TestCase):
    """A tiny release, a tiny model trained on a CPU (test_cg's), single-track purchases of two albums, and the whole step on folders in the buckets' place."""
    @classmethod
    def setUpClass(cls):
        import test_cg as tc
        cls.tc = tc; cls.t = Path(tempfile.mkdtemp()); cls.keep = cls.t / "keep"
        track = lambda f, t, a, d=-2: (f, "t", t, float(a), 3, d)
        extra = [track(f, 1051, 105) for f in (2, 4, 6, 1)] + [track(f, 1052, 105) for f in (3, 5, 7)] + [track(f, 1053, 105) for f in (8, 10, 12)] + [track(9, 1054, 105)] \
            + [track(f, 1171, 117) for f in (11, 13, 15)] + [track(f, 1172, 117) for f in (14, 16)]
        cls.rel = tc.release(cls.keep, "v3", extra); P = pd.read_parquet(cls.rel / "tables/collection.parquet")
        P["is_private"] = (P.fan_id == 12) & (P.item_id == 1053); P["hidden"] = False; P.to_parquet(cls.rel / "tables/collection.parquet")
        pd.DataFrame([(1051, 105, 1, "details"), (1052, 105, 2, "details"), (1053, 105, 3, "details"), (1054, 105, 4, "details"), (1171, 117, 1, "details"), (1172, 117, 2, "details")],
                     columns=["track_id", "album_id", "track_num", "src"]).to_parquet(cls.rel / "tables/tracks.parquet")
        cls.model = cls.t / "model"; tc.cg.prep(str(cls.rel), str(cls.model)); tc.cg.train(str(cls.model), cfg=tc.TINY, accelerator="cpu")
    @classmethod
    def tearDownClass(cls): shutil.rmtree(cls.t, True)

    def build(self, out, **o):
        sd = (picks.FAN_SD, picks.SEED_SD); picks.FAN_SD = picks.SEED_SD = 0.02
        self.addCleanup(lambda: (setattr(picks, "FAN_SD", sd[0]), setattr(picks, "SEED_SD", sd[1])))
        return picks.build(str(self.model), str(self.rel), str(self.keep), str(out), meta={"cg_run": "t-20261206-0000cafe"}, device="cpu", say=lambda *a: None, **o)

    def test_a_release_makes_the_file_the_check_would_pick_from(self):
        out = self.t / "a.db"; made = self.build(out)
        db = sqlite3.connect(out); meta = dict(db.execute("select k, v from meta"))
        self.assertEqual((meta["cg_run"], meta["release"], meta["dim"], meta["floor"]), ("t-20261206-0000cafe", "v3", 64, 2))
        got = {a: [(int(r["track"]), int(r["n"])) for r in picks.records(v)] for a, v in db.execute("select album, v from pick")}
        self.assertEqual(got, {105: [(1051, 3), (1052, 3), (1053, 2)], 117: [(1171, 3), (1172, 2)]}, "the person's, the private and the one-buyer rows are out")
        self.assertEqual(made["records"], 5); self.assertEqual(db.execute("select count(*) from second").fetchone()[0], 0, "no atlas, no second")
        # The file's vectors are the model's, untimed, as int8; and the pick is count_mean's on the same buyers, for a fan's context and a seed's.
        C = D.purchases(pd.read_parquet(self.rel / "tables/collection.parquet", columns=picks.cg.COLUMNS)); raw = pd.read_parquet(self.rel / "tables/collection.parquet")
        ev = picks.evidence(raw, pd.read_parquet(self.rel / "tables/tracks.parquet")); cat, V, fans, U = picks.vectors(str(self.model), C, ev.fan.unique(), 0, "cpu")
        vec = {i: np.frombuffer(v, np.int8) for i, v in db.execute("select id, v from vec")}
        self.assertEqual(set(vec), {int(a) for a, v in zip(cat.albums, V) if abs(v).sum() > 0}); self.assertTrue(np.array_equal(vec[105], np.rint(127 * V[cat.rows([105])[0] - 1]).astype(np.int8)))
        seen = set()
        for fan in (2, 3, 9):
            h = C[C.fan_id == fan].sort_values("t", ascending=False); rows = cat.rows(h.album.to_numpy()); rows = rows[rows > 0][:20]
            c_file = unit(sum(vec[int(cat.albums[r - 1])].astype(np.float64) for r in rows)); c_true = unit(V[rows - 1].sum(0))
            want = oracle(ev, fans, U, pd.Series(dtype="int64"), c_true, picks.FAN_B, picks.FAN_K, picks.FAN_SD)
            self.assertEqual(picks.check(str(out), [105, 117], c_file, "fan"), want, fan); seen |= set(want.values())
        for seed in (101, 110, 118):
            c_true = V[cat.rows([seed])[0] - 1]; want = oracle(ev, fans, U, pd.Series(dtype="int64"), c_true, picks.SEED_B, picks.SEED_K, picks.SEED_SD)
            self.assertEqual(picks.check(str(out), [105, 117], unit(vec[seed].astype(np.float64)), "seed"), want, seed); seen |= set(want.values())
        self.assertGreater(len(seen), 2, "the contexts must move the pick")

    def test_second_is_made_only_when_it_is_switched_on_and_an_atlas_is_there(self):
        calls = []; real = picks.second; picks.second = lambda g, radio, **k: (calls.append(len(radio)), {7: b"x" * 16})[1]; self.addCleanup(setattr, picks, "second", real)
        atlas = self.t / "atlas.db"; db = sqlite3.connect(atlas); db.executescript("create table radio(node integer, rank integer, album integer, buyers integer)"); db.execute("insert into radio values (7, 0, 105, 3)"); db.commit(); db.close()
        for want, on in ((0, None), (1, "near")):
            picks.SECOND = on; self.addCleanup(setattr, picks, "SECOND", "near"); out = self.t / f"s{want}.db"
            picks.build(str(self.model), str(self.rel), str(self.keep), str(out), str(atlas), device="cpu", say=lambda *a: None)
            self.assertEqual(sqlite3.connect(out).execute("select count(*) from second").fetchone()[0], want); self.assertEqual(len(calls), want)
        out = self.t / "s2.db"; picks.build(str(self.model), str(self.rel), str(self.keep), str(out), str(self.t / "no-atlas.db"), device="cpu", say=lambda *a: None)
        self.assertEqual(len(calls), 2, "an atlas that is not there is an empty radio, which `second` is given"); self.assertEqual(sqlite3.connect(out).execute("select count(*) from second").fetchone()[0], 1)

    def test_the_step_puts_the_file_then_its_pointer_and_nothing_of_the_models(self):
        import test_night as tn, hashlib
        work = tn.Folder(self.t / "work-a"); run = "t-20261206-0000cafe"; files = []
        for n in ("weights.safetensors", "catalog.npz"):
            (work.root / f"models/{run}").mkdir(parents=True, exist_ok=True); shutil.copy(self.model / n, work.root / f"models/{run}" / n)
            files.append({"name": n, "size": os.path.getsize(self.model / n), "sha256": hashlib.sha256((self.model / n).read_bytes()).hexdigest()})
        (work.root / "models/cg.json").write_text(json.dumps({"run": run, "files": files})); said = []
        keep = self.t / "keep-a"; shutil.copytree(self.keep / "dataset", keep / "dataset")        # no kept model: the step brings it from the bucket
        sd = (picks.FAN_SD, picks.SEED_SD); self.addCleanup(lambda: [setattr(picks, k, v) for k, v in zip(("FAN_SD", "SEED_SD"), sd)])
        self.assertEqual(picks.run(work, str(keep), said.append, now=lambda: 1_796_500_000_000, device="cpu"), 0, said)
        name = work.puts[0].split("/")[2]; self.assertRegex(name, picks.RUN); self.assertEqual(work.puts, [f"models/picks/{name}/picks.db", "models/picks.json"])
        p = work.json("models/picks.json"); f = p["files"][0]
        self.assertEqual((p["run"], p["trained_at"], f["name"], f["size"]), (name, 1_796_500_000_000, "picks.db", os.path.getsize(work.root / f"models/picks/{name}/picks.db")))
        self.assertEqual(f["sha256"], hashlib.sha256((work.root / f"models/picks/{name}/picks.db").read_bytes()).hexdigest()); self.assertEqual(name[-8:], f["sha256"][:8])
        picks.verify(str(work.root / f"models/picks/{name}/picks.db"))
        # No model in use: nothing is put and the step says so.
        none = tn.Folder(self.t / "work-b"); said.clear(); self.assertEqual(picks.run(none, str(keep), said.append), 1); self.assertEqual(none.puts, []); self.assertTrue(any("no candidate" in l for l in said), said)


if __name__ == "__main__":
    unittest.main()
