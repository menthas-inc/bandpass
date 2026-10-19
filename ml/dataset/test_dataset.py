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
print("dataset self-check ok")
