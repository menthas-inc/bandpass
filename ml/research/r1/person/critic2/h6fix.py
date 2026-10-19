"""Critic 2: H6 primary rerun with the candidate filter fixed to 'owned before the origin' (h6.py drops anything owned at
any time, including the cart's own purchases). Everything else as registered."""
import sys
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r1/person")
import os, numpy as np, pandas as pd
import h6
from lib import evalkit as ek
W, to = h6.W, h6.to

def candidates(T, hist, aff, cutoff=None):
    c = {}
    for e, a in aff.items():
        vis = T if cutoff is None else cutoff(e, T)
        for k, r in h6.disco[int(e[1:])].items():
            if T - h6.WIN <= r < vis and not (k in W.owned and W.owned[k] < T):
                x = to(k)
                if x in hist:
                    continue
                pa, pr = c.get(x, (0.0, 0))
                c[x] = (max(pa, a), max(pr, r))
    return c

h6.candidates = candidates
h6.OUT = "research/r1/person/critic2/out"; os.makedirs(h6.OUT, exist_ok=True)
o24 = [o for o in h6.cart_origins(W.owned, "2024-01-01")]
R = h6.run(o24, tag="g72-fixed")
P = R[R.tag == "pre"]
by = {n: g for n, g in P.groupby("ranker")}
f = lambda t: f"{100 * t[0]:.2f} [{100 * t[1]:.2f}, {100 * t[2]:.2f}]"
for n in ("pop|w=60", "c-rec", "c-rand|s=0"):
    print("h6 -", n, f(ek.paired(by["h6"], by[n], "recall@100", boot=2000)))
print("h6", f(ek.summary(by["h6"], boot=1000)["recall@100"]), "pop", f(ek.summary(by["pop|w=60"], boot=1000)["recall@100"]))
I = pd.read_csv(f"{h6.OUT}/g72-fixed-info.csv"); I = I[I.tag == "pre"]
print("ceil win cart-mean", round(100 * I.ceil_win.mean(), 1), "micro", round(100 * (I.ceil_win * I.targets).sum() / I.targets.sum(), 1))
