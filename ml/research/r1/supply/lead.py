"""S4 (prereg): taste-makers who buy first. Fan weights from the dated buyer lists of the person's items before T:
lead(f) = items where f's mod_date precedes the person's purchase; share(f) = items f is listed on (the control).
score(e) = sum over in-graph buyers f of e before T of w_f * 2^(-(T - t_fe)/90d). Album, person, pre and post.

    ml/bin/py research/r1/supply/lead.py
"""
import sys; sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r1/supply")
import numpy as np, pandas as pd, scipy.sparse as sp
from lib import evalkit as ek, baselines as bl
from supply import world, origin_level, D

W = world()
e = W.edges[W.edges.src == "list"]
e = e[e.key.isin(W.owned.keys())]
own_t = e.key.map(W.owned).values
rows = []
for G, c in ek.person_cases(W, "album"):
    T = c.origin
    m = (e.t.values < T) & (own_t < T)
    sub = e[m]
    first = sub.t.values < own_t[m]
    share = sub.fan.value_counts()
    lead = sub.fan[first].value_counts()
    H = G.hist([c.history])
    Tm = G.Tm.tocoo()
    dec = 2 ** (-(T - Tm.data) / (90 * ek.DAY))
    sc = {}
    for name, wmap in (("lead", lead), ("share", share)):
        w = np.array([wmap.get(f, 0) for f in G.fans], np.float64)
        sc[f"S4|{name}"] = np.bincount(Tm.col, w[Tm.row] * dec, len(G.ents))[None, :].astype(np.float32)
        sc[f"S4|{name}-nodecay"] = np.bincount(Tm.col, w[Tm.row], len(G.ents))[None, :].astype(np.float32)
    sc["pop|w=60"] = bl.popularity(G, H, [-1], 60)
    sc["rp3|a=0.5,b=0.0"] = bl.rp3beta(G, H, [-1], 0.5, 0.0)
    for n, s in sc.items():
        rows.append(ek.evaluate(G, [c], s, n))
    print(pd.Timestamp(T, unit="ms").date(), c.tag, "fans", len(G.fans), "with lead>0", int((lead > 0).sum()), "mean share", round(share.mean(), 2), flush=True)
R = pd.concat(rows); R.to_parquet(D + "rows_lead.parquet")
pre = R[R.tag == "pre"]
g = lambda n: pre[pre.ranker == n]
for n in sorted(pre.ranker.unique()):
    s = ek.summary(g(n), 1000)
    print(f"{n:22s} R@20 {100*s['recall@20'][0]:.2f} R@100 {100*s['recall@100'][0]:.2f} AUC {100*s['auc'][0]:.1f} ceiling {100*s['ceiling'][0]:.1f}")
f = lambda t: f"{100*t[0]:+.2f} [{100*t[1]:+.2f}, {100*t[2]:+.2f}]"
for a, b in (("S4|lead", "S4|share"), ("S4|lead", "pop|w=60"), ("S4|share", "pop|w=60"), ("S4|lead", "rp3|a=0.5,b=0.0"), ("S4|lead-nodecay", "S4|share-nodecay")):
    print(f"{a} - {b}: origin-level {f(origin_level(g(a), g(b)))}  evalkit {f(ek.paired(g(a), g(b), 'recall@100'))}")
post = R[R.tag == "post"]
for n in sorted(post.ranker.unique()):
    s = ek.summary(post[post.ranker == n], 200)
    print(f"post {n:22s} R@100 {100*s['recall@100'][0]:.2f}")
