"""Critic 2: were R0 / uniform query fans in the ego as of the cutoff, or only by purchases after it? 0 calls."""
import glob, pickle, sys
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r2/pop-ship/r2b")
import numpy as np, pandas as pd
from lib import evalkit as ek
D = "/work/research/r2/pop-ship/out/"
for tag, s, wp in (("", "R0", "/work/research/r2/pop-ship/world.pkl"), ("_20261018T004154", "uniform", D + "world_20261018T004154.pkl")):
    W = pickle.load(open(wp, "rb"))
    V = pd.concat([pd.read_parquet(x) for x in glob.glob(D + f"h4_val{tag}.parquet")])
    V = V[V.ranker == "pop60m"]
    S = pd.read_parquet(D + f"h4_strata{tag}.parquet"); fans = set(S.fan[S.stratum == s]); V = V[V.fan.isin(fans)]
    E = W.edges[W.edges.fan.isin(fans) & W.edges.key.isin(W.owned)]
    cs = V.groupby(["fan", "origin"]).agg(T=("T", "first")).reset_index()
    shared_T = [int(((E.fan == f) & (E.t < T)).sum()) for f, T in zip(cs.fan, cs["T"])]
    shared_all = cs.fan.map(E.groupby("fan").key.nunique()).fillna(0).values
    cs["sT"], cs["sAll"] = shared_T, shared_all
    hit = V.assign(h=V["rank"].astype(float).fillna(np.inf) < 100).groupby(["fan", "origin"]).h.mean().reindex(pd.MultiIndex.from_frame(cs[["fan", "origin"]])).values
    cs["r100"] = hit
    print(f"{s}: {len(cs)} carts; shared with the person, as of T: median {np.median(shared_T):.0f}, <9 for {np.mean(np.array(shared_T) < 9):.0%}; all time median {np.median(shared_all):.0f}")
    print("  pop60m R@100 (unweighted) by as-of overlap: <9", round(100 * cs.r100[cs.sT < 9].mean(), 2), "n", (cs.sT < 9).sum(), "| >=9", round(100 * cs.r100[cs.sT >= 9].mean(), 2), "n", (cs.sT >= 9).sum())
