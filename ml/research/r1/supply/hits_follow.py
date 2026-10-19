import sys; sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r1/supply")
import numpy as np, pandas as pd
from supply import world, person_meta, discographies, Supply
from follows import followed
W = world(); pb, pl = person_meta(W); fol = followed(W)
S = Supply(W, discographies(sys.argv[1]), pb, pl)
R = pd.read_parquet("/work/research/r1/supply/rows_album.parquet")
pre = R[R.tag == "pre"]
for n in ("S-mix", "pop|w=60"):
    h = pre[(pre.ranker == n) & (pre["rank"].astype(float) < 100)]
    f = []
    for t, o in zip(h.target, h.origin):
        srcs = S.ent_src.get(t, set()) | {int(b[1:]) for b in [S.album_band.get(t, "")] if b[1:].isdigit()}
        f.append(any(fol.get(b, 9e18) < o for b in srcs))
    print(n, "hits", len(h), "from a band/label followed before T", int(np.sum(f)))
