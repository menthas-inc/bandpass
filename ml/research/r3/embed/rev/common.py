"""Shared bits for the revision's analyses: strata, buckets, H7's fans, per-case metrics, paired fan-bootstrap deltas."""
import glob, pickle, sys
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from lib import evalkit as ek
O = "/work/research/r3/embed/out/"; RO = "/work/research/r3/embed/rev/out/"
ST = pickle.load(open(O + "split_rh.pkl", "rb"))["strata"]   # strata are per fan, the same in both splits
H7 = set(pd.read_parquet(O + "rh_trunc.parquet").fan.unique())


def stored(mode):
    """The first report's rows: baselines and the fold-in finals (val + train)."""
    F = [pd.read_parquet(p) for p in glob.glob(O + f"{mode}_k10_final_ials_d256_a0.01_l0.01_e16_fold_*.parquet")]
    return pd.concat([pd.read_parquet(O + f"{mode}_base.parquet")] + F)


def cms(R):
    return {n: ek.case_metrics(g).set_index("fan") for n, g in R.groupby("ranker")}


def fans(CM, ref, stratum, bucket, clean=False):
    f = CM[ref]
    return [x for x in f.index if (bucket == "all" or f.loc[x, "tag"] == bucket) and (stratum == "all" or any(s == stratum for s, _ in ST.get(int(x), [])))
            and not (clean and x in H7)]


def ci(v, B=2000, seed=0):
    v = np.asarray(v, float); rnd = np.random.default_rng(seed); b = v[rnd.integers(0, len(v), (B, len(v)))].mean(1)
    return 100 * v.mean(), 100 * np.quantile(b, .025), 100 * np.quantile(b, .975)


def fmt(t):
    return f"{t[0]:+.2f} [{t[1]:+.2f}, {t[2]:+.2f}]"


def delta(CMa, a, CMb, b, ff, m="recall@100"):
    return ci((CMa[a].loc[ff, m].values - CMb[b].loc[ff, m].values))


POPS = [("uniform", "val", False), ("uniform", "train", False), ("uniform", "train", True), ("R0", "val", False), ("R0", "train", False), ("ooe", "val", False), ("ooe", "train", False)]
lab = lambda st, bk, cl: f"{st} {bk}{' clean' if cl else ''}"
