"""Direction 1's own kill test (not run by the author): Kendall tau between quarterly and cart origins' orderings of the
pop and rp3 configurations (no EASE), pre-ship 2024+, album and track discovery R@100 and AUC; MDE beside it."""
import sys; sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r1/person")
import numpy as np, pandas as pd
from lib import evalkit as ek, baselines as bl
from carts import cart_origins
W = ek.load_world("data/snapshots/crawl-20261017T184704.db")
def cfgs(G, c):
    H = G.hist([c.history]); sv = [-1]; R = {}
    for w in (30, 60, 120, 365, None): R[f"pop|w={w}"] = bl.popularity(G, H, sv, w)
    for a, b in ((0.5, 0.0), (0.5, 0.25), (0.75, 0.0), (1.0, 0.5)): R[f"rp3|a={a},b={b}"] = bl.rp3beta(G, H, sv, a, b)
    R["ctl|own"] = bl.own_items(G, H, sv)
    R["ctl|random"] = ek.random_scores(G, H, sv)
    return R
for unit in ("album", "track"):
    res = {}
    for name, orig in (("q", None), ("c", cart_origins(W.owned, "2024-01-01"))):
        rows = {}
        for G, c in ek.person_cases(W, unit, origins=orig, post_ship=False):
            for k, s in cfgs(G, c).items():
                rows.setdefault(k, []).append(ek.evaluate(G, [c], s))
        res[name] = {k: pd.concat(v) for k, v in rows.items()}
    for m in ("recall@100", "auc"):
        a = {k: ek.summary(v, boot=200)[m][0] for k, v in res["q"].items()}
        b = {k: ek.summary(v, boot=200)[m][0] for k, v in res["c"].items()}
        print(unit, m, "tau", round(ek.kendall(a, b), 3), "| quarterly", {k: round(100*x, 2) for k, x in a.items()}, "| carts", {k: round(100*x, 2) for k, x in b.items()}, flush=True)
    for name in ("q", "c"):
        base = "pop|w=60" if unit == "album" else "pop|w=120"
        cm = {k: ek.case_metrics(v).set_index("origin")["recall@100"] for k, v in res[name].items()}
        sds = [np.std(cm[k] - cm[base], ddof=1) for k in ("pop|w=30", "pop|w=365", "pop|w=None", "rp3|a=0.5,b=0.0", "ctl|own")]
        n = len(cm[base]); sd = np.median(sds)
        print(unit, name, "cases", n, "median sd", round(100*sd, 2), "MDE (cart-level)", round(100*2.8*sd/np.sqrt(n), 2), flush=True)
