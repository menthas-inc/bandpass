"""Critic 2: the replay at level 1,000 must equal the stored strict person album rows (same graph)."""
import sys
sys.path.insert(0, "/work")
import pandas as pd
from lib import evalkit as ek
d = pd.read_parquet("research/r0/testbed/out_strict/person_album.parquet")
d = d[d.tag == "pre"]
for r in ("pop|w=120", "pop|w=365", "rp3|a=0.5,b=0.0"):
    s = ek.summary(d[d.ranker == r], 200)
    print(r, *(f"{m} {100 * s[m][0]:.2f}" for m in ("recall@20", "recall@100", "auc", "ceiling")))
