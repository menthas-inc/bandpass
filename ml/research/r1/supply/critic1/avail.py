"""Critic 1: were the targets D_T newly reaches (cold at T) on Bandcamp at T? Evidence: any dated buyer before T."""
import sys; sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r1/supply")
import numpy as np, pandas as pd
from lib import evalkit as ek
from supply import world, person_meta, discographies, Supply, D
W = world(); pb, pl = person_meta(W)
S = Supply(W, discographies(sys.argv[1]), pb, pl)
e = W.edges[W.edges.src == "list"]
fb = e.assign(ent=e.key.map(S.to_a)).groupby("ent").t.min().to_dict()
R = pd.read_parquet(D + "rows_album.parquet")
r = R[(R.ranker == "S-mix") & (R.tag == "pre") & R.cold & R.in_D]
gap = np.array([(fb[t] - o) / ek.DAY if t in fb else np.nan for t, o in zip(r.target, r.origin)])
print("newly reached", len(r), "with a list:", int(np.isfinite(gap).sum()), "first buyer before T:", int((gap < 0).sum()),
      "first buyer on/after T:", int((gap >= 0).sum()), "quantiles of first-buyer minus T (days):", np.nanpercentile(gap, [10, 50, 90]).round(0))
