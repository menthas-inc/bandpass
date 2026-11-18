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
print("dataset self-check ok")
