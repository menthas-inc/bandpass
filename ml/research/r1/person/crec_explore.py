"""Exploratory, NOT pre-registered (read after H6 died): C-rec (owned releases, newest first, top 50 over pop w=60)
against pop w=60 on the spent carts. Cart mean, micro mean, and without single-target carts."""
import sys
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from lib import evalkit as ek
R = pd.read_parquet("research/r1/person/out/h6/g72.parquet")
f = lambda t: f"{100*t[0]:.2f} [{100*t[1]:.2f}, {100*t[2]:.2f}]"
for name, m in (("2024+ pre", (R.tag == "pre") & (R.origin >= ek.ms("2024-01-01"))), ("2022-23 pre", (R.tag == "pre") & (R.origin < ek.ms("2024-01-01")))):
    P = R[m]
    big = P.groupby("origin").target.transform("nunique") > 1
    for lab, Q in (("all carts", P), ("carts with 2+ targets", P[big])):
        a, b = Q[Q.ranker == "c-rec"], Q[Q.ranker == "pop|w=60"]
        micro = lambda x: 100 * (x["rank"].astype(float) < 100).mean()
        print(f"{name}, {lab}: carts {Q.origin.nunique()}; c-rec - pop {f(ek.paired(a, b, 'recall@100'))}; micro c-rec {micro(a):.2f} pop {micro(b):.2f}")
