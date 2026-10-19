"""EASE^R on the cart origins since 2024 (grid-2024-g72), pre-ship, against the fixed best baseline."""
import sys, os
sys.path.insert(0, "/work")
import pandas as pd
from lib import evalkit as ek
D = "research/r1/person/out/grid-2024-g72"
BEST = {"track": "pop|w=120", "album": "pop|w=60", "band": "rp3|a=0.5,b=0.25", "label": "rp3|a=0.5,b=0.25"}
f = lambda t: f"{100 * t[0]:+.2f} [{100 * t[1]:+.2f}, {100 * t[2]:+.2f}]"
for unit in ek.UNITS:
    p = f"{D}/{unit}_disc.parquet"
    if not os.path.exists(p):
        continue
    R = pd.read_parquet(p); R = R[R.tag == "pre"]
    by = {n: g for n, g in R.groupby("ranker")}
    for n in [k for k in by if k.startswith("ease")]:
        s = ek.summary(by[n])
        print(f"| {unit} | {n} | {100 * s['recall@100'][0]:.2f} | {100 * s['auc'][0]:.1f} | {f(ek.paired(by[n], by[BEST[unit]], 'recall@100'))} |")
