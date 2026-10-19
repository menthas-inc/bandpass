"""Analysis helpers for run.py's rows: per-case slice recall, routed lists, paired bootstrap (fan; fan x cutoff)."""
import glob
import numpy as np, pandas as pd

D = "/work/research/r3/age-route/out/"
BS = (14, 30, 60, 90)
QS = (0, 5, 10, 20, 30, 50)


def load(mode, sfx=""):
    if mode == "tc":
        ps = [p for p in sorted(glob.glob(D + "tc_*.parquet")) if "_pool" not in p and "_test" not in p]
        R = pd.concat([pd.read_parquet(p) for p in ps], ignore_index=True)
    else:
        R = pd.read_parquet(D + f"{mode}{sfx}.parquet")
    S = pd.read_parquet(D + "strata_full.parquet")
    return R, S


def wide(R):
    """(case, target) x ranker rank arrays: dict col -> DataFrame [case rows aligned]."""
    R = R.sort_values(["ranker", "fan", "origin", "target"], kind="stable")
    names = list(R.ranker.unique())
    n0 = R[R.ranker == names[0]]
    key = n0[["fan", "origin", "target", "age", "T"]].reset_index(drop=True)
    cols = {}
    for c in ["r_all"] + [f"r_{B}" for B in BS]:
        cols[c] = pd.DataFrame({n: R.loc[R.ranker == n, c].values for n in names})
    return key, cols, names


def case_index(key):
    codes, uniq = pd.factorize(pd.Series(list(zip(key.fan, key.origin))))
    fans = np.array([u[0] for u in uniq]); Ts = key.groupby(codes)["T"].first().values
    return codes, fans, Ts


def per_case(hit, mask, codes, n):
    """per-case mean of hit over targets where mask; nan where the case has none."""
    num = np.bincount(codes, np.where(mask, hit, 0).astype(float), n)
    den = np.bincount(codes, mask.astype(float), n)
    with np.errstate(invalid="ignore", divide="ignore"):
        return np.where(den > 0, num / den, np.nan)


def slice_mask(key, B, which):
    a = key.age.values
    if which == "all":
        return np.ones(len(a), bool)
    if which == "young":
        return np.isfinite(a) & (a <= B)
    return np.isfinite(a) & (a > B)


def slice_hits(cols, name, key, B, which, K=100):
    """hit per target for a ranker on a slice list (its own slice ranks); all = the unfiltered list."""
    r = cols["r_all"][name].values if which == "all" else cols[f"r_{B}"][name].values
    return r < K


def routed_hits(cols, key, cold, cat, B, q, K=100):
    """one list of K: the cold model's top young_B entities in q evenly spread slots, the catalog model's top catalog_B in
    the rest (q = 0: the catalog model's catalog_B list alone, i.e. young items never shown)."""
    qk = int(round(q * K / 100))
    y = slice_mask(key, B, "young"); c = slice_mask(key, B, "cat")
    ry = cols[f"r_{B}"][cold].values; rc = cols[f"r_{B}"][cat].values
    return (y & (ry < qk)) | (c & (rc < K - qk))


def boot_diff(va, vb, fans, Ts=None, w=None, n=2000, seed=0):
    """weighted mean of a - b over cases with both defined; fan bootstrap, or fan x cutoff when Ts is given."""
    ok = np.isfinite(va) & np.isfinite(vb)
    d = (va - vb)[ok] * 100; f = fans[ok]; wt = np.ones(ok.sum()) if w is None else w[ok]
    if not ok.any():
        return (np.nan, np.nan, np.nan, 0)
    pt = (d * wt).sum() / wt.sum()
    fc, fi = pd.factorize(f); rng = np.random.default_rng(seed)
    if Ts is not None:
        tc, ti = pd.factorize(Ts[ok])
    B = np.empty(n)
    for i in range(n):
        k = np.bincount(rng.integers(0, len(fi), len(fi)), minlength=len(fi))[fc].astype(float)
        if Ts is not None:
            k = k * np.bincount(rng.integers(0, len(ti), len(ti)), minlength=len(ti))[tc]
        B[i] = (d * wt * k).sum() / max((wt * k).sum(), 1e-12)
    return pt, np.quantile(B, .025), np.quantile(B, .975), int(ok.sum())


def level(v, w=None):
    ok = np.isfinite(v)
    wt = np.ones(ok.sum()) if w is None else w[ok]
    return 100 * (v[ok] * wt).sum() / wt.sum() if ok.any() else np.nan


def fmt(t):
    return f"{t[0]:+.2f} [{t[1]:+.2f}, {t[2]:+.2f}]"
