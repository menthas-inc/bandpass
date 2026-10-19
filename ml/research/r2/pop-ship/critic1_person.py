"""Critic 1: tuned RP3beta (configs from critic1_rp3.py's T1 tuning) and pop60m on the person's 55 pre-ship album carts,
graph universe G, strict. Cart-level bootstrap as analyse.py. 0 calls."""
import pickle, sys
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r2/pop-ship")
import numpy as np, pandas as pd
from lib import evalkit as ek, baselines as bl
import pops
W = pickle.load(open("/work/research/r2/pop-ship/world.pkl", "rb"))
rows = []
for G, cs in ek.person_cases(W, "album", origins=ek.cart_origins(W, "2021-01-01"), strict=True, post_ship=False):
    H = G.hist([cs.history])
    for n, s in (("pop60m", pops.scores("pop60m", W, G, H, [-1])), ("rp3_0.5_0.25", bl.rp3beta(G, H, [-1], 0.5, 0.25)),
                 ("rp3_1.0_0.0", bl.rp3beta(G, H, [-1], 1.0, 0.0)), ("pop_all", bl.popularity(G, H, [-1]))):
        rows.append(ek.evaluate(G, [cs], np.array(s), n))
R = pd.concat(rows); R.to_parquet("/work/research/r2/pop-ship/out/critic1_person.parquet")
by = {n: g for n, g in R.groupby("ranker")}
def cartboot(a, b, metric="recall@100", boot=10000, seed=0):
    d = (ek.case_metrics(a)[metric] - ek.case_metrics(b)[metric]).values
    B = d[np.random.default_rng(seed).integers(0, len(d), (boot, len(d)))].mean(1)
    return d.mean(), np.quantile(B, .025), np.quantile(B, .975)
c = lambda t: f"{100*t[0]:+.2f} [{100*t[1]:+.2f}, {100*t[2]:+.2f}]"
for n, g in by.items():
    print(n, "R@100", round(100 * ek.case_metrics(g)["recall@100"].mean(), 2), "micro", int((g["rank"].astype(float) < 100).sum()))
for o in ("rp3_0.5_0.25", "rp3_1.0_0.0", "pop_all"):
    print("pop60m -", o, c(cartboot(by["pop60m"], by[o])))
