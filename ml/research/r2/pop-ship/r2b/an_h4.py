"""Tables for H4 and H5 (prereg addendum 3). ml/bin/py research/r2/pop-ship/r2b/an_h4.py [tag]
Per stratum: 1/pi-weighted per-cart means, fan-clustered paired bootstrap (2,000 draws, seed 0)."""
import pickle, sys
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r2/pop-ship/r2b")
import numpy as np, pandas as pd
from lib import evalkit as ek
import extra
tag = sys.argv[1] if len(sys.argv) > 1 else ""
D = "/work/research/r2/pop-ship/out/"
import glob
V = pd.concat([pd.read_parquet(x) for x in sorted(glob.glob(D + f"h4_val{tag}.parquet*") + glob.glob(D + f"h4_val{tag}_ease.parquet*"))])
V = V.drop_duplicates(["ranker", "fan", "origin", "target"])
print("cutoffs per ranker:", V.groupby("ranker")["T"].nunique().to_dict())
S = pd.read_parquet(D + f"h4_strata{tag}.parquet")
W = pickle.load(open("/work/research/r2/pop-ship/world.pkl" if not tag else D + f"world{tag}.pkl", "rb"))


def cm(rows, metric="recall@100"):
    """per case (fan, origin) -> metric, for every ranker"""
    out = {}
    for n, g in rows.groupby("ranker"):
        c = ek.case_metrics(g)
        out[n] = c.set_index(["fan", "origin"])[metric]
    return pd.DataFrame(out)


def wboot(M, w, cols, boot=2000, seed=0):
    """M: case x ranker (index fan, origin); w: fan -> weight. Returns point and draws of the weighted per-case mean."""
    fans = M.index.get_level_values(0)
    f_codes, f_ids = pd.factorize(fans)
    ww = np.array([w[f] for f in f_ids])
    Sm = np.stack([np.bincount(f_codes, M[c].values, len(f_ids)) for c in cols], 1)
    n = np.bincount(f_codes, minlength=len(f_ids)).astype(float)
    pt = (ww[:, None] * Sm).sum(0) / (ww * n).sum()
    rnd = np.random.default_rng(seed)
    B = np.empty((boot, len(cols)))
    for b in range(boot):
        k = np.bincount(rnd.integers(0, len(f_ids), len(f_ids)), minlength=len(f_ids)) * ww
        B[b] = (k[:, None] * Sm).sum(0) / (k * n).sum()
    return pt, B


f = lambda p, B, i, j=None: (f"{100*(p[i]-p[j]):+.2f} [{100*np.quantile(B[:,i]-B[:,j],.025):+.2f}, {100*np.quantile(B[:,i]-B[:,j],.975):+.2f}]" if j is not None
                              else f"{100*p[i]:.2f} [{100*np.quantile(B[:,i],.025):.2f}, {100*np.quantile(B[:,i],.975):.2f}]")
# HYB weight: train-bucket carts, pooled, unweighted (prereg)
Tr = pd.read_parquet(D + "h4_train.parquet")
ct = cm(Tr)
wbest = max([c for c in ct.columns if c.startswith("hyb")], key=lambda c: ct[c].mean())
print("train carts", len(ct), "fans", ct.index.get_level_values(0).nunique(), {c: round(100 * ct[c].mean(), 2) for c in ct.columns}, "-> HYB =", wbest)
NAMES = ["pop60m", "rp3", "ease", "012s", "012s-sup", wbest]
M = cm(V)[NAMES].rename(columns={wbest: "HYB"})
CEIL = cm(V, "ceiling")["pop60m"]
cols = list(M.columns)
for s in ["R0", "ooe", "offw", "uniform"]:
    sf = S[S.stratum == s]
    w = dict(zip(sf.fan, 1 / sf.pi))
    Ms = M[M.index.get_level_values(0).isin(w)]
    if Ms.empty:
        print(f"\n## {s}: no cases"); continue
    pt, B = wboot(Ms, w, cols)
    ce = wboot(CEIL[CEIL.index.isin(Ms.index)].to_frame("c"), w, ["c"])
    print(f"\n## {s}: {Ms.index.get_level_values(0).nunique()} fans, {len(Ms)} carts, ceiling {100*ce[0][0]:.1f}")
    print("  R@100:", "; ".join(f"{c} {f(pt, B, i)}" for i, c in enumerate(cols)))
    i0 = cols.index("pop60m")
    for c in ["rp3", "ease", "012s", "012s-sup", "HYB"]:
        print(f"  pop60m - {c:8s} {f(pt, B, i0, cols.index(c))}")
    print(f"  HYB - rp3      {f(pt, B, cols.index('HYB'), cols.index('rp3'))}")
    print(f"  ease - rp3     {f(pt, B, cols.index('ease'), cols.index('rp3'))}")

# H5: new vs catalog targets (first edge anywhere at or after origin - 60 d), R0 stratum and all
to = ek.unit_of(W, "album")
first = W.edges.assign(ent=W.edges.key.map(to)).groupby("ent").t.min()
V = V.assign(new=V.target.map(first).values >= V.origin.values - 60 * ek.DAY)
for s in ["R0", "all"]:
    fs = set(S.fan) if s == "all" else set(S.fan[S.stratum == s])
    v = V[V.fan.isin(fs)]
    if v.empty:
        continue
    print(f"\n## H5 {s}: micro hits@100 new / catalog")
    for n in NAMES:
        r = v[v.ranker == n]; h = r["rank"].astype(float).fillna(np.inf) < 100
        print(f"  {n:10s} new {h[r.new].sum()}/{r.new.sum()}  catalog {h[~r.new].sum()}/{(~r.new).sum()}")
    for part, sel in (("catalog", ~v.new), ("new", v.new)):
        Mc = cm(v[sel])[NAMES].rename(columns={wbest: "HYB"})
        sf = S[S.fan.isin(fs)].drop_duplicates("fan")
        w = dict(zip(sf.fan, 1 / sf.pi)) if s != "all" else {x: 1.0 for x in sf.fan}
        pt, B = wboot(Mc, w, cols)
        print(f"  {part} targets ({len(Mc)} carts): pop60m - rp3 {f(pt, B, 0, 1)}; pop60m - ease {f(pt, B, 0, 2)}; pop60m - HYB {f(pt, B, 0, 5)}; levels " + ", ".join(f"{c} {100*pt[i]:.2f}" for i, c in enumerate(cols)))

# H5: release-day share per (fan, T) on page purchases before T; low tercile = not feed-driven
_, rel = extra.load(W)
P = W.edges[(W.edges.src == "p100") & W.edges.fan.isin(set(S.fan))].copy()
P["rd"] = P.key.map(rel)
P = P.dropna(subset=["rd"])
sh = {}
for T in sorted(V["T"].unique()):
    q = P[P.t < T]
    g = q.assign(early=(q.t - q.rd) < 30 * ek.DAY).groupby("fan").early.agg(["mean", "size"])
    for fan, r in g[g["size"] >= 5].iterrows():
        sh[(fan, T)] = r["mean"]
cT = V.groupby(["fan", "origin"])["T"].first()
share = pd.Series({k: sh.get((k[0], t), np.nan) for k, t in cT.items()})
print(f"\n## H5 release-day share: {share.notna().sum()} of {len(share)} carts with >= 5 dated purchases; terciles", np.round(share.quantile([1/3, 2/3]).values, 3))
lo, hi = share.quantile([1/3, 2/3]).values
for nm, sel in (("low (not feed-driven)", share <= lo), ("mid", (share > lo) & (share <= hi)), ("high", share > hi)):
    Mi = M[M.index.isin(share.index[sel])]
    pt, B = wboot(Mi, {x: 1.0 for x in Mi.index.get_level_values(0)}, cols)
    print(f"  {nm}: {len(Mi)} carts, {Mi.index.get_level_values(0).nunique()} fans; pop60m - rp3 {f(pt, B, 0, 1)}; pop60m - ease {f(pt, B, 0, 2)}; pop60m - HYB {f(pt, B, 0, 5)}; levels " + ", ".join(f"{c} {100*pt[i]:.2f}" for i, c in enumerate(cols)))
