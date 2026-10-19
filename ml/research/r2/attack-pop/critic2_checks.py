"""Critic 2: blends against the best single baseline (rp3) and each other, pooled val+train, per-T stability, a
two-way (fan x cutoff) bootstrap, K-ooe on data already held, K-locked power. Reads rows_fan.parquet only.
    ml/bin/py research/r2/attack-pop/critic2_checks.py"""
import csv, sys; sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from lib import evalkit as ek
D = "/work/research/r2/attack-pop/"
R = pd.read_parquet(D + "rows_fan.parquet"); R["hit"] = (R["rank"].fillna(1e9) < 100).astype(float)
assert set(R.bucket) <= {"val", "train"}
C = R.groupby(["stratum", "bucket", "ranker", "fan", "origin"]).agg(r=("hit", "mean"), w=("w", "first")).r.unstack(2).reset_index()
W_ = R.groupby(["fan", "origin"]).w.first()
C["w"] = [W_[(f, o)] for f, o in zip(C.fan, C.origin)]
rng = np.random.default_rng(0)

def boot(df, a, b, by="fan", n=4000):
    d = (df[a] - df[b]) * df.w
    g = pd.DataFrame({"dw": d, "w": df.w, "k": df[by]}).groupby("k").sum()
    x, y = g.dw.values, g.w.values
    I = rng.integers(0, len(x), (n, len(x))); B = x[I].sum(1) / y[I].sum(1) * 100
    p = min(1, 2 * min((B <= 0).mean(), (B >= 0).mean()))
    return f"{x.sum()/y.sum()*100:+.2f} [{np.percentile(B,2.5):+.2f}, {np.percentile(B,97.5):+.2f}] p {p:.3f} n {len(x)}"

def boot2(df, a, b, n=4000):
    """Two-way: resample fans and cutoffs independently (pigeonhole bootstrap)."""
    d = ((df[a] - df[b]) * df.w).values; w = df.w.values
    fu, fi = np.unique(df.fan.values, return_inverse=True); tu, ti = np.unique(df.origin.values, return_inverse=True)
    est = []
    for _ in range(n):
        cf = np.bincount(rng.integers(0, len(fu), len(fu)), minlength=len(fu)); ct = np.bincount(rng.integers(0, len(tu), len(tu)), minlength=len(tu))
        m = cf[fi] * ct[ti]; est.append((d * m).sum() / (w * m).sum() * 100)
    return f"[{np.percentile(est,2.5):+.2f}, {np.percentile(est,97.5):+.2f}]"

PAIRS = [("mix|pop2+ease", "rp3"), ("mix|pop2+ease", "ease"), ("mix|pop2+ease", "pop2"), ("mix|pop2+rp3", "rp3"),
         ("mix|pop2+ease", "mix|pop2+rp3"), ("rp3", "ease")]
for s in ("uniform", "R0", "ooe"):
    for bk in (("val",), ("train",), ("val", "train")):
        df = C[(C.stratum == s) & C.bucket.isin(bk)]
        print(f"\n== {s} {'+'.join(bk)}: cases {len(df)} fans {df.fan.nunique()}")
        for a, b in PAIRS:
            print(f"  {a:14s} - {b:13s} {boot(df, a, b)}" + (f"   two-way {boot2(df, a, b)}" if s == "uniform" else ""))

print("\n== per cutoff, uniform val+train: mixE - ease, mixE - rp3 (case means, points)")
U = C[(C.stratum == "uniform")]
for o, g in U.groupby("origin"):
    print(f"  {pd.Timestamp(o, unit='ms').date()} cases {len(g):4d}  mixE-ease {(g['mix|pop2+ease']-g['ease']).mean()*100:+.2f}  mixE-rp3 {(g['mix|pop2+ease']-g['rp3']).mean()*100:+.2f}  mixR-rp3 {(g['mix|pop2+rp3']-g['rp3']).mean()*100:+.2f}")

# K-locked power: locked uniform fans (ids only, no rows) and the pooled effect's SE scaled to them
ids = [int(r["fan_id"]) for r in csv.DictReader(open("/work/data/holdout/holdout-2026-10-18.csv"))]
nb = pd.Series([ek.bucket(f) for f in ids]).value_counts().to_dict(); print("\nholdout ids by bucket", nb)
from scipy.stats import norm
for a, b in (("mix|pop2+ease", "ease"), ("mix|pop2+ease", "pop2")):
    v = C[(C.stratum == "uniform") & (C.bucket == "val")]; vt = C[(C.stratum == "uniform")]
    def se(df):
        d = ((df[a] - df[b]) * df.w); g = pd.DataFrame({"dw": d, "w": df.w, "k": df.fan}).groupby("k").sum()
        I = rng.integers(0, len(g), (4000, len(g))); return (g.dw.values[I].sum(1) / g.w.values[I].sum(1) * 100).std()
    eff = ((vt[a] - vt[b]).mean()) * 100; s_ = se(v) * np.sqrt(v.fan.nunique() / (v.fan.nunique() * nb.get("locked", 0) / nb["val"]))
    print(f"  K-locked {a} - {b}: pooled effect {eff:+.2f}, locked SE ~{s_:.2f} -> P(lower bound > 0) ~ {norm.sf(1.96 - eff / s_):.2f}")
