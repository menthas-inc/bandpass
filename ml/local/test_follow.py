"""Fans to follow (spec 030): a tiny release in which fan 1 buys what scene A's leaders bought a month or two before, and scene B
shares nothing with fan 1. Needs duckdb, scikit-learn, scipy, pandas, pyarrow (the jobs' image; on the Mac:
uv run --with duckdb --with scikit-learn --with scipy --with pandas --with pyarrow python ml/local/test_follow.py)."""
import json, os, sqlite3, sys, tempfile, unittest, zlib
from pathlib import Path
import numpy as np, pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parent))
import follow  # noqa: E402

DAY = 86_400_000
NOW = int(pd.Timestamp("2026-06-01", tz="UTC").timestamp() * 1000)
ME, OTHER = 1, 2                                   # two listed fans; OTHER has no list file
LEAD_A, LEAD_B = range(100, 120), range(200, 220)  # buy at release
FOL_A, FOL_B = range(300, 360), range(400, 460)    # buy a quarter of releases one to three months later (the stand-ins)
FOLLOWED, NAMELESS = 100, 101


def world(root: Path):
    rng = np.random.default_rng(0); rows = []
    for scene, base in (("A", 0), ("B", 10_000)):
        released = {base + a: NOW - 6 * 365 * DAY + a * 2 * DAY for a in range(1095)}     # one album every two days for six years
        leaders, followers = (LEAD_A, FOL_A) if scene == "A" else (LEAD_B, FOL_B)
        buyers = [(f, 0.4, 0, 2) for f in leaders] + [(f, 0.25, 30, 90) for f in followers] + ([(ME, 0.25, 30, 90)] if scene == "A" else [])
        for f, p, lo, hi in buyers:
            for a, r in released.items():
                t = r + int(rng.integers(lo, hi + 1)) * DAY
                if rng.random() < p and t <= NOW: rows.append((f, a, t))
    c = pd.DataFrame(rows, columns=["fan_id", "item_id", "purchased"]).drop_duplicates(["fan_id", "item_id"])
    c = c.assign(item_type="a", album=c.item_id.astype(float), band_id=(c.item_id // 50).astype(float), added=c.purchased, is_person=c.fan_id == ME,
                 is_private=(c.fan_id == 102) & (c.item_id % 2 == 0), hidden=(c.fan_id == 103) & (c.item_id % 3 == 0))     # what the phone will never see
    d = root / "dataset" / "v9" / "tables"; d.mkdir(parents=True)
    c.to_parquet(d / "collection.parquet")
    c.iloc[:0][["fan_id", "item_type", "item_id", "album", "added"]].to_parquet(d / "wishlist.parquet")
    everyone = sorted(set(c.fan_id))
    pd.DataFrame({"fan_id": everyone, "complete": True, "last_fetched": float(NOW), "is_person": [f == ME for f in everyone],
                  "bucket": ["train" if f in FOL_A or f in FOL_B else "locked" for f in everyone]}).to_parquet(d / "fans.parquet")
    pd.DataFrame({"relation": ["following_fans", "following_bands"], "fan_id": [ME, ME], "other_id": [FOLLOWED, 7], "date_followed": [NOW, NOW]}).to_parquet(d / "follows.parquet")
    named = [f for f in everyone if f != NAMELESS]
    pd.DataFrame({"last_rid": [1 + f % 3 for f in named], "item_type": "a", "item_id": 0, "fan_id": named, "mod_date": NOW, "featured_track_id": None, "pos": 0}).to_parquet(d / "memberships.parquet")
    db = sqlite3.connect(root / "archive.db"); db.execute("create table responses(id integer primary key, endpoint text, body blob)")
    for rid in (1, 2, 3):
        body = {"results": [{"fan_id": f, "username": f"user{f}", "name": f"Fan  {f}​", "url": f"https://bandcamp.com/user{f}", "image_id": 5000 + f if f % 2 else None} for f in named if 1 + f % 3 == rid], "more_available": False}
        db.execute("insert into responses values (?,?,?)", (rid, "collectors", zlib.compress(json.dumps(body).encode())))
    db.commit(); db.close()
    (root / "recs").mkdir()
    (root / "recs" / f"{ME}.json").write_text(json.dumps({"fan_id": ME, "built_at": NOW, "items": [{"album_id": 5, "title": "Kept"}]}))


class Follow(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.TemporaryDirectory(); root = Path(cls.tmp.name); world(root)
        cls.said = []
        follow.run(data=str(root), fans=[ME, OTHER], now=NOW + DAY, say=cls.said.append)
        cls.out = json.loads((root / "recs" / f"{ME}.json").read_text()); cls.root = root

    @classmethod
    def tearDownClass(cls): cls.tmp.cleanup()

    def test_the_list_beside_the_items(self):
        assert self.out["items"] == [{"album_id": 5, "title": "Kept"}] and self.out["fan_id"] == ME and self.out["built_at"] == NOW, self.out
        assert 0 < len(self.out["fans"]) <= follow.TOP, len(self.out["fans"])
        assert not (self.root / "recs" / f"{OTHER}.json").exists()                     # no list: nothing made for that fan

    def test_the_leaders_first(self):
        ids = [e["fan_id"] for e in self.out["fans"]]
        top = ids[:10]
        assert all(f in LEAD_A for f in top), top
        assert not any(f in LEAD_B or f in FOL_B for f in ids), ids                  # nothing in common: never a candidate
        scores = [e["score"] for e in self.out["fans"]]; assert scores == sorted(scores, reverse=True), scores

    def test_never_self_followed_or_nameless(self):
        ids = {e["fan_id"] for e in self.out["fans"]}
        assert ME not in ids and FOLLOWED not in ids and NAMELESS not in ids, ids

    def test_an_entry(self):
        e = self.out["fans"][0]
        assert set(e) == {"fan_id", "username", "name", "score", "before", "per_year", "image_id", "bought"}, e
        assert all(x["image_id"] == (5000 + x["fan_id"] if x["fan_id"] % 2 else 0) for x in self.out["fans"]), self.out["fans"][:4]    # the photo, or 0 for none
        assert e["username"] == f"user{e['fan_id']}" and e["name"] == f"Fan {e['fan_id']}", e      # spaces folded, unseen characters gone
        assert e["before"] > 0 and e["per_year"] >= 12 and 0 < e["score"] < 1, e

    def test_bought_counts_what_the_phone_will_read(self):
        # The phone shows private and hidden items too (the person, 2026-12-05), so they count.
        c = pd.read_parquet(self.root / "dataset" / "v9" / "tables" / "collection.parquet")
        every = c.groupby("fan_id").size()
        got = {e["fan_id"]: e["bought"] for e in self.out["fans"]}
        assert 102 in got and 103 in got, sorted(got)[:12]
        assert all(got[f] == every[f] for f in got), {f: (got[f], every[f]) for f in got if got[f] != every[f]}

    def test_says_counts_never_names(self):
        text = "\n".join(self.said)
        assert "user1" not in text and "Fan " not in text, text
        assert "1 of 2 listed fans" in text, text


if __name__ == "__main__":
    unittest.main()
