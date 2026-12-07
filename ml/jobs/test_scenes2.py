"""The scenes atlas in production (spec 031): python3 ml/jobs/test_scenes2.py

A tiny 7-node tree throughout: sub-leaves 0,1,2,3 -> leaves 4 (parent of 0,1), 5 (parent of 2,3) -> root 6."""
import importlib.util, json, os, shutil, sqlite3, struct, sys, tempfile, time, unittest
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(HERE.parent / "research" / "scenes2"))
import cut  # noqa: E402
import numpy as np  # noqa: E402

PARENT = [4, 4, 5, 5, 6, 6, -1]


class Base(unittest.TestCase):
    def setUp(self):
        self.t = Path(tempfile.mkdtemp()); self.addCleanup(shutil.rmtree, self.t, True)
        self.data, self.keep = self.t / "data", self.t / "keep"
        os.environ["DATA_DIR"] = str(self.data); os.environ["BANDPASS_KEEP"] = str(self.keep)
        spec = importlib.util.spec_from_file_location("scenes2", HERE / "scenes2.py")
        self.s2 = importlib.util.module_from_spec(spec); spec.loader.exec_module(self.s2)

    def seed_source(self, buyers=(10, 5, 8, 3, 7, 2), ids=(1001, 1002, 1003, 1004, 1005, 1006), leaf=(0, 0, 1, 2, 3, 3)):
        """tree.npz: `parent`, one entry a tree node; `leaf`, one entry an album row of albums.npz (its sub-leaf),
        matching the real file's own shape (the task background: "leaf indexed by rows of albums.npz")."""
        src = self.data / "scenes2" / "source"; src.mkdir(parents=True)
        np.savez(src / "tree.npz", parent=np.array(PARENT, dtype="int64"), leaf=np.array(leaf, dtype="int64"))
        np.savez(src / "albums.npz", id=np.array(ids, dtype="int64"), buyers=np.array(buyers, dtype="int64"))

    def release(self, rows, version="v9"):
        """rows: [(fan_id, album, purchased_ms), ...] -> $DATA/dataset/<version>/tables/collection.parquet."""
        import pandas as pd
        d = self.data / "dataset" / version / "tables"; d.mkdir(parents=True)
        pd.DataFrame(rows, columns=["fan_id", "album", "purchased"]).to_parquet(d / "collection.parquet")
        json.dump({"version": version}, open(self.data / "dataset" / version / "manifest.json", "w"))

    def near_blob(self, ids):
        return struct.pack(f"<{len(ids)}q", *ids) + b"\0" * 8 * (100 - len(ids))

    def vectors(self, rows):
        """rows: {album_id: [neighbour_id, ...]} -> $DATA/vectors/vectors.db's near table, replacing any before it."""
        p = self.data / "vectors"; p.mkdir(parents=True, exist_ok=True)
        f = p / "vectors.db"; f.unlink(missing_ok=True)
        db = sqlite3.connect(f)
        db.executescript("create table album(id integer primary key); create table near(id integer primary key, v blob)")
        for album_id, nbrs in rows.items():
            db.execute("insert into album values (?)", (album_id,))
            db.execute("insert into near values (?, ?)", (album_id, self.near_blob(nbrs)))
        db.commit(); db.close()

    def atlas(self):
        return sqlite3.connect(self.data / "scenes2" / "atlas.db" if (self.data / "scenes2" / "atlas.db").exists() else self.keep / "scenes2" / "atlas.db")


class Invariants(Base):
    """cut.py's actual behaviour, checked directly rather than assumed (impl-spec "Invariants")."""
    def test_cut_share_never_reads_treepop_only_the_fans_own_counts(self):
        hist = [1, 0, 0, 1, 0, 0, 0]
        t1 = cut.Tree(PARENT, [100, 1, 1, 100, 0, 0, 0]); t2 = cut.Tree(PARENT, [1, 1, 1, 1, 0, 0, 0])
        self.assertEqual(cut.cut_share(t1, hist, k=20), cut.cut_share(t2, hist, k=20))

    def test_cut_share_is_sensitive_to_the_fans_own_histogram(self):
        t = cut.Tree(PARENT, [100, 1, 1, 100, 0, 0, 0])
        unweighted = cut.cut_share(t, [1, 0, 0, 1, 0, 0, 0], k=20)
        weighted_looking = cut.cut_share(t, [10, 0, 0, 3, 0, 0, 0], k=20)
        self.assertNotEqual(unweighted, weighted_looking)


class Place(Base):
    def test_bootstrap_with_no_source_files_places_nothing(self):
        self.assertEqual(self.s2.place(), {"placed": 0, "waiting": 0})
        self.assertEqual(self.atlas().execute("select count(*) from album").fetchone()[0], 0, "nothing to bootstrap from yet")

    def test_a_placement_killed_halfway_leaves_the_kept_atlas_whole(self):
        # 2026-12-06: Modal took the container back mid-placement and left /keep's atlas beside a hot journal.
        import signal, subprocess, textwrap
        self.seed_source(); self.s2.place()
        kept = self.keep / "scenes2" / "atlas.db"; before = kept.read_bytes()
        flag = self.t / "mid"
        script = textwrap.dedent(f"""
            import os, sys, time; sys.path.insert(0, {str(HERE)!r}); sys.path.insert(0, {str(HERE.parent.parent / "research" / "scenes2")!r})
            os.environ["DATA_DIR"] = {str(self.data)!r}; os.environ["BANDPASS_KEEP"] = {str(self.keep)!r}
            import scenes2
            def mid(db):
                db.execute("delete from radio"); db.execute("delete from album")
                open({str(flag)!r}, "w").close(); time.sleep(60)
            scenes2._radio = mid
            scenes2.place()
        """)
        p = subprocess.Popen([sys.executable, "-c", script])
        try:
            for _ in range(600):
                if flag.exists(): break
                time.sleep(0.05)
            self.assertTrue(flag.exists(), "the placement reached its middle")
        finally: p.send_signal(signal.SIGKILL); p.wait()
        self.assertEqual(kept.read_bytes(), before)
        self.assertEqual(sorted(x.name for x in kept.parent.iterdir() if x.name.startswith("atlas")), ["atlas.db"], "no journal or partial file beside it")

    def test_place_leaves_the_atlas_where_the_publish_reads_it(self):
        # 2026-12-06: the night's publish reads $DATA/scenes2/atlas.db; placement wrote only the kept one, and the put failed.
        self.seed_source(); self.s2.place()
        here = os.path.join(self.s2.data_dir(), "scenes2", "atlas.db")
        self.assertTrue(os.path.exists(here))
        with open(here, "rb") as a, open(self.s2.atlas_path(), "rb") as b: self.assertEqual(a.read(), b.read())

    def test_bootstrap_places_every_album_the_frozen_build_itself_placed(self):
        self.seed_source()
        out = self.s2.place()
        self.assertEqual(out, {"placed": 6, "waiting": 0})
        db = self.atlas()
        rows = {r[0]: (r[1], r[2]) for r in db.execute("select id, node, frozen from album")}
        self.assertEqual(rows[1001], (0, 1)); self.assertEqual(rows[1004], (2, 1))
        node = dict((r[0], r) for r in db.execute("select id, parent, level from node"))
        self.assertEqual(node[0], (0, 4, 0)); self.assertEqual(node[4], (4, 6, 1)); self.assertEqual(node[6], (6, -1, 2))

    def test_an_album_with_three_agreeing_frozen_neighbours_is_placed(self):
        self.seed_source(); self.s2.place()
        self.vectors({2001: [1001, 1002, 1003]})     # all three live under sub-leaf 0 or 1 -> 2 of them (1001, 1002) agree on 0
        out = self.s2.place()
        self.assertEqual(out["placed"], 7)
        node = dict(self.atlas().execute("select id, node from album"))
        self.assertEqual(node[2001], 0)

    def test_two_of_five_neighbours_agreeing_is_enough_even_with_fewer_than_three_in_all(self):
        """Task 6's hit-rate check (impl-spec.md): the draft's >=3-total/majority rule cleared only 44% of real
        genuinely-new albums; this is what the swapped-in "2 of the nearest 5 agree" rule gets back — an album
        placed on exactly 2 votes that the draft rule's MIN_NEIGHBOURS=3 would have refused outright."""
        self.seed_source(); self.s2.place()
        self.vectors({2005: [1001, 1002]})           # both under sub-leaf 0: 2 of 2 agree, but only 2 neighbours total
        out = self.s2.place()
        self.assertEqual(out["placed"], 7)
        node = dict(self.atlas().execute("select id, node from album"))
        self.assertEqual(node[2005], 0)

    def test_frozen_neighbours_past_the_first_five_still_count(self):
        """The nearest-TOP_N-FROZEN fix, not the nearest-TOP_N-of-any-kind-then-filtered bug: four filler ids (not
        in the album table at all) sit nearer than the two frozen voters that actually agree, so a buggy
        `neighbours(row[0], limit=TOP_N)` scan would see zero frozen neighbours in its raw top-5 and leave this
        unplaced."""
        self.seed_source(); self.s2.place()
        self.vectors({2010: [9001, 9002, 9003, 9004, 1001, 1002]})
        out = self.s2.place()
        self.assertEqual(out["placed"], 7)
        node = dict(self.atlas().execute("select id, node from album"))
        self.assertEqual(node[2010], 0)

    def test_a_tied_vote_goes_to_the_nearer_neighbours_leaf_not_an_accidental_order(self):
        """Sub-leaves 3 and 0 split 2-2; sub-leaf 3's pair ranks nearer (0, 1) than sub-leaf 0's (2, 3), so the
        nearer pair must win even though sub-leaf 0 has the lower node id — pins the explicit tie-break rather
        than any order a future refactor might introduce (sorted by id, reversed, etc.)."""
        self.seed_source(); self.s2.place()
        self.vectors({2011: [1005, 1006, 1001, 1002]})
        out = self.s2.place()
        self.assertEqual(out["placed"], 7)
        node = dict(self.atlas().execute("select id, node from album"))
        self.assertEqual(node[2011], 3)

    def test_an_album_with_only_two_disagreeing_neighbours_stays_unplaced(self):
        self.seed_source(); self.s2.place()
        self.vectors({2002: [1001, 1003]})            # under sub-leaves 0 and 1: no two neighbours agree on one leaf
        out = self.s2.place()
        self.assertEqual(out["waiting"], 1)
        node = dict(self.atlas().execute("select id, node from album"))
        self.assertEqual(node.get(2002), -1)

    def test_an_album_with_no_near_row_stays_unplaced_not_an_error(self):
        self.seed_source(); self.s2.place()
        self.vectors({2003: []})
        out = self.s2.place()
        self.assertEqual(out["waiting"], 1)

    def test_a_placed_neighbour_from_an_earlier_week_never_counts_towards_a_vote(self):
        self.seed_source(); self.s2.place()
        self.vectors({2001: [1001, 1002, 1003]}); self.s2.place()          # 2001 placed this week, frozen=0
        self.vectors({2001: [1001, 1002, 1003], 2004: [2001, 2001, 2001]})  # 2004's three "votes" are all the same non-frozen album
        out = self.s2.place()
        node = dict(self.atlas().execute("select id, node from album"))
        self.assertEqual(node.get(2004), -1, "a non-frozen neighbour's vote must not count, or placement would cascade")

    def test_buyers_come_from_the_newest_release_and_radio_rolls_up_bottom_to_top(self):
        self.seed_source(buyers=(0, 0, 0, 0, 0, 0))     # frozen counts start at zero; the release is the real source
        self.s2.place()
        self.release([(1, 1001, 1_700_000_000_000), (2, 1001, 1_700_000_000_000), (3, 1003, 1_700_000_000_000)])
        self.s2.place()
        db = self.atlas()
        buyers = dict(db.execute("select id, buyers from album"))
        self.assertEqual(buyers[1001], 2); self.assertEqual(buyers[1003], 1)
        radio0 = [r for r in db.execute("select album, buyers from radio where node = 0 order by rank")]
        self.assertEqual(radio0[0], (1001, 2))                       # sub-leaf 0 holds albums 1001, 1002
        radio4 = [r[0] for r in db.execute("select album from radio where node = 4 order by rank")]
        self.assertEqual(radio4[:2], [1001, 1003], "leaf 4 rolls up its two sub-leaves' own radios")
        self.assertEqual(db.execute("select size from node where id = 4").fetchone()[0], 3)

    def test_a_same_as_entry_writes_no_name_row_and_a_malformed_entry_is_skipped(self):
        self.seed_source()
        names = {"4": {"name": "Hypnotic groove techno", "sentence": "", "aliases": ["techno"], "flags": []},
                  "0": {"same_as": 4, "parent": 4, "level": "sub", "albums": 2, "fans": 1},
                  "1": {"name": 123, "sentence": "", "aliases": [], "flags": []}}       # a non-string name
        json.dump(names, open(self.data / "scenes2" / "source" / "names.json", "w"))
        self.s2.place()
        rows = dict(self.atlas().execute("select node, name from name"))
        self.assertEqual(rows, {4: "Hypnotic groove techno"})

    def test_the_names_file_is_only_re_applied_once_it_changes(self):
        self.seed_source()
        names_path = self.data / "scenes2" / "source" / "names.json"
        json.dump({"4": {"name": "First", "sentence": "", "aliases": [], "flags": []}}, open(names_path, "w"))
        os.utime(names_path, (1_600_000_000, 1_600_000_000))
        self.s2.place()
        self.assertEqual(dict(self.atlas().execute("select node, name from name")), {4: "First"})
        json.dump({"4": {"name": "Second", "sentence": "", "aliases": [], "flags": []}}, open(names_path, "w"))
        os.utime(names_path, (1_600_000_100, 1_600_000_100))
        self.s2.place()
        self.assertEqual(dict(self.atlas().execute("select node, name from name")), {4: "Second"})


class Cuts(Base):
    def setUp(self):
        super().setUp()
        self.seed_source(); self.s2.place()
        self.release([(1, 1001, 1), (1, 1003, 1), (2, 1005, 1)])     # fan 1: subleaves 0 and 1; fan 2: subleaf 3; fan 3: nothing
        names = {"4": {"name": "Hypnotic groove techno", "sentence": "", "aliases": [], "flags": []}}
        json.dump(names, open(self.data / "scenes2" / "source" / "names.json", "w"))
        self.s2.place()

    def cut_of(self, fan):
        return json.load(open(self.data / "scenes" / f"{fan}.json"))

    def test_a_fan_with_zero_purchases_gets_an_empty_list_not_an_error(self):
        self.s2.cuts([3])
        self.assertEqual(self.cut_of(3), {"v": 2, "built_at": self.cut_of(3)["built_at"], "nodes": []})

    def test_a_track_bought_on_its_own_has_no_album_and_is_passed_over(self):
        # 2026-12-06: the first real night's cuts failed with a TypeError: int(<NA>) for a purchase with no album.
        import pandas as pd
        d = self.data / "dataset" / "v9" / "tables" / "collection.parquet"
        pd.DataFrame({"fan_id": [1, 1], "album": pd.array([1001, None], dtype="Int64"), "purchased": [1, 1]}).to_parquet(d)
        self.assertEqual(self.s2.cuts([1]), {"fans": 1})
        self.assertTrue(self.cut_of(1)["nodes"], "the album beside it still counts")

    def test_a_fans_cut_names_a_node_by_its_nearest_named_ancestor(self):
        self.s2.cuts([1])
        doc = self.cut_of(1)
        self.assertEqual(doc["v"], 2)
        ids = {n["id"]: n for n in doc["nodes"]}
        self.assertIn(4, ids, "two purchases, both under leaf 4, with too few (< min_n) to split it further")
        self.assertEqual(ids[4]["name"], "Hypnotic groove techno"); self.assertEqual(ids[4]["count"], 2); self.assertEqual(ids[4]["level"], 1)

    def test_two_nodes_resolving_to_the_same_name_get_the_second_ones_id_appended(self):
        """Forcing cut_share's own front to [0, 1] (both subleaves under the one named leaf, 4) isolates the
        dedup logic in cuts() itself from needing a purchase volume large enough to make cut_share split there
        for real — that threshold is cut_share's own concern, already covered by the Invariants tests above."""
        real = self.s2.cut.cut_share
        self.s2.cut.cut_share = lambda *a, **kw: [0, 1]
        try:
            self.s2.cuts([1])
        finally:
            self.s2.cut.cut_share = real
        names = [n["name"] for n in self.cut_of(1)["nodes"]]
        self.assertEqual(names, ["Hypnotic groove techno", "Hypnotic groove techno (1)"])


if __name__ == "__main__":
    unittest.main()
