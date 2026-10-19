"""Addendum 2, person (diagnostic): the frozen blend mix|pop2+rp3 (and with `ease`, mix|pop2+ease, addendum 3 K-person) on the 55 pre-ship carts since 2021, strict, R@100.
    ml/bin/py research/r2/attack-pop/person_mix.py -> rows_mix.parquet"""
import sys; sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r1/supply"); sys.path.insert(0, "/work/research/r2/attack-pop")
import numpy as np, pandas as pd
from lib import evalkit as ek, baselines as bl
import supply as SU
from world import load, D
from run_lib import pop2, ease32
W, fb, rel, prov = load()
org = ek.cart_origins(W, since="2021-01-01"); rows = []
for i, o in enumerate(org):
    if o >= ek.SHIP: continue
    cs = ek.person_cases(W, "album", origins=org[i:i + 2], strict=True, post_ship=False)[:1]
    if not cs: continue
    G, c = cs[0]
    if c.origin != G.T or c.tag != "pre": continue
    H = G.hist([c.history]); p = pop2(G)[0]; r = np.asarray(bl.rp3beta(G, H, [-1], 0.5, 0.0))[0]
    mask = set(H[0].indices)
    mx = SU.merge([SU.order(p), SU.order(r)], mask, len(G.ents))
    ea = ease32(G, H, 3000)[0] if "ease" in sys.argv else None
    out = [("pop2|w=30,g=0.5", p), ("rp3|a=0.5,b=0", r), ("mix|pop2+rp3", mx)]
    if ea is not None:
        out += [("ease|l=3000", ea), ("mix|pop2+ease", SU.merge([SU.order(p), SU.order(ea)], mask, len(G.ents)))]
    for n, s in out:
        rows.append(ek.evaluate(G, [c], np.asarray(s, np.float32)[None, :], n))
    print(pd.Timestamp(o, unit="ms").date(), flush=True)
R = pd.concat(rows); R.to_parquet(D + ("rows_mix2.parquet" if "ease" in sys.argv else "rows_mix.parquet"))
R["hit"] = (R["rank"].fillna(1e9) < 100).astype(float)
pc = R.groupby(["ranker", "origin"]).hit.mean().unstack(0) * 100
rng = np.random.default_rng(0)
for a, b in [(a, b) for a, b in (("mix|pop2+rp3", "pop2|w=30,g=0.5"), ("mix|pop2+rp3", "rp3|a=0.5,b=0"), ("mix|pop2+ease", "pop2|w=30,g=0.5"), ("mix|pop2+ease", "ease|l=3000")) if a in pc]:
    d = (pc[a] - pc[b]).values; B = d[rng.integers(0, len(d), (4000, len(d)))].mean(1)
    print(f"{a} - {b}: {d.mean():+.2f} [{np.percentile(B, 2.5):+.2f}, {np.percentile(B, 97.5):+.2f}] carts {len(d)}  micro",
          R[R.ranker == a].hit.sum(), "vs", R[R.ranker == b].hit.sum(), "of", (R.ranker == a).sum())
