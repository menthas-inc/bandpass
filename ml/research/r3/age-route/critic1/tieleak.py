"""Critic 1: does coldmix's top-200 pool filter still let label-dependent rows through (ties)? TC uniform, per part.
Compares targets kept by the pool filter with targets truly in some feature ranker's young_90 top 200 (run.py r_90)."""
import glob, hashlib, sys
import numpy as np, pandas as pd
D = "/work/research/r3/age-route/out/"
SKIP = ("case", "ent", "label", "fan", "origin", "T", "bucket", "cid", "age", "followed", "popall")
S = pd.read_parquet(D + "strata_full.parquet"); uni = set(S[S.stratum == "uniform"].fan)
bk = lambda f: (lambda h: "train" if h < 60 else "val" if h < 80 else "locked")(int(hashlib.md5(f"bandpass-r0-bucket:{int(f)}".encode()).hexdigest(), 16) % 100)
tot = dict(pool_t=0, kept_t=0, kept_nt=0, pool_nt=0, bnd_t=0, bnd_nt=0)
feats_seen = None
for p in sorted(glob.glob(D + "tc_*_pool*.parquet")):
    X = pd.read_parquet(p).drop(columns=["case", "popall"], errors="ignore")
    X = X[X.fan.isin(uni)]
    if not len(X): continue
    cid = pd.factorize(pd.Series(list(zip(X.fan, X.origin))))[0]
    feats = [c for c in X.columns if c not in SKIP]; feats_seen = feats
    keep = np.zeros(len(X), bool); strict = np.zeros(len(X), bool)
    for n in feats:
        v = X[n].where(X[n] > 0)
        r = v.groupby(cid).rank(ascending=False, method="first")
        keep |= (r <= 200).fillna(False).values
        # strict: strictly fewer than 200 pool rows with a higher score AND no tie at the boundary,
        # i.e. min rank (all ties counted above) <= 200 and max rank <= 200
        rmax = v.groupby(cid).rank(ascending=False, method="max")
        strict |= (rmax <= 200).fillna(False).values
    lab = X.label.values
    tot["pool_t"] += int(lab.sum()); tot["pool_nt"] += int((~lab).sum())
    tot["kept_t"] += int((keep & lab).sum()); tot["kept_nt"] += int((keep & ~lab).sum())
    tot["bnd_t"] += int((keep & ~strict & lab).sum()); tot["bnd_nt"] += int((keep & ~strict & ~lab).sum())
    print(p.split("/")[-1], tot, flush=True)
print("features", feats_seen)
print("kept rows that are only in by a tied boundary: targets", tot["bnd_t"], "of kept", tot["kept_t"], "; non-targets", tot["bnd_nt"], "of kept", tot["kept_nt"])
print("target rate in kept rows", tot["kept_t"] / (tot["kept_t"] + tot["kept_nt"]), "; in tied-boundary rows", tot["bnd_t"] / max(1, tot["bnd_t"] + tot["bnd_nt"]))
