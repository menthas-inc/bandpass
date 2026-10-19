"""Critic 1: is H4-post's list harm specific to RP3* (beta 0.25)? Same graphs, rp3 at beta 0 and 0.5."""
import sys, glob; sys.path.insert(0, "/work/research/r3/density")
import numpy as np, pandas as pd, dg
W = dg.world(); E, cases, NOW, mine = W["E"], W["cases"], W["NOW"], W["mine"]
R = pd.concat([pd.read_parquet(f) for f in sorted(glob.glob(dg.OUT + "resp-*.parquet"))])
ringL = R[(R.requester == "bg-ring") & (R.endpoint == "collectors")]
lg = pd.read_csv("/work/data/policies/ring/log.csv"); lg = lg[lg.kind == "list"]
rid = dict(zip(ringL.key, ringL.rid)); order = [rid[k] for k in dict.fromkeys(lg.key) if k in rid]
Bfull = E[E.src != "list"]; res = {}
for b in (0, 3000):
    g = dg.graph(pd.concat([Bfull, E[E.rid.isin(set(order[:b]))]]), cases, len(W["ents"]), min_list=10 ** 9)
    excl = mine; out = {0.0: [], 0.5: []}
    for k in range(0, len(cases), 32):
        idx = np.arange(k, min(len(cases), k + 32)); rows = g["case_row"][idx]
        for be in out:
            out[be].append(dg.recall100(g, cases, dg.rp3(g, rows, 0.5, be), idx, excl)[0])
    res[b] = {be: np.concatenate(v) for be, v in out.items()}
for be in (0.0, 0.5):
    print(f"beta {be}: R@100 {res[0][be].mean()*100:.2f} -> {res[3000][be].mean()*100:.2f}; diff {dg.fmt(dg.boot_mean(res[3000][be] - res[0][be]))}")
