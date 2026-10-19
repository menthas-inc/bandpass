"""Prereg addendum 2, A7 (descriptive): why the RH and TC orders of the rankers diverge, and why pop60m leads val R0
under TC. From the stored D1 rows (score.py, ease, blend) and r4.py's kind tables. 0 calls.
    ml/bin/py research/r3/fix-012/a7.py   -> out/tables_a7.md"""
import glob, os, pickle, sys
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from scipy.stats import kendalltau
from lib import evalkit as ek

D = "/work/research/r3/fix-012/out/"
L = []
say = lambda *a: (print(*a, flush=True), L.append(" ".join(str(x) for x in a)))
S = pd.read_parquet(D + "strata.parquet")
RK = ["012f", "012bug", "ease1000", "pop60m", "blend"] + [f"rp3b{b}" for b in (0.0, 0.1, 0.2, 0.25, 0.3, 0.4, 0.5)]


def rows(mode):
    if mode == "tc":
        ps = [p for p in glob.glob(D + "tc_*.parquet") if not p.endswith("_w.pkl") and "_ease3" not in p and "_ease300" not in p]
    else:
        ps = [D + f"{mode}{x}.parquet" for x in ("", "_ease", "_blend")]
    R = pd.concat([pd.read_parquet(p) for p in ps if os.path.exists(p)])
    return R[R.ranker.isin(RK)]


R = {m: rows(m) for m in ("rh", "rhc", "tc")}
pops = {"train uniform": ("train", "uniform"), "val uniform": ("val", "uniform"), "val R0": ("val", "R0"), "val ooe": ("val", "ooe")}
say("# A7. RH / TC divergence\n")
lev = {}
for pn, (b, st) in pops.items():
    f = set(S[(S.bucket == b) & (S.stratum == st)].fan)
    for m, X in R.items():
        X = X[X.fan.isin(f) & ((X.ranker != "blend") | (st == "uniform"))]  # blend was scored on uniform fans only
        lev[(pn, m)] = {n: 100 * ek.case_metrics(g)["recall@100"].mean() for n, g in X.groupby("ranker")}
for pn in pops:
    T = pd.DataFrame({m: lev[(pn, m)] for m in R}).dropna()
    rk = T.rank(ascending=False).astype(int)
    say(f"\n## {pn}: R@100 and rank by protocol ({len(T)} rankers)\n")
    say(pd.concat([T.round(2), rk.add_suffix(" rank")], axis=1).sort_values("rh rank").to_string())
    say("tau RH-TC %+.2f, RHC-TC %+.2f, RH-RHC %+.2f" % (kendalltau(T.rh, T.tc)[0], kendalltau(T.rhc, T.tc)[0], kendalltau(T.rh, T.rhc)[0]))
    mv = (rk.tc - rk.rh).sort_values()
    say("rank change RH -> TC (negative = up):", mv.to_dict())
    nz = [n for n in T.index if not n.startswith("012")]
    say("tau RH-TC without the two 012s %+.2f" % kendalltau(T.rh[nz], T.tc[nz])[0])

# target mix and per-kind hits (train uniform) from r4's kind tables
say("\n## Target mix and hits@100 by kind, train uniform\n")
for m in ("rh", "rhc", "tc"):
    ks = glob.glob(D + (f"r4kind_tc_*.parquet" if m == "tc" else f"r4kind_{m}_p*.parquet"))
    if not ks:
        continue
    K = pd.concat([pd.read_parquet(p) for p in ks])
    K = K[K.fan.isin(set(S[(S.bucket == "train") & (S.stratum == "uniform")].fan))]
    K["kind2"] = np.where(K.kind == "out", "out", np.where(K.age_d <= 60, K.kind + " young", K.kind + " old"))
    X = R[m].merge(K[["fan", "origin", "target", "kind", "kind2"]], on=["fan", "origin", "target"])
    X["h"] = 100.0 * (X["rank"].fillna(np.inf) < 100)
    say(f"- {m}: mix", K.kind2.value_counts(normalize=True).round(3).to_dict())
    say((X.groupby(["ranker", "kind2"]).h.mean().unstack().round(2)).to_string())

# TC by first-edge age for every stratum (R0 included): the first edge of the album in the crawl before T
W = pickle.load(open(D + "W.pkl", "rb")); to = ek.unit_of(W, "album")
E = W.edges[["key", "t"]].copy(); E["ent"] = E.key.map(to); del W
X = R["tc"]
TT = X.groupby(["fan", "origin"]).T.first() if "T" in X else None
out = []
for T, g in X.groupby("T"):
    first = E[E.t < T].groupby("ent").t.min()
    a = (T - g.target.map(first)) / ek.DAY
    out.append(g.assign(age=a.values))
X = pd.concat(out)
X["bin"] = pd.cut(X.age, [-1, 60, 365, 1e6], labels=["<=60d", "60-365d", ">365d"]).astype(str)
X.loc[X.age.isna(), "bin"] = "no edge before T"
X["h"] = 100.0 * (X["rank"].fillna(np.inf) < 100)
say("\n## TC: target age (first crawl edge before T) by stratum, and hits@100 per 100 targets by age\n")
for pn, (b, st) in pops.items():
    f = set(S[(S.bucket == b) & (S.stratum == st)].fan)
    Y = X[X.fan.isin(f) & ((X.ranker != "blend") | (st == "uniform"))]
    say(f"- {pn}: targets {Y[Y.ranker == 'pop60m'].shape[0]}, mix", Y[Y.ranker == "pop60m"].bin.value_counts(normalize=True).round(3).to_dict())
    say(Y[Y.ranker.isin(["pop60m", "rp3b0.1", "ease1000", "012f", "blend"])].groupby(["ranker", "bin"]).h.mean().unstack().round(2).to_string())
open(D + "tables_a7.md", "w").write("\n".join(L) + "\n")
