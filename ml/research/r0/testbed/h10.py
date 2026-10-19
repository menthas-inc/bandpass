"""H10 (prereg addendum 4): real labels and bands at T3 = 2026-01-01, every config frozen from T1.

    ml/bin/py research/r0/testbed/h10.py > research/r0/testbed/h10.md
"""
import sys
sys.path.insert(0, "/work")
import pandas as pd
from lib import evalkit as ek

D = "research/r0/testbed/out_T3/"
c = lambda t: f"{100 * t[0]:+.2f} [{100 * t[1]:+.2f}, {100 * t[2]:+.2f}]"
TESTS = {"label (real labels only)": ("label", "rp3|a=0.5,b=0.0", {"recall@20": "pop|w=365", "recall@100": "pop|w=120", "auc": "pop|w=730"}),
         "band": ("band", "rp3|a=0.75,b=0.0", {"recall@20": "pop|w=180", "recall@100": "pop|w=540", "auc": "pop|w=1095"})}
print("| Task | Cases | Targets | co-purchase | R@20 | R@100 | AUC | ceiling |\n|---|---|---|---|---|---|---|---|")
for name, (unit, co, pops) in TESTS.items():
    d = pd.read_parquet(f"{D}fan_{unit}.parquet")
    if unit == "label":
        d = d[d.target.str.startswith("l")]
    x = d[d.ranker == co]
    s = ek.summary(x, 1000)
    print(f"| {name} | {s['cases']} | {s['targets']} | `{co}` | " + " | ".join(f"{c(ek.paired(x, d[d.ranker == p], m))} vs `{p}`" for m, p in pops.items()) + f" | {100 * s['ceiling'][0]:.1f} |")
