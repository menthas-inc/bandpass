"""Self-check of the Like this index step (spec 020 T1, T2): ml/bin/py dataset/test_like_index.py"""
import inspect, os, shutil, sqlite3, sys, tempfile
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pandas as pd
import like_index

DAY = 86_400_000
tmp = tempfile.mkdtemp(); out = os.path.join(tmp, "like", "index.db")


def release(v, coll, albums, tracks):
    d = os.path.join(tmp, "dataset", v, "tables"); os.makedirs(d)
    C = pd.DataFrame(coll, columns=["fan_id", "item_type", "item_id", "album", "purchased", "is_private", "is_person"])
    C["album"] = C.album.astype("Int64"); C["purchased"] = C.purchased.astype("Int64"); C["hidden"] = False
    C.to_parquet(os.path.join(d, "collection.parquet"), index=False)
    A = pd.DataFrame(albums, columns=["ent_type", "ent_id", "band_id", "label_id", "release_date"])
    A["release_date"] = A.release_date.astype("Int64"); A["fans"] = 99   # the index counts its own rows, never this column
    A.to_parquet(os.path.join(d, "albums.parquet"), index=False)
    pd.DataFrame(tracks, columns=["track_id", "album_id"]).to_parquet(os.path.join(d, "tracks.parquet"), index=False)


# An older release that must not be read: the newest one is the night's.
release("v1", [(77, "a", 100, 100, 5 * DAY, False, False)], [("a", 100, 5.0, None, None)], [(7, 100)])
release("v2", [
    (1, "a", 100, 100, 50 * DAY, False, True),          # the person's own row
    (1, "t", 7, 100, 49 * DAY, False, True),            # a track of it: one purchase, the earlier day
    (1, "a", 600, 600, 51 * DAY, False, True),          # theirs alone: no entity, so no row
    (1, "a", 200, 200, None, False, True),              # no purchase date
    (11, "a", 100, 100, 40 * DAY, False, False),
    (11, "t", 7, 100, 30 * DAY + 5, False, False),      # a track of album 100: one entity, the earlier day
    (12, "a", 100, 100, 41 * DAY, False, False),
    (12, "a", 200, 200, 42 * DAY, True, False),         # flagged private on the fan's page: walked like any other (the person, 2026-12-03)
    (12, "a", 300, 300, None, False, False),            # no purchase date
    (13, "t", 9, None, 43 * DAY, False, False),         # a track with no known album stands as itself
    (13, "a", 9, 9, 44 * DAY, False, False),            # and never collides with the album of the same number
    (14, "a", 100, 100, 45 * DAY, False, False),
    (14, "a", 9, 9, 46 * DAY, False, False),
    (14, "a", 400, 400, 47 * DAY, False, False),        # an album the words name only by its track
    (14, "t", 60, 400, 47 * DAY, False, False),         # its track, folded by the page's own album id
    (14, "a", 500, 500, 48 * DAY, False, False),        # an album with no words at all
], [("a", 100, 5.0, 3.0, 1_790_000_000_000), ("a", 9, None, None, None), ("t", 9, 7.0, None, None), ("a", 200, 8.0, None, None), ("a", 400, None, None, None), ("a", 500, None, None, None)],
   [(7, 100), (8, 100), (50, 999)])
W = os.path.join(tmp, "dataset", "parts", "words"); os.makedirs(W)
cols = ["rid", "album_id", "band_id", "title", "artist", "art_id", "track_id", "src"]
pd.DataFrame([(2, 100, 5, "Old page title", "Artist", 55, 7, "page"), (3, 100, 5, "Its own answer", "Artist", 56, 7, "details"), (4, 9, 6, "Nine, older", "B", 57, 1, "page")], columns=cols).to_parquet(os.path.join(W, "c000000.parquet"), index=False)
pd.DataFrame([(9, 100, 5, "Newer page title", "Artist", 58, 7, "page"), (8, 9, 6, "Nine", "B", 59, 1, "page"), (10, 200, 8, "Private elsewhere", "C", 60, 2, "page"), (11, 9, 31, "Nine", "B", 59, 1, "page"),
              # 020: an album named by a track bought on its own: used when nothing better names it, never over a page's row however new
              (12, 400, 31, "Four hundred, by its track", "D", 61, 60, "track"), (99, 9, 6, "Nine, by a track", "B", 1, 2, "track")], columns=cols).to_parquet(os.path.join(W, "c000001.parquet"), index=False)
pd.DataFrame([], columns=cols).to_parquet(os.path.join(W, "c000002.parquet"), index=False)   # an empty chunk's columns are untyped
# 020: the singles part, by track id. Track 100 is not album 100.
S = os.path.join(tmp, "dataset", "parts", "singles"); os.makedirs(S)
scols = ["rid", "track_id", "band_id", "title", "artist", "art_id", "src"]
pd.DataFrame([(20, 9, 7, "A single, as a page had it", "S", 70, "page"), (21, 9, 7, "A single", "S", 71, "details"), (22, 100, 1, "Not the album", "X", 1, "page")], columns=scols).to_parquet(os.path.join(S, "c000000.parquet"), index=False)
pd.DataFrame([(30, 9, 7, "A later page", "S", 72, "page")], columns=scols).to_parquet(os.path.join(S, "c000001.parquet"), index=False)
pd.DataFrame([], columns=scols).to_parquet(os.path.join(S, "c000002.parquet"), index=False)

like_index.index(tmp, out, now=1_795_046_400)
con = sqlite3.connect(out)
q = lambda sql, *a: con.execute(sql, a).fetchall()

# T1: titles from the words part. A release's own answer before a page's, then the highest rid; none means no title.
ent = {(t, i): (id_, title, artist, band, label, art, released, fans, track) for id_, t, i, title, artist, band, label, art, released, fans, track in q("select id, type, item, title, artist, band, label, art, released, fans, track from ent")}
assert set(ent) == {("a", 100), ("a", 9), ("t", 9), ("a", 200), ("a", 400), ("a", 500)}, set(ent)          # nothing undated or the person's alone; the private one is there
assert ent[("a", 100)][1:] == ("Its own answer", "Artist", 5, 3, 56, 1_790_000_000, 3, 7), ent[("a", 100)]   # and its lead track
assert ent[("a", 9)][1:] == ("Nine", "B", 31, None, 59, None, 2, 1), ent[("a", 9)]      # the highest rid of a page; its band from the words where the release had none
# 020: a single is named by the singles part (its own answer over a page's) and leads with itself; an album known by its track, by that track.
assert ent[("t", 9)][1:] == ("A single", "S", 7, None, 71, None, 1, 9), ent[("t", 9)]
assert ent[("a", 400)][1:] == ("Four hundred, by its track", "D", 31, None, 61, None, 1, 60), ent[("a", 400)]
assert ent[("a", 500)][1:] == (None, None, None, None, None, None, 1, None), ent[("a", 500)]   # no words row: no title, and the route leaves it out
assert ent[("a", 200)][1] == "Private elsewhere" and ent[("a", 200)][7] == 1, ent[("a", 200)]   # the album one fan's page flags private: titled and counted like any other
src = inspect.getsource(like_index)
assert "archive.db" not in src and "responses" not in src and "lib.body" not in src   # no archive body is opened by this step

# T2: the rows walked. Dated, not the person's; one flagged private counts like any other; `fans` is the count of an entity's rows.
id_of = {k: v[0] for k, v in ent.items()}
buys = q("select ent, fan, at from buys order by ent, fan")
assert buys == sorted([(id_of[("a", 100)], 11, 30), (id_of[("a", 100)], 12, 41), (id_of[("a", 100)], 14, 45), (id_of[("a", 9)], 13, 44), (id_of[("a", 9)], 14, 46),
                       (id_of[("a", 200)], 12, 42), (id_of[("t", 9)], 13, 43), (id_of[("a", 400)], 14, 47), (id_of[("a", 500)], 14, 48)]), buys
# 036: `owns` has the person's too, for what they alone are answered from it (server/picks.mjs); nothing that counts or walks buyers does.
assert sorted(q("select ent, fan, at from owns where fan != 1")) == buys
assert q("select ent, at from owns where fan = 1") == [(id_of[("a", 100)], 49)], q("select ent, at from owns where fan = 1")
assert all(n == q("select count(*) from buys where ent = ?", i)[0][0] for i, n in q("select id, fans from ent"))
assert not q("select 1 from buys where fan in (1, 77)") and not q("select 1 from owns where fan = 77")
# A track folds to its album; one the index knows no album for is not in the fold and stands as itself.
assert dict(q("select id, ent from track")) == {7: id_of[("a", 100)], 8: id_of[("a", 100)], 60: id_of[("a", 400)]}, q("select * from track")
assert q("select built_at, version, fans from meta") == [(1_795_046_400, "like@020.1", 4)]
# A fan's newest purchases come straight off the key, newest first.
assert [r[0] for r in q("select ent from owns where fan = 14 order by at desc, ent desc")] == [id_of[("a", 500)], id_of[("a", 400)], id_of[("a", 9)], id_of[("a", 100)]]
assert "USING PRIMARY KEY" in q("explain query plan select ent, at from owns where fan = 14 order by at desc, ent desc limit 3")[0][3], "the newest rows are not read off the key"
assert q("pragma integrity_check") == [("ok",)] and q("pragma journal_mode") == [("delete",)]
con.close()
assert sorted(os.listdir(os.path.dirname(out))) == ["index.db"], os.listdir(os.path.dirname(out))   # whole, with no side file

# A build that fails leaves the file that was there.
before = open(out, "rb").read()
os.remove(os.path.join(tmp, "dataset", "v2", "tables", "albums.parquet"))
try:
    like_index.index(tmp, out, now=1); raise AssertionError("the build was meant to fail")
except AssertionError:
    raise
except Exception:
    pass
assert open(out, "rb").read() == before
shutil.rmtree(tmp)
print("like index self-check ok")
