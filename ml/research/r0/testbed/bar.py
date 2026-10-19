"""The bar later rounds must beat: per unit and metric, the best baseline configuration on fan validation (selected by
that metric, every family and the own-items control), with its value on fan validation and on the person's holdout."""
import glob, sys
sys.path.insert(0, "/work")
import pandas as pd
from lib import evalkit as ek
out = sys.argv[1]
print("| Unit | Metric | Best baseline (selected on fan validation) | Fan validation [95%] | Person pre-ship [95%] | Person post-ship |")
print("|---|---|---|---|---|---|")
for u in ek.UNITS:
    fan, per = pd.read_parquet(f"{out}/fan_{u}.parquet"), pd.read_parquet(f"{out}/person_{u}.parquet")
    names = [n for n in fan.ranker.unique() if n.split("|")[0] in ("pop", "rp3", "ease", "012") or n == "ctl|own"]
    cm = {n: ek.case_metrics(fan[fan.ranker == n])[["recall@20", "recall@100", "auc"]].mean() for n in names}
    for m in ("recall@20", "recall@100", "auc"):
        best = max(names, key=lambda n: (cm[n][m], n))
        f = ek.summary(fan[fan.ranker == best], 2000)[m]
        p = ek.summary(per[(per.ranker == best) & (per.tag == "pre")], 2000)[m]
        q = ek.summary(per[(per.ranker == best) & (per.tag == "post")], 2000)[m]
        c = lambda t: f"{100 * t[0]:.2f} [{100 * t[1]:.2f}, {100 * t[2]:.2f}]"
        print(f"| {u} | {m} | {best} | {c(f)} | {c(p)} | {100 * q[0]:.2f} |")
