"""Addendum 2: every person cell (A, A-int, B, C, F, feed-only, the R30 and N placebo strata) with a two-sided bootstrap
p-value (4,000 resamples over carts, seed 0) and Holm's adjustment over all of them.
    ml/bin/py research/r2/attack-pop/holm.py > out_holm.txt"""
import sys; sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r2/attack-pop")
import numpy as np, pandas as pd
import analyse as A
from lib import evalkit as ek
rng = np.random.default_rng(0)
cells = []

def add(name, d):
    d = np.asarray(d, float); d = d[~np.isnan(d)] * 100
    if len(d) < 2: return
    B = d[rng.integers(0, len(d), (4000, len(d)))].mean(1)
    p = min(1.0, 2 * min((B <= 0).mean(), (B >= 0).mean()))
    cells.append((name, d.mean(), np.percentile(B, 2.5), np.percentile(B, 97.5), len(d), p))

C = pd.read_parquet(A.D + "critic1_rows.parquet")[["origin", "target", "R30", "N", "r_feedonly"]]
XS = ["rp3|a=0.5,b=0", "ease|l=3000", "012", "ctl|own", "pop|w=60"]
for v, tie, metric in (("full", "idx", "hit"), ("full", "seed0", "auc"), ("K", "idx", "hit"), ("K2", "idx", "hit")):
    R = A.load(v, tie).merge(C, on=["origin", "target"], how="left")
    st = A.strata(R) if v == "full" else {"all": R.target == R.target}
    if v == "full" and metric == "hit":
        st.update({"R30": R.R30 == True, "~R30": R.R30 == False, "N": R.N == True, "~N": R.N == False,
                   "E&~R30": (R.E == True) & (R.R30 == False), "U&~R30": (R.E == False) & (R.R30 == False)})
    for k, m in st.items():
        pc = A.per_cart(R, m, metric)
        for x in XS:
            if x in pc:
                add(f"{v} {metric} {k}: pop2 - {x}", pc[A.BASE] - pc[x])
    if v == "full" and metric == "hit":
        for a, b, lab in ((R.E == True, R.E == False, "E-U"), (R.R30 == True, R.R30 == False, "R30-~R30"),
                          (R.N == True, R.N == False, "N-~N"), ((R.E == True) & ~(R.R30 == True), (R.E == False) & ~(R.R30 == True), "E-U within ~R30")):
            pe, pu = A.per_cart(R, a, "hit"), A.per_cart(R, b, "hit")
            for x in XS[:4]:
                add(f"full hit int {lab}: pop2 - {x}", (pe[A.BASE] - pe[x]) - (pu[A.BASE] - pu[x]))
F = A.load("feed", "idx")
pc = A.per_cart(F, F.target == F.target, "hit"); add("F all: pop2 - ctl|feed (as registered)", pc[A.BASE] - pc["ctl|feed"])
P = A.load("full", "idx"); P = P[P.ranker == A.BASE].merge(C, on=["origin", "target"])
P["fo"] = (P.r_feedonly.fillna(1e9) < 100).astype(float)
g = P.groupby("origin")[["hit", "fo"]].mean(); add("F' all: pop2 - feed-only (no pop2 tie-break)", g.hit - g.fo)
for k, m in (("E", P.E == True), ("U", P.E == False)):
    g = P[m].groupby("origin")[["hit", "fo"]].mean(); add(f"F' {k}: pop2 - feed-only", g.hit - g.fo)
T = pd.DataFrame(cells, columns=["cell", "mean", "lo", "hi", "n", "p"]).sort_values("p").reset_index(drop=True)
m = len(T); T["holm"] = np.maximum.accumulate([min(1, (m - i) * p) for i, p in enumerate(T.p)])
pd.set_option("display.width", 200); pd.set_option("display.max_rows", 500); pd.set_option("display.max_colwidth", 70)
print(f"{m} cells; Holm-adjusted p < 0.05: {(T.holm < 0.05).sum()}")
print(T.round(3).to_string())
