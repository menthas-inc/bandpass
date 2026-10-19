"""Addendum 1, F: ctl|feed (followed fans' purchases in the last 90 days, popularity only as tie-break) against pop2."""
import sys; sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r2/attack-pop")
import numpy as np, pandas as pd, scipy.sparse as sp
from lib import evalkit as ek
from world import load, D
from run_lib import pop2
W, fb, rel, prov = load()
rows = []
for G, c in ek.person_cases(W, "album", origins=ek.cart_origins(W, since="2021-01-01"), strict=True, post_ship=False):
    if c.tag != "pre": continue
    fol = np.array([1.0 if 0 < W.follows.get(f, 0) < G.T else 0.0 for f in G.fans])
    Tm = G.Tm.tocoo(); m = (Tm.data >= G.T - 90 * ek.DAY) & (fol[Tm.row] > 0)
    cnt = np.bincount(Tm.col[m], minlength=len(G.ents))
    p = pop2(G)[0]
    s = np.log1p(cnt) + 0.01 * p / max(p.max(), 1e-9)
    for n, sc in (("ctl|feed", s), ("pop2|w=30,g=0.5", p)):
        for ts in (None, 0):
            rows.append(ek.evaluate(G, [c], sc[None, :].astype(np.float32), n, tie_seed=ts).assign(tie="idx" if ts is None else "seed0", followed_in_G=int(fol.sum())))
R = pd.concat(rows); R.to_parquet(D + "rows_feed.parquet"); print("done", R.origin.nunique(), "carts; followed fans in G (median)", R.followed_in_G.median())
