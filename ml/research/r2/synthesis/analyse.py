"""Synthesis 2 tables for rescore.py: per stratum, 1/pi-weighted per-case means, paired fan-clustered bootstrap (2,000, seed
0) against the best baseline; TC also fan x cutoff (two-way); Kendall tau between the RH and TC orders.
    ml/bin/py research/r2/synthesis/analyse.py        -> out/tables.md"""
import glob, sys
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from scipy.stats import kendalltau
from lib import evalkit as ek

D = "/work/research/r2/synthesis/out/"
BASE = ["pop60m", "pop2", "popall", "rp3", "RP3*", "ease1000", "ease3000"]
ALL = BASE + ["012s", "012s-nofill", "HYB", "mixE", "mixR"]
MET = ["recall@100", "recall@20", "ndcg@20", "ceiling"]
L = []
say = lambda *a: (print(*a), L.append(" ".join(str(x) for x in a)))
S = pd.read_parquet(D + "strata.parquet")


def per_case(R, extra=()):
    out = {}
    for n, g in R.groupby("ranker"):
        c = ek.case_metrics(g).set_index(["fan", "origin"])
        out[n] = c[MET]
    M = pd.concat(out, axis=1)
    return M


def boot(M, w, a, b, metric="recall@100", T=None, n=2000, seed=0):
    """weighted mean of a - b over cases; resample fans (and cutoffs when T is given: two-way pigeonhole)."""
    fans = M.index.get_level_values(0).values
    d = (M[(a, metric)] - M[(b, metric)]).values * 100; wt = np.array([w[f] for f in fans])
    pt = (d * wt).sum() / wt.sum()
    fc, fi = pd.factorize(fans); rng = np.random.default_rng(seed)
    if T is not None:
        tc, ti = pd.factorize(T)
    B = []
    for _ in range(n):
        k = np.bincount(rng.integers(0, len(fi), len(fi)), minlength=len(fi))[fc].astype(float)
        if T is not None:
            k *= np.bincount(rng.integers(0, len(ti), len(ti)), minlength=len(ti))[tc]
        B.append((d * wt * k).sum() / max((wt * k).sum(), 1e-12))
    return pt, np.quantile(B, .025), np.quantile(B, .975)


def table(R, name, two_way=False):
    out = {}
    for st in ("uniform", "R0", "ooe"):
        s = S[S.stratum == st]; w = dict(zip(s.fan, 1 / s.pi))
        Rs = R[R.fan.isin(w)]
        if Rs.empty:
            continue
        M = per_case(Rs).dropna()
        fans = M.index.get_level_values(0).values; wt = np.array([w[f] for f in fans])
        lev = {n: {m: 100 * (M[(n, m)].values * wt).sum() / wt.sum() for m in MET} for n in ALL if (n, "recall@100") in M}
        best = max(BASE, key=lambda n: lev[n]["recall@100"])
        Tcol = None
        if two_way:
            Tcol = Rs.groupby(["fan", "origin"]).T.first().reindex(M.index).values
        say(f"\n### {name}, {st}: {len(set(fans))} fans, {len(M)} cases, ceiling {lev[best]['ceiling']:.1f}%, best baseline {best}")
        say("| ranker | R@100 | R@20 | nDCG@20 | R@100 minus best [fan] |" + (" [fan x cutoff] |" if two_way else ""))
        say("|---|---|---|---|---|" + ("---|" if two_way else ""))
        for n in sorted(lev, key=lambda n: -lev[n]["recall@100"]):
            if n == best:
                dd = "best"; d2 = ""
            else:
                p, lo, hi = boot(M, w, n, best); dd = f"{p:+.2f} [{lo:+.2f}, {hi:+.2f}]"
                d2 = ""
                if two_way:
                    p2, lo2, hi2 = boot(M, w, n, best, T=Tcol); d2 = f" [{lo2:+.2f}, {hi2:+.2f}] |"
            say(f"| {n} | {lev[n]['recall@100']:.2f} | {lev[n]['recall@20']:.2f} | {lev[n]['ndcg@20']:.2f} | {dd} |" + (d2 if two_way else ""))
        for a, b in (("012s-nofill", "012s"), ("pop60m", "012s"), ("pop60m", "012s-nofill"), ("012s-nofill", "RP3*"), ("012s-nofill", "ease1000"), ("rp3", "RP3*"), ("rp3", "pop60m"), ("ease1000", "pop60m"), ("ease1000", "RP3*"), ("HYB", "pop60m"), ("HYB", "RP3*"), ("mixE", "rp3"), ("mixE", "ease3000")):
            parts = []
            for m in ("recall@100", "recall@20", "ndcg@20"):
                p, lo, hi = boot(M, w, a, b, metric=m)
                x = ""
                if two_way:
                    _, lo2, hi2 = boot(M, w, a, b, metric=m, T=Tcol); x = f" two-way [{lo2:+.2f}, {hi2:+.2f}]"
                parts.append(f"{m.replace('recall', 'R')} {p:+.2f} [{lo:+.2f}, {hi:+.2f}]{x}")
            say(f"- {a} - {b}: " + "; ".join(parts))
        out[st] = (M, w, lev)
    return out


RH = pd.read_parquet(D + "rh.parquet")
TCp = sorted(glob.glob(D + "tc_*.parquet"))
say("# Synthesis 2: front-runners under both protocols (rescore.py, pin crawl-20261018T041843, val bucket, 0 calls)")
say("R@ in points; intervals 95%, paired, fans resampled (TC also fans x cutoffs); weights 1/pi per fan.")
say("\n## RH: random 20% holdout, graph as of today with the hidden edges removed (primary)")
rh = table(RH, "RH")
if TCp:
    TC = pd.concat([pd.read_parquet(p) for p in TCp])
    say(f"\n## TC: cart origins at {TC['T'].nunique()} cutoffs, strict as-of graph (confirms)")
    tc = table(TC, "TC", two_way=True)
    # age split in TC: target first seen in G within 60 days before T -> new; earlier -> catalog
    TC["age"] = np.where(TC.first_edge.isna(), "unseen", np.where(TC.first_edge >= TC["T"] - 60 * ek.DAY, "new", "catalog"))
    say("\n## TC by target age (first in-sample edge within 60 days before T = new), micro hits@100 / targets, all strata")
    hit = TC.assign(h=TC["rank"].fillna(np.inf) < 100)
    g = hit.groupby(["ranker", "age"]).h.agg(["sum", "size"]).unstack()
    for n in ALL:
        if n in g.index:
            say(f"- {n}: " + ", ".join(f"{a} {int(g.loc[n, ('sum', a)])}/{int(g.loc[n, ('size', a)])}" for a in ("new", "catalog", "unseen") if ("sum", a) in g.columns))

def tau(A, B, la, lb):
    say(f"\n## Agreement {la} vs {lb}: Kendall tau of the 12 rankers' R@100 orders (bootstrap over fans in both, 300 draws)")
    for st in A:
        if st not in B:
            continue
        a = [A[st][2][n]["recall@100"] for n in ALL]; b = [B[st][2][n]["recall@100"] for n in ALL]
        t0 = kendalltau(a, b)[0]
        Ma, Mb = A[st][0], B[st][0]
        fa = Ma.index.get_level_values(0).values; fb = Mb.index.get_level_values(0).values
        common = np.intersect1d(fa, fb); rng = np.random.default_rng(0); TB = []
        ia_ = pd.Series(np.arange(len(fa))).groupby(fa).apply(list).to_dict(); ib_ = pd.Series(np.arange(len(fb))).groupby(fb).apply(list).to_dict()
        Va = np.stack([Ma[(n, "recall@100")].values for n in ALL], 1); Vb = np.stack([Mb[(n, "recall@100")].values for n in ALL], 1)
        for _ in range(300):
            pick = rng.choice(common, len(common))
            xa = Va[np.concatenate([ia_[f] for f in pick])].mean(0); xb = Vb[np.concatenate([ib_[f] for f in pick])].mean(0)
            TB.append(kendalltau(xa, xb)[0])
        say(f"- {st}: tau {t0:+.2f} [{np.quantile(TB, .025):+.2f}, {np.quantile(TB, .975):+.2f}] over {len(common)} common fans; "
            f"{la} order {', '.join(sorted(ALL, key=lambda n: -A[st][2][n]['recall@100']))}; {lb} order {', '.join(sorted(ALL, key=lambda n: -B[st][2][n]['recall@100']))}")


import os
if os.path.exists(D + "rhc.parquet"):
    say("\n## RHC: the same holdout with whole 72 h carts hidden (post hoc control: no cart sibling in the history)")
    rhc = table(pd.read_parquet(D + "rhc.parquet"), "RHC")
if TCp:
    tau(rh, tc, "RH", "TC")
    if os.path.exists(D + "rhc.parquet"):
        tau(rhc, tc, "RHC", "TC"); tau(rh, rhc, "RH", "RHC")
open(D + "tables.md", "w").write("\n".join(L) + "\n")
