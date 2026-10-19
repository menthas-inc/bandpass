"""H5 tables: the gate against the fixed best baseline and against plain recent popularity, by cart period and target.

    ml/bin/py research/r1/person/analyse_gate.py research/r1/person/out/gate-g72
"""
import sys
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from lib import evalkit as ek

D = sys.argv[1]
BEST = {"track": "pop|w=120", "album": "pop|w=60", "band": "rp3|a=0.5,b=0.25", "label": "rp3|a=0.5,b=0.25"}
WIN = {"track": 120, "album": 60, "band": 60, "label": 60}
f = lambda t: f"{100 * t[0]:+.2f} [{100 * t[1]:+.2f}, {100 * t[2]:+.2f}]"
s_ = lambda t: f"{100 * t[0]:.2f} [{100 * t[1]:.2f}, {100 * t[2]:.2f}]"
PER = (("2022-2023 pre (confirmation)", ek.ms("2022-01-01"), ek.ms("2024-01-01"), "pre"),
       ("2024+ pre (where it was found)", ek.ms("2024-01-01"), ek.SHIP, "pre"),
       ("post-ship (one cart)", ek.SHIP, 2**62, "post"))
print("| period | target | unit | carts | gate R@100 | best R@100 | ceiling | gate - best R@100 | gate - best R@20 | gate - best AUC | gate - pop R@100 |\n|---|---|---|---|---|---|---|---|---|---|---|")
for pname, a, b, tag in PER:
    for target in ("keep", "disc"):
        for unit in ek.UNITS:
            R = pd.read_parquet(f"{D}/{unit}_{target}.parquet")
            R = R[(R.origin >= a) & (R.origin < b) & (R.tag == tag)]
            if R.empty:
                continue
            by = {n: g for n, g in R.groupby("ranker")}
            g, bb, pp = by["gate"], by[BEST[unit]], by[f"pop|w={WIN[unit]}"]
            sg, sb = ek.summary(g), ek.summary(bb)
            d = [f(ek.paired(g, bb, m)) for m in ("recall@100", "recall@20", "auc")]
            dp = f(ek.paired(g, pp, "recall@100")) if f"pop|w={WIN[unit]}" != BEST[unit] else "same"
            print(f"| {pname} | {target} | {unit} | {sg['cases']} | {s_(sg['recall@100'])} | {s_(sb['recall@100'])} | {s_(sg['ceiling'])} | {d[0]} | {d[1]} | {d[2]} | {dp} |")
