"""Critic 1: newband.py's known/new split on out-of-graph targets (band None) and out-of-graph history (band None)."""
import pickle, sys; sys.path.insert(0, "/work")
import pandas as pd
D = "/work/research/r3/fix-012/out/"
S = pd.read_parquet(D + "strata.parquet"); tr = set(S[(S.bucket == "train") & (S.stratum == "uniform")].fan)
for mode in ("rh", "rhc"):
    G, cs = pickle.load(open(D + f"{mode}_Gcs.pkl", "rb"))
    band = dict(zip(G.ents, G.attrs["band"].values))
    n = kn = out = out_known = hnone = 0
    for c in cs:
        if c.fan not in tr: continue
        hb = {band.get(e) for e in c.history}; hnone += None in hb
        for t in c.targets:
            n += 1; b = band.get(t); k = b in hb; kn += k
            if t not in G.ent_index: out += 1; out_known += k
    print(mode, "targets", n, "known share %.3f" % (kn / n), "out-of-graph %.3f" % (out / n), "out-of-graph labelled known %.3f of all" % (out_known / n), "cases with None in history bands", hnone)
