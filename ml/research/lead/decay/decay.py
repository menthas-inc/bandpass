"""Time decay of a fan's history in the walk (prereg.md, 2026-10-18). Run: ml/bin/py research/lead/decay/decay.py [--quick]"""
import sys, time
from types import SimpleNamespace
import numpy as np, pandas as pd, scipy.sparse as sp
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/data/dataset/v2")
import bench
from lib.baselines import rp3beta

DAY = 86_400_000
HALF = [None, 90, 180, 365, 730]          # None: flat
RANKERS = {"RP3*": (0.5, 0.25), "rp3": (0.5, 0.0)}
QUICK = "--quick" in sys.argv
OUT = "/work/research/lead/decay/out/"
t0 = time.time(); log = lambda *a: print(f"[{time.time() - t0:5.0f}s]", *a, flush=True)


def weights(age_ms, h):
    """0.5^(age/h); flat when h is None. Only relative weights matter: rp3beta row-normalises the history."""
    return np.ones_like(age_ms, np.float32) if h is None else np.power(0.5, np.maximum(age_ms, 0) / (h * DAY)).astype(np.float32)


def run(S, date, tag, chunk=64):
    X, fans, ents = S.matrix()
    G = SimpleNamespace(X=X, pop=np.asarray(X.sum(0)).ravel(), ents=ents)
    col = pd.Index(ents)
    C = S.cases.reset_index(drop=True)
    if QUICK:
        C = C.iloc[:200]
    excl = col.get_indexer(sorted(S.excluded)); excl = excl[excl >= 0]
    rows = []
    for k in range(0, len(C), chunk):
        c = C.iloc[k:k + chunk]
        hi, hj, age = [], [], []
        for i, (f, hist, origin) in enumerate(zip(c.fan, c.history, c.origin)):
            j = col.get_indexer(hist); keep = j >= 0
            hi += [i] * int(keep.sum()); hj += list(j[keep])
            t = date.reindex(pd.MultiIndex.from_arrays([np.full(keep.sum(), f), np.asarray(hist)[keep]])).to_numpy(dtype=float)
            age += list(np.where(np.isnan(t), 0, origin - np.nan_to_num(t)))   # an undated history item counts as new
        hi, hj, age = np.asarray(hi), np.asarray(hj), np.asarray(age)
        selves = c.row.to_numpy()
        for h in HALF:
            H = sp.csr_matrix((weights(age, h), (hi, hj)), shape=(len(c), len(ents)))
            for name, (a, b) in RANKERS.items():
                s = rp3beta(G, H, selves, alpha=a, beta=b)
                s[hi, hj] = -np.inf; s[:, excl] = -np.inf
                top = np.argpartition(-s, 100, axis=1)[:, :100]
                for i, (f, tg, origin) in enumerate(zip(c.fan, c.targets, c.origin)):
                    got = len(set(ents[top[i]]) & set(tg))
                    rows.append((tag, f, origin, name, 0 if h is None else h, got / len(tg), len(c.history.iloc[i])))
        log(tag, f"{min(k + chunk, len(C))}/{len(C)}")
    return pd.DataFrame(rows, columns=["split", "fan", "origin", "ranker", "half", "recall", "hist"])   # half 0: flat


def boot(d: pd.DataFrame, B=2000, seed=0):
    """Mean paired difference with a fan-clustered bootstrap (a fan may have several TC carts)."""
    g = d.groupby("fan").diff_.agg(["sum", "count"]); rng = np.random.default_rng(seed)
    idx = rng.integers(0, len(g), (B, len(g)))
    m = g["sum"].to_numpy()[idx].sum(1) / g["count"].to_numpy()[idx].sum(1)
    return d.diff_.mean() * 100, *(np.percentile(m, [2.5, 97.5]) * 100)


if __name__ == "__main__":
    D = bench.load("/work/data/dataset/v2", verify=False)
    E = D.edges("album"); P = E[E.src == "page"]
    date = P.groupby(["fan", "ent"]).t.min()
    pages = P.groupby("fan").size()
    log("edges", len(E), "page edges", len(P))
    parts = [run(D.split("RH", "uniform", "train"), date, "RH-train"), run(D.split("RH", "uniform", "val"), date, "RH-val")]
    for T in bench.TC_CUTOFFS:
        parts.append(run(D.split("TC", "uniform", "train", T=T), date, f"TC-train-{T}"))
        parts.append(run(D.split("TC", "uniform", "val", T=T), date, f"TC-val-{T}"))
    R = pd.concat(parts, ignore_index=True)
    R["deep"] = R.fan.map(pages).fillna(0).to_numpy() > 100      # more than one page of history
    R.to_parquet(OUT + ("quick.parquet" if QUICK else "decay.parquet"))
    tr = R[R.split.str.startswith("TC-train") & (R.ranker == "RP3*")].groupby("half").recall.mean()   # the addendum: TC decides
    best = tr.drop(0).idxmax()
    log("train TC RP3* by half-life:", {k: round(v * 100, 2) for k, v in tr.items()}, "-> chosen", best)
    R["proto"] = np.where(R.split.str.startswith("TC-val"), "TC", np.where(R.split == "RH-val", "RH", "train"))
    for proto in ("RH", "TC"):
        for sub, m in (("all", slice(None)), ("2+ pages", "deep")):
            for name in RANKERS:
                X = R[(R.proto == proto) & (R.ranker == name)]
                if m == "deep":
                    X = X[X.deep]
                W = X.pivot_table(index=["split", "fan", "origin"], columns="half", values="recall").reset_index()
                for h in [x for x in HALF if x is not None]:
                    d = W[["fan"]].assign(diff_=W[h] - W[0])
                    mu, lo, hi = boot(d)
                    print(f"{proto} {sub:8s} {name:4s} h={h:>4}: flat {W[0].mean()*100:.2f} decay {W[h].mean()*100:.2f}  diff {mu:+.2f} [{lo:+.2f}, {hi:+.2f}]  n={len(W)}{'  <- chosen' if h == best else ''}", flush=True)
