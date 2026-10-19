"""The reach ceiling on the loader's own graphs (critique 1, minor): share of each split's targets that are entities of
its training graph, v1p, uniform val (the frozen cases) and uniform train. 0 calls."""
import sys; sys.path.insert(0, "/work/dataset")
import numpy as np, bench
D = bench.load("/work/data/dataset/v1p", verify=False)
for b in ("val", "train"):
    for p, T in (("RH", None), ("RHC", None), ("TC", "2026-07-01")):
        s = D.split(p, population="uniform", bucket=b, T=T)
        ents = set(s.train.ent)
        t = [e in ents for ts in s.cases.targets for e in ts]
        print(b, p, T or "", "cases", len(s.cases), "targets", len(t), "reach", round(float(np.mean(t)), 4), flush=True)
        del s
