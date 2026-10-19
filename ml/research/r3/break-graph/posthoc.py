"""Post hoc (not in prereg.md): Delta split by whether the target's band is in the case's history. 0 calls.
    ml/bin/py research/r3/break-graph/posthoc.py fwd|rh|rhc|..."""
import sys
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r3/break-graph")
import numpy as np, pandas as pd
from lib import evalkit as ek
O = "/work/research/r3/break-graph/out/"
mode = sys.argv[1]; bk = sys.argv[2] if len(sys.argv) > 2 else "val"
B = pd.read_parquet(O + "bandmap.parquet").set_index("ent").band.to_dict()
S = pd.read_parquet(O + f"spec_{mode}_{bk}.parquet")
F = pd.read_parquet(O + "fans.parquet"); uni = set(F[(F.stratum == "uniform") & (F.bucket == bk)].fan)
hb = {int(f): {B.get(e) for e in h} - {None} for f, h in zip(S.fan, S.history)}
R = pd.read_parquet(O + f"{mode}_{bk}.parquet"); R = R[R.fan.isin(uni) & (R.ranker != "easeK")]
R["rep"] = [B.get(t) in hb.get(int(f), set()) for f, t in zip(R.fan, R.target)]
graphs = {"fwd": ["rp3@today", "RP3*@today", "rp3@asof", "RP3*@asof", "own"]}.get(mode, ["rp3", "RP3*", "easeK", "012n", "own"])
pops = ["pop60s", "popall_s"] if mode == "fwd" else ["pop60m", "pop2", "popall"]


def cm(R):
    return pd.concat({n: ek.case_metrics(g).set_index(["fan", "origin"])[["recall@100", "recall@20"]] * 100 for n, g in R.groupby("ranker")}, axis=1).dropna()


def boot(M, a, b, metric="recall@100"):
    fans = M.index.get_level_values(0).values; d = (M[(a, metric)] - M[(b, metric)]).values
    fc, fi = pd.factorize(fans); rng = np.random.default_rng(0); cnt = np.bincount(fc); s = np.bincount(fc, d)
    Bs = [(k * s).sum() / (k * cnt).sum() for k in (np.bincount(rng.integers(0, len(fi), len(fi)), minlength=len(fi)) for _ in range(2000))]
    return f"{d.mean():+.2f} [{np.quantile(Bs, .025):+.2f}, {np.quantile(Bs, .975):+.2f}]"


nr = R.ranker.nunique()
print(f"{mode} uniform {bk}: targets {len(R) // nr}, band in history {R.rep.mean():.1%}")
for name, sel in (("band in history", R.rep), ("band new to the fan", ~R.rep)):
    M = cm(R[sel]); bp = max(pops, key=lambda p: M[(p, "recall@100")].mean())
    lev = ", ".join(f"{n} {M[(n, 'recall@100')].mean():.2f}" for n in graphs + pops if (n, "recall@100") in M)
    print(f"\n{name}: {sel.sum() // nr} targets, {len(M)} cases; R@100 {lev}; best pop {bp}")
    for g in graphs:
        if (g, "recall@100") in M:
            print(f"- {g} - {bp}: R@100 {boot(M, g, bp)}; R@20 {boot(M, g, bp, 'recall@20')}")
    if mode == "fwd":
        print(f"- own - rp3@asof: R@100 {boot(M, 'own', 'rp3@asof')}")
        for g in ("rp3", "RP3*"):
            print(f"- leak {g}@today - {g}@asof: R@100 {boot(M, g + '@today', g + '@asof')}")

if mode == "fwd":  # band-new targets by age: first page edge anywhere within 60 days before the cart (new) or earlier
    fs = pd.read_parquet(O + "firstseen.parquet").set_index("ent")["first"].to_dict()
    st = dict(zip(S.fan.astype(int), S.start))
    R["new"] = [fs.get(t, np.inf) >= st[int(f)] - 60 * 86_400_000 for f, t in zip(R.fan, R.target)]
    for name, sel in (("band new, release new (first seen <= 60 d before the cart)", ~R.rep & R.new), ("band new, catalog", ~R.rep & ~R.new)):
        M = cm(R[sel]); bp = max(pops, key=lambda p: M[(p, "recall@100")].mean())
        lev = ", ".join(f"{n} {M[(n, 'recall@100')].mean():.2f}" for n in graphs + pops if (n, "recall@100") in M)
        print(f"\n{name}: {sel.sum() // nr} targets, {len(M)} cases; R@100 {lev}; best pop {bp}")
        for g in ("rp3@asof", "RP3*@asof", "rp3@today"):
            print(f"- {g} - {bp}: R@100 {boot(M, g, bp)}; R@20 {boot(M, g, bp, 'recall@20')}")
