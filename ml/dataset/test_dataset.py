"""Self-check of the builder's and loader's small parts: ml/bin/py dataset/test_dataset.py"""
import sys
sys.path.insert(0, "/work/dataset"); sys.path.insert(0, "/work")
import numpy as np, pandas as pd
import build, bench
from lib import evalkit as ek

# dates: Bandcamp's format -> ms, whatever unit pandas parses to
v = build._dates(pd.Series(["10 Oct 2026 21:32:26 GMT", None], dtype="string"))
assert v.iloc[0] == ek.ms("2026-10-10 21:32:26") and pd.isna(v.iloc[1]), v
# k-core: a 3x3 complete block survives k=3; a pendant edge does not
f = np.array([0, 0, 0, 1, 1, 1, 2, 2, 2, 3]); a = np.array([0, 1, 2, 0, 1, 2, 0, 1, 2, 3])
m = build.kcore(f, a, 3)
assert m[:9].all() and not m[9]
# buckets and seeds agree with the shared harness
assert all(bench.bucket(i) == ek.bucket(i) == build.bucket(i) for i in range(2000))
assert bench._seed("rh", 5).integers(1 << 30) == np.random.default_rng(int(__import__("hashlib").md5(b"synthesis-r2:rh:5").hexdigest()[:8], 16)).integers(1 << 30)
# 006: provenance and the person from either shape of source: the Mac's snapshot (a jobs table) or the server's archive
# (no jobs table; each answer carries its requesters, the fetching job's first, and that job's priority).
import sqlite3
snap = sqlite3.connect(":memory:")
snap.executescript("""create table responses(id integer primary key, endpoint text, params text);
create table jobs(id integer primary key, requester text, priority integer, response_id integer);
insert into responses values (1, 'collection_items', '{"fan_id": 77}'), (2, 'collection_items', '{"fan_id": 5}'), (3, 'band_details', '{}');
insert into jobs values (10, 'round0-person', 9, 1), (11, 'ring1', 2, 2), (12, 'round0-pages100', 1, 2), (13, 'ring1', 3, 1);""")
arch = sqlite3.connect(":memory:")
arch.executescript("""create table responses(id integer primary key, endpoint text, params text, requesters text, priority integer);
insert into responses values (1, 'collection_items', '{"fan_id": 77}', '["round0-person", "ring1"]', 9), (2, 'collection_items', '{"fan_id": 5}', '["ring1", "round0-pages100"]', 2), (3, 'band_details', '{}', '[]', null);""")
for con in (snap, arch):
    pv = build.provenance(con).sort_values("rid").reset_index(drop=True)
    assert pv.rid.tolist()[:2] == [1, 2] and pv.requester.tolist()[:2] == ["round0-person", "ring1"] and pv.priority.tolist()[:2] == [9, 2], pv
    assert build.fans_asked_by(con, "round0-pages100") == [5], build.fans_asked_by(con, "round0-pages100")
assert build.person_of(snap, None) == 77 and build.person_of(snap, 12) == 12 and build.person_of(arch, 12) == 12
try:
    build.person_of(arch, None); raise AssertionError("an archive with no --person must be refused")
except SystemExit:
    pass
assert build.designs(arch, 77, on=False).empty and list(build.designs(arch, 77, on=False).columns) == ["design", "stratum", "unit", "item_type", "id", "stratum_size", "pi"]

# 021: the words part. An album's own catalogue fields, kept by album, from a release's own answer and from the pages
# that list it: never beside a fan id, never a URL, and no track. An item a fan's page flags private or hidden names its album
# like any other (the person, 2026-12-03: such items are kept and used; spec 024 change 6).
import inspect, json, os, tempfile, zlib
tmp = tempfile.mkdtemp(); src = os.path.join(tmp, "src.db"); parts = os.path.join(tmp, "parts")
item = lambda fan, ty, i, band, title, artist, art, track, **more: {"fan_id": fan, "tralbum_type": ty, "tralbum_id": i, "band_id": band, "item_title": title, "band_name": artist,
                                                                    "item_art_id": art, "featured_track": track, "item_url": "https://x.example/album/a", "band_url": "https://x.example", **more}
answers = [
    (1, "collection_items", {"fan_id": 9001}, {"items": [item(9001, "a", 100, 7, "Album", "Artist", 55, 5), item(9001, "t", 6, 7, "A track", "Artist", 56, 6),
                                                         item(9001, "a", 101, 8, "Private", "B", 57, 7, is_private=True), item(9001, "a", 102, 8, "Hidden", "B", 58, 8, hidden=True),
                                                         # 020: a track bought on its own names its album; a private single is a single like any other; a track of album 100 never outranks the album's own page
                                                         item(9001, "t", 30, 7, "A track of an album", "Artist", 63, 30, album_id=106, album_title="Named by its track"),
                                                         item(9001, "t", 31, 7, "A private single", "B", 64, 31, is_private=True),
                                                         item(9001, "t", 32, 7, "Its track", "Artist", 65, 32, album_id=100, album_title="Album, by its track")]}),
    (2, "collection_items", {"fan_id": 9002}, {"items": [item(9002, "a", 100, 7, "Album, renamed", "Artist", 59, 5)]}),
    (3, "wishlist_items", {"fan_id": 9003}, {"items": [item(9003, "a", 103, 9, "Wished", "C", 60, 10)]}),
    (4, "tralbum_details", {"tralbum_type": "a", "tralbum_id": 104}, {"id": 104, "type": "a", "title": "From its own answer", "tralbum_artist": "D", "art_id": 61, "featured_track_id": 11,
                                                                      "band": {"band_id": 12, "name": "D"}, "bandcamp_url": "https://x.example/album/d", "tracks": []}),
    (5, "tralbum_details", {"tralbum_type": "t", "tralbum_id": 105}, {"id": 105, "type": "t", "title": "A single", "tralbum_artist": "D", "art_id": 62, "band": {"band_id": 12}, "tracks": []}),
    (1000, "band_details", {"band_id": 12}, {"id": 12}),   # past the first chunk, so that chunk is sealed
]
con = sqlite3.connect(src)
con.execute("create table responses(id integer primary key, endpoint text, params text, fetched_at integer, body, outcome text)")
con.executemany("insert into responses values (?,?,?,?,?,'ok')", [(i, ep, json.dumps(p), 1_700_000_000_000, zlib.compress(json.dumps(b).encode()) if i % 2 else json.dumps(b)) for i, ep, p, b in answers])
con.commit(); con.close()
build.parse_chunk((src, parts, 0, 999))
wpath = os.path.join(parts, "words", "c000000.parquet")
W = pd.read_parquet(wpath).sort_values("album_id").reset_index(drop=True)
assert list(W.columns) == ["rid", "album_id", "band_id", "title", "artist", "art_id", "track_id", "src"], list(W.columns)
W = W.sort_values(["album_id", "src"]).reset_index(drop=True)
assert W.album_id.tolist() == [100, 100, 101, 102, 103, 104, 106], W          # no track's own row; the private album (101) and the hidden one (102) are there
assert W.title.tolist() == ["Album, renamed", "Album, by its track", "Private", "Hidden", "Wished", "From its own answer", "Named by its track"] and W.rid.tolist() == [2, 1, 1, 1, 3, 4, 1], W   # the later answer for one album and source
assert W.artist.tolist() == ["Artist", "Artist", "B", "B", "C", "D", "Artist"] and W.band_id.tolist() == [7, 7, 8, 8, 9, 12, 7] and W.art_id.tolist() == [59, 65, 57, 58, 60, 61, 63] and W.track_id.tolist() == [5, 32, 7, 8, 10, 11, 30], W
assert W.src.tolist() == ["page", "track", "page", "page", "page", "details", "track"], W    # 020: `track`, an album named by a track bought on its own, its lead track that track
# 020: the singles part. A track with no album, by track: from the pages that list it and from its own answer.
spath = os.path.join(parts, "singles", "c000000.parquet")
S = pd.read_parquet(spath).sort_values("track_id").reset_index(drop=True)
assert list(S.columns) == ["rid", "track_id", "band_id", "title", "artist", "art_id", "src"], list(S.columns)
assert S.to_dict("list") == {"rid": [1, 1, 5], "track_id": [6, 31, 105], "band_id": [7, 7, 12], "title": ["A track", "A private single", "A single"], "artist": ["Artist", "B", "D"], "art_id": [56, 64, 62], "src": ["page", "page", "details"]}, S
flat = [str(v) for v in S.to_numpy().ravel()]
assert not any(v.startswith("http") or v in ("9001", "9002", "9003") for v in flat), flat
flat = [str(v) for v in W.to_numpy().ravel()]
assert not any(v.startswith("http") or v in ("9001", "9002", "9003") for v in flat), flat      # no URL, no fan
# A chunk's files are written whole: a write that dies midway leaves the file that was there.
real = pd.DataFrame.to_parquet
def dies(self, path, *a, **k):
    if os.sep + "words" + os.sep in str(path):
        open(path, "w").write("half a file"); raise OSError("disk")
    return real(self, path, *a, **k)
pd.DataFrame.to_parquet = dies
try:
    build.parse_chunk((src, parts, 0, 999)); raise AssertionError("the write was meant to fail")
except OSError:
    pass
finally:
    pd.DataFrame.to_parquet = real
assert pd.read_parquet(wpath).album_id.sort_values().tolist() == [100, 100, 101, 102, 103, 104, 106]
# A sealed chunk gets its words once: parsed again while the file is missing, and not after.
shutil = __import__("shutil"); shutil.rmtree(parts)
build.parse(src, parts, None, 1)
assert json.load(open(os.path.join(parts, "state.json")))["sealed"] == [0]
os.remove(wpath); build.parse(src, parts, None, 1)
assert pd.read_parquet(wpath).album_id.sort_values().tolist() == [100, 100, 101, 102, 103, 104, 106]
stamp = os.stat(wpath).st_mtime_ns; build.parse(src, parts, None, 1)
assert os.stat(wpath).st_mtime_ns == stamp
# 020: and its singles once: a chunk sealed before that part existed is parsed once more for it.
os.remove(spath); build.parse(src, parts, None, 1)
assert pd.read_parquet(spath).track_id.sort_values().tolist() == [6, 31, 105] and os.stat(wpath).st_mtime_ns != stamp
# The words are a part and never a release's: release() reads its tables by name, and this one is not among them.
assert not any(w in inspect.getsource(f) for w in ("words", "singles") for f in (build.release, build.check_and_stats))
shutil.rmtree(tmp)
print("dataset self-check ok")
