"""Age at T of the targets D_T newly reaches (not in G): catalogue vs new releases."""
import sys; sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r1/supply")
import numpy as np, pandas as pd
from lib import evalkit as ek
from supply import world, person_meta, discographies, Supply, D
W = world(); pb, pl = person_meta(W)
S = Supply(W, discographies(sys.argv[1]), pb, pl)
R = pd.read_parquet(D + "rows_album.parquet")
r = R[(R.ranker == "S-mix") & (R.tag == "pre") & R.cold & R.in_D]
age = (r.origin.values - np.array([S.ent[t][2] for t in r.target])) / ek.DAY
print("newly reached pre-ship targets", len(r), "age at T (days) quantiles", np.percentile(age, [10, 25, 50, 75, 90]).round(0),
      "share < 1y", (age < 365).mean().round(2), "> 5y", (age > 5 * 365).mean().round(2))
