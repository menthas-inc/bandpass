"""The power table under the primary interval (evalkit.paired: carts, then targets within a cart). For each unit, target
and metric, the standard error of the paired difference between the fixed best baseline and each fixed competitor is
read off the interval, SE = width / 3.92; MDE = 2.80 SE; carts for delta = n (MDE / delta)^2. Median over the pairs.

    ml/bin/py research/r1/person/power2.py research/r1/person/out/grid-2022-g72 2024-01-01
"""
import sys
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from lib import evalkit as ek

D, SINCE = sys.argv[1], ek.ms(sys.argv[2])
BEST = {"recall@100": {"track": "pop|w=120", "album": "pop|w=60", "band": "rp3|a=0.5,b=0.25", "label": "rp3|a=0.5,b=0.25"},
        "auc": {"track": "pop|w=365", "album": "ctl|own", "band": "rp3|a=0.5,b=0.0", "label": "rp3|a=0.5,b=0.0"}}
COMP = ["pop|w=30", "pop|w=60", "pop|w=120", "pop|w=365", "pop|w=None", "rp3|a=0.5,b=0.0", "rp3|a=0.5,b=0.25", "ctl|own"]
DELTAS = {"recall@100": (1, 2, 5, 10), "auc": (2, 5, 10)}
print(f"carts from {sys.argv[2]}, pre-ship\n")
print("| target | unit | metric | best level | carts | SE (points) | MDE now | n for 1 | n for 2 | n for 5 | n for 10 | carts/yr since 2024 -> years for 5 |\n|---|---|---|---|---|---|---|---|---|---|---|---|")
for target in ("disc", "keep"):
    for unit in ek.UNITS:
        R = pd.read_parquet(f"{D}/{unit}_{target}.parquet")
        R = R[(R.origin >= SINCE) & (R.tag == "pre")]
        by = {n: g for n, g in R.groupby("ranker")}
        for m in ("recall@100", "auc"):
            b = BEST[m][unit]
            ses = []
            for n in COMP:
                if n == b or n not in by:
                    continue
                pt, lo, hi = ek.paired(by[n], by[b], m, boot=1000)
                ses.append((hi - lo) / 3.92)
            se = float(np.median(ses))
            cm = ek.case_metrics(by[b])
            n_c = int(cm[m].notna().sum())
            mde = 2.8 * se * 100
            lvl = 100 * float(np.nanmean(cm[m]))
            cells = [str(int(np.ceil(n_c * (mde / d) ** 2))) if d in DELTAS[m] else "" for d in (1, 2, 5, 10)]
            yrs = n_c * (mde / 5) ** 2 / 6.0  # 17 carts in 2024-01..2026-10 is about 6 a year
            print(f"| {target} | {unit} | {m} | {lvl:.1f} | {n_c} | {100 * se:.2f} | {mde:.1f} | " + " | ".join(cells) + f" | {yrs:.1f} |")
