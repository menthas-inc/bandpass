"""TC tables (fan x cutoff two-way bootstrap) and Kendall tau between the RH and TC orders of the common rankers.
0 calls.  ml/bin/py research/r3/embed/tc_analyse.py  -> out/tables_tc.md"""
import glob, pickle, sys
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from scipy.stats import kendalltau
from lib import evalkit as ek
O = "/work/research/r3/embed/out/"
TC = pd.concat([pd.read_parquet(p) for p in sorted(glob.glob(O + "tc_17*.parquet"))])
ST = pickle.load(open(O + "split_rh.pkl", "rb"))["strata"]
REF = "rp3_b0.25"
names = sorted(TC.ranker.unique())
cm = {n: ek.case_metrics(g) for n, g in TC.groupby("ranker")}
# case_metrics groups by (fan, origin): origin is the cart start; carry the cutoff by joining on the rows
key = TC[TC.ranker == REF].groupby(["fan", "origin"])["T"].first()
for n in names:
    cm[n] = cm[n].set_index(["fan", "origin"]).join(key).reset_index()


def twoway(d, fans, Ts, B=1000, seed=0):
    rnd = np.random.default_rng(seed); uf, fi = np.unique(fans, return_inverse=True); ut, ti = np.unique(Ts, return_inverse=True)
    out = []
    for _ in range(B):
        wf = np.bincount(rnd.integers(0, len(uf), len(uf)), minlength=len(uf)); wt = np.bincount(rnd.integers(0, len(ut), len(ut)), minlength=len(ut))
        w = wf[fi] * wt[ti]
        out.append((w * d).sum() / max(w.sum(), 1))
    return np.quantile(out, [.025, .975])


lines = ["# TC (carts in [T, T + 30 d), strict as-of), six cutoffs, val + train fans\n"]
order_tc = {}
for st in ("uniform", "R0", "ooe"):
    base = cm[REF]; m = base.fan.map(lambda f: any(s == st for s, _ in ST.get(int(f), [])))
    b = base[m]
    lines.append(f"\n## {st}: {len(b)} carts, {b.fan.nunique()} fans\n\n| Ranker | R@100 | R@20 | ceiling | R@100 - {REF} (two-way) | R@20 - {REF} |\n| --- | --- | --- | --- | --- | --- |")
    order_tc[st] = {}
    for n in names:
        x = cm[n][m.values]
        assert (x.fan.values == b.fan.values).all()
        d = (x["recall@100"] - b["recall@100"]).values; d20 = (x["recall@20"] - b["recall@20"]).values
        lo, hi = twoway(d, b.fan.values, b["T"].values); lo2, hi2 = twoway(d20, b.fan.values, b["T"].values)
        order_tc[st][n] = x["recall@100"].mean()
        lines.append(f"| {n} | {100 * x['recall@100'].mean():.2f} | {100 * x['recall@20'].mean():.2f} | {100 * x['ceiling'].mean():.1f} | "
                     + ("" if n == REF else f"{100 * d.mean():+.2f} [{100 * lo:+.2f}, {100 * hi:+.2f}]") + " | " + ("" if n == REF else f"{100 * d20.mean():+.2f} [{100 * lo2:+.2f}, {100 * hi2:+.2f}]") + " |")
# RH orders of the same rankers (val + train), names mapped
RHmap = {"pop60m": "pop60m", "rp3_b0.25": "rp3_b0.25", "rp3_b0.5": "rp3_b0.5", "ials": "ials_d256_a0.01_l0.01_e16", "ials_pop0.1": "ials_d256_a0.01_l0.01_e16_pop0.1",
         "blend_rrf": "blend_rrf", "blend_z0.25": "blend_z0.25"}
B = pd.read_parquet(O + "rh_base.parquet")
F = pd.concat([pd.read_parquet(p) for p in glob.glob(O + "rh_k10_final_ials_d256*_*.parquet")])
R = pd.concat([B, F])
lines.append("\n## Kendall tau, RH vs TC orders of the seven common rankers (R@100)\n")
for st in ("uniform", "R0", "ooe"):
    rh = {}
    for n, rn in RHmap.items():
        g = R[R.ranker == rn]; c = ek.case_metrics(g)
        c = c[c.fan.map(lambda f: any(s == st for s, _ in ST.get(int(f), [])))]
        rh[n] = c["recall@100"].mean()
    ks = sorted(set(rh) & set(order_tc[st]))
    tau = kendalltau([rh[k] for k in ks], [order_tc[st][k] for k in ks]).statistic
    lines.append(f"- {st}: tau {tau:+.2f}; RH order {sorted(ks, key=lambda k: -rh[k])}; TC order {sorted(ks, key=lambda k: -order_tc[st][k])}")
open(O + "tables_tc.md", "w").write("\n".join(lines) + "\n"); print("\n".join(lines))
