"""Prereg check: release_date against the first dated buyer (any source, any time) for D_T's entities and its hit targets.
Pre-orders: first buyer > 30 days before release. Backdated: release > 5 years before the first buyer.
    ml/bin/py research/r1/supply/backdate.py <disc_snapshot>"""
import sys; sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r1/supply")
import numpy as np, pandas as pd
from lib import evalkit as ek
from supply import world, person_meta, discographies, Supply, D

W = world(); pband, plabel = person_meta(W)
S = Supply(W, discographies(sys.argv[1]), pband, plabel)
to_a = ek.unit_of(W, "album")
e = W.edges.assign(ent=W.edges.key.map(to_a))
first = e.groupby("ent").t.min()
for k, at in W.owned.items():
    a = to_a(k); first[a] = min(first.get(a, at), at)
rel = pd.Series({k: v[2] for k, v in S.ent.items()})
f = first.reindex(rel.index)
known = f.notna()
gap = (f[known] - rel[known]) / ek.DAY
print(f"discography entities {len(rel)}, with a dated buyer {known.sum()}: pre-order (buyer >30d before release) {100*(gap < -30).mean():.1f}%, "
      f"backdated (release >5y before first buyer) {100*(gap > 5*365).mean():.1f}%, median gap {gap.median():.0f} days")
R = pd.read_parquet(D + "rows_album.parquet")
hits = R[(R.ranker == "S-mix") & (R.tag == "pre") & (R["rank"].astype(float) < 100) & R.in_D]
hg = (first.reindex(hits.target).values - rel.reindex(hits.target).values) / ek.DAY
print(f"S-mix hits in D_T: {len(hits)}; release before origin by median {np.median((hits.origin.values - rel.reindex(hits.target).values) / ek.DAY):.0f} days; "
      f"backdated among them {np.sum(hg > 5*365)}")
