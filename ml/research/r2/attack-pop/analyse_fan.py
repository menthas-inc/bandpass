"""Addendum 2, H1-H3 on the fan holdout: R@100 per case, pop2 - X and blend - best parent, by stratum and bucket, and by
target stratum (R30, N) with the interaction. Bootstrap over fans (a fan's cases resampled together), 4,000, seed 0;
ooe weighted 1/pi.  ml/bin/py research/r2/attack-pop/analyse_fan.py [parts]"""
import sys, glob; sys.path.insert(0, "/work")
import numpy as np, pandas as pd
D = "/work/research/r2/attack-pop/"
R = pd.concat([pd.read_parquet(p) for p in sorted(glob.glob(D + "fanparts/*.parquet"))]) if "parts" in sys.argv else pd.read_parquet(D + "rows_fan.parquet")
R["hit"] = (R["rank"].fillna(1e9) < 100).astype(float)
RK = ["pop2", "pop|w=60", "rp3", "ease", "mix|pop2+rp3", "mix|pop2+ease", "ctl|random"]
rng = np.random.default_rng(0)

def case_level(m):
    return R[m].groupby(["ranker", "fan", "origin"]).agg(r=("hit", "mean"), w=("w", "first")).r.unstack(0), \
        R[m].groupby(["fan", "origin"]).w.first()

def boot(d, w):
    """d, w: Series indexed (fan, origin). Weighted mean of d; fans resampled."""
    df = pd.DataFrame({"dw": d * w, "w": w}).dropna().groupby(level=0).sum()
    if len(df) < 2: return (np.nan,) * 4
    a, b = df.dw.values, df.w.values
    I = rng.integers(0, len(a), (4000, len(a)))
    B = a[I].sum(1) / b[I].sum(1) * 100
    return a.sum() / b.sum() * 100, np.percentile(B, 2.5), np.percentile(B, 97.5), len(a)

f = lambda t: f"{t[0]:+6.2f} [{t[1]:+6.2f}, {t[2]:+6.2f}] fans {t[3]}" if t[3] == t[3] else "n/a"
print("cases", R.groupby(["stratum", "bucket"]).apply(lambda g: g[["fan", "origin"]].drop_duplicates().shape[0]).to_dict(),
      "T", R.origin.nunique())
for (s, b), _ in R.groupby(["stratum", "bucket"]):
    base = (R.stratum == s) & (R.bucket == b)
    pr = R[base & (R.ranker == "pop2")]
    print(f"\n######## {s} {b}: targets {len(pr)}, reach ceiling {pr.in_universe.mean()*100:.1f}, R30 share {pr.R30.mean()*100:.1f}, N share {pr.N.mean()*100:.1f} (release known {pr.rel_known.mean()*100:.0f}%)")
    for tn, tm in (("all", base), ("R30", base & R.R30), ("~R30", base & ~R.R30), ("N", base & R.N), ("~N", base & ~R.N)):
        pc, w = case_level(tm)
        lv = {n: round(float((pc[n] * w).sum() / w[pc[n].notna()].sum() * 100), 2) for n in RK if n in pc}
        print(f"  [{tn:4s}] level {lv}")
        for x in ("rp3", "ease", "pop|w=60"):
            print(f"         pop2 - {x:9s} {f(boot(pc['pop2'] - pc[x], w))}")
        for mx, par in (("mix|pop2+rp3", "rp3"), ("mix|pop2+ease", "ease")):
            bp = "pop2" if lv["pop2"] >= lv[par] else par
            print(f"         {mx} - best parent ({bp:4s}) {f(boot(pc[mx] - pc[bp], w))}   - other parent {f(boot(pc[mx] - pc[par if bp == 'pop2' else 'pop2'], w))}")
    for sn, sm in (("R30", R.R30), ("N", R.N)):
        pi_, w = case_level(base & sm); po, _ = case_level(base & ~sm)
        for x in ("rp3", "ease"):
            print(f"  int {sn} (in - out) pop2 - {x:5s} {f(boot((pi_['pop2'] - pi_[x]) - (po['pop2'] - po[x]), w))}")
