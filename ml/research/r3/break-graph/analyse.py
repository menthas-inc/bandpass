"""break-graph tables (prereg.md): Delta = graph - best pop, paired fan bootstrap (2,000, seed 0). -> out/tables.md"""
import glob, os, sys
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from lib import evalkit as ek

O = "/work/research/r3/break-graph/out/"
F = pd.read_parquet(O + "fans.parquet")
POPS = ["pop60m", "pop2", "popall"]
L = []
say = lambda *a: (print(*a), L.append(" ".join(str(x) for x in a)))


def cm(R, rankers=None):
    """per-case metrics (fan, origin) x (ranker, metric), in points."""
    out = {}
    for n, g in R.groupby("ranker"):
        if rankers is None or n in rankers:
            out[n] = ek.case_metrics(g).set_index(["fan", "origin"])[["recall@100", "recall@20", "ceiling"]] * 100
    return pd.concat(out, axis=1).dropna()


def boot(M, a, b, metric="recall@100", n=2000, seed=0):
    """mean of a - b (b may be a list: the best by level), fans resampled."""
    fans = M.index.get_level_values(0).values
    d = (M[(a, metric)] - M[(b, metric)]).values
    fc, fi = pd.factorize(fans); rng = np.random.default_rng(seed)
    cnt = np.bincount(fc, minlength=len(fi)); s = np.bincount(fc, d, minlength=len(fi))
    B = []
    for _ in range(n):
        k = np.bincount(rng.integers(0, len(fi), len(fi)), minlength=len(fi))
        B.append((k * s).sum() / (k * cnt).sum())
    return d.mean(), np.quantile(B, .025), np.quantile(B, .975), np.array(B)


def best_pop(M, pops=POPS):
    return max([p for p in pops if (p, "recall@100") in M], key=lambda p: M[(p, "recall@100")].mean())


def fmt(x):
    return f"{x[0]:+.2f} [{x[1]:+.2f}, {x[2]:+.2f}]"


def table(R, title, graphs=("rp3", "RP3*", "easeK", "012n", "own", "rp3-shuf"), pops=POPS):
    say(f"\n### {title}: {R.fan.nunique()} fans, {R.groupby(['fan', 'origin']).ngroups} cases, {len(R) // max(R.ranker.nunique(), 1)} targets")
    M = cm(R)
    bp = best_pop(M, pops)
    lev = {n: M[(n, "recall@100")].mean() for n in M.columns.get_level_values(0).unique()}
    say(f"levels R@100: " + ", ".join(f"{n} {v:.2f}" for n, v in sorted(lev.items(), key=lambda x: -x[1])) + f"; ceiling {M[(bp, 'ceiling')].mean():.1f}; best pop {bp}")
    res = {}
    for g in graphs:
        if (g, "recall@100") in M:
            r100 = boot(M, g, bp); r20 = boot(M, g, bp, "recall@20")
            res[g] = r100
            say(f"- {g} - {bp}: R@100 {fmt(r100)}; R@20 {fmt(r20)}")
    return M, bp, res


def strata_rows(R, st, buckets=("val",)):
    f = F[(F.stratum.isin(st if isinstance(st, (list, tuple)) else [st])) & F.bucket.isin(buckets)].fan
    return R[R.fan.isin(set(f))]


say("# break-graph tables (pin crawl-20261018T183556, 0 calls)")
say("Delta = graph ranker - best popularity ranker by level, R@100 in points, 95% paired fan bootstrap.")
RES = {}
for mode in ("rh", "rhb", "rhc", "rhcb"):
    p = O + f"{mode}_val.parquet"
    if not os.path.exists(p):
        continue
    R = pd.read_parquet(p); R = R[R.ranker != "easeK"]  # easeK dropped mid-run (memory): never reported
    say(f"\n## {mode.upper()} (val)")
    for st in ("uniform", "R0", "ooe", "offw"):
        Rs = strata_rows(R, st)
        if len(Rs):
            out = table(Rs, f"{mode.upper()} {st} val")
            if st == "uniform":
                RES[mode] = out
    pt = O + f"{mode}_train.parquet"
    if os.path.exists(pt):
        Rt = pd.read_parquet(pt); Rt = Rt[Rt.ranker != "easeK"]
        table(strata_rows(Rt, "uniform", ("train",)), f"{mode.upper()} uniform train (C)")
        if mode == "rh":
            Rg = pd.concat([strata_rows(R, ["ooe", "offw"]), strata_rows(Rt, ["ooe", "offw"], ("train",))])
            table(Rg, "G: RH ooe + offw, val + train pooled")

# explained share: 1 - Delta(A) / Delta(RH), fans in both, joint resample
if "rh" in RES:
    say("\n## Explained share of the RH Delta (uniform val), joint fan bootstrap")
    M0, bp0, _ = RES["rh"]
    for mode in ("rhb", "rhc", "rhcb"):
        if mode not in RES:
            continue
        M1, bp1, _ = RES[mode]
        for g in ("rp3", "RP3*", "easeK", "012n", "own"):
            if (g, "recall@100") not in M0 or (g, "recall@100") not in M1:
                continue
            d0 = (M0[(g, "recall@100")] - M0[(bp0, "recall@100")]).groupby(level=0).mean()
            d1 = (M1[(g, "recall@100")] - M1[(bp1, "recall@100")]).groupby(level=0).mean()
            fans = d0.index.intersection(d1.index); a, b = d0[fans].values, d1[fans].values
            rng = np.random.default_rng(0); B = []; D = []
            for _ in range(2000):
                k = rng.integers(0, len(fans), len(fans)); B.append(1 - b[k].mean() / a[k].mean()); D.append(a[k].mean() - b[k].mean())
            say(f"- {mode} {g}: Delta RH {a.mean():+.2f}, Delta {mode} {b.mean():+.2f} on {len(fans)} common fans; "
                f"RH - {mode} {a.mean() - b.mean():+.2f} [{np.quantile(D, .025):+.2f}, {np.quantile(D, .975):+.2f}]; explained {1 - b.mean() / a.mean():.0%} [{np.quantile(B, .025):.0%}, {np.quantile(B, .975):.0%}]")

# F: the popular centre, under RH, uniform val
p = O + "rh_val.parquet"
if os.path.exists(p):
    R = strata_rows(pd.read_parquet(p), "uniform"); R = R[R.ranker != "easeK"]
    say("\n## F: RH uniform val by target degree in the RH graph")
    bins = [(-1, 0.5, "0"), (0.5, 4.5, "1-4"), (4.5, 9.5, "5-9"), (0.5, 9.5, "1-9 (kill cell)"), (9.5, 49.5, "10-49"), (49.5, 1e9, "50+")]
    for lo, hi, name in bins:
        Rb = R[(R.tdeg > lo) & (R.tdeg <= hi)]
        if Rb.empty:
            continue
        M = cm(Rb); bp = best_pop(M)
        parts = [f"{g} {fmt(boot(M, g, bp)[:3])}" for g in ("rp3", "RP3*", "easeK", "012n", "own") if (g, "recall@100") in M]
        say(f"- degree {name}: {len(Rb) // R.ranker.nunique()} targets, best pop {bp} {M[(bp, 'recall@100')].mean():.2f}; " + "; ".join(parts))
    say("\n## G: RH uniform val by the fan's overlap with the person")
    for name, sel in (("overlap <= 1", F.overlap <= 1), ("overlap 2+", F.overlap >= 2)):
        f = set(F[sel & (F.stratum == "uniform") & (F.bucket == "val")].fan)
        table(R[R.fan.isin(f)], f"G uniform val, {name}", graphs=("rp3", "RP3*", "easeK", "012n", "own"))

# D: FWD vs FWD-asof
for bkd in ("val", "train"):
  p = O + f"fwd_{bkd}.parquet"
  if os.path.exists(p):
    R = pd.read_parquet(p)
    say(f"\n## D: FWD (today's graph) vs FWD-asof (graph at the cart's month start), uniform {bkd}, same candidates and pops")
    M = cm(R); bp = best_pop(M, ["pop60s", "popall_s"])
    lev = {n: M[(n, "recall@100")].mean() for n in M.columns.get_level_values(0).unique()}
    say(f"{R.fan.nunique()} fans, {len(M)} cases; levels R@100: " + ", ".join(f"{n} {v:.2f}" for n, v in sorted(lev.items(), key=lambda x: -x[1])) + f"; ceiling {M[(bp, 'ceiling')].mean():.1f}; best pop {bp}")
    for g in ("rp3", "RP3*"):
        say(f"- Delta FWD {g}@today - {bp}: R@100 {fmt(boot(M, g + '@today', bp))}; R@20 {fmt(boot(M, g + '@today', bp, 'recall@20'))}")
        say(f"- Delta FWD-asof {g}@asof - {bp}: R@100 {fmt(boot(M, g + '@asof', bp))}; R@20 {fmt(boot(M, g + '@asof', bp, 'recall@20'))}")
        say(f"- leak {g}@today - {g}@asof: R@100 {fmt(boot(M, g + '@today', g + '@asof'))}; R@20 {fmt(boot(M, g + '@today', g + '@asof', 'recall@20'))}")
    say(f"- own - {bp}: R@100 {fmt(boot(M, 'own', bp))}")

# E: KP vs RND
p = O + "sel_val.parquet"
if os.path.exists(p):
    R = strata_rows(pd.read_parquet(p), "uniform")
    say("\n## E: RH uniform val on graphs of known-pi fans (KP) vs a random equal-size subset (RND)")
    Ms = {}
    for gname in ("KP", "RND"):
        Ms[gname] = table(R[R.graph == gname], f"E graph {gname}", graphs=("rp3", "RP3*", "own"))
    a, b = Ms["KP"][0], Ms["RND"][0]
    idx = a.index.intersection(b.index)
    for g in ("rp3", "RP3*"):
        da = (a.loc[idx, (g, "recall@100")] - a.loc[idx, (Ms["KP"][1], "recall@100")]); db = (b.loc[idx, (g, "recall@100")] - b.loc[idx, (Ms["RND"][1], "recall@100")])
        M = pd.DataFrame({("x", "recall@100"): db - da, ("z", "recall@100"): 0.0}, index=idx)
        say(f"- Delta(RND) - Delta(KP), {g}: {fmt(boot(M, 'x', 'z'))} over {len(idx)} cases")

open(O + "tables.md", "w").write("\n".join(L) + "\n")
