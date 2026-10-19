"""Critic 2: the stored 5,000-fan rows split by whether the case fan is a row of the graph (the person is not). 0 calls."""
import sys
sys.path.insert(0, "/work/research/r3/embed/rev")
from common import *
C2 = "/work/research/r3/embed/critic2/"
for mode in ("rhc", "rh"):
    ig = pd.read_parquet(C2 + f"{mode}_ingraph.parquet").set_index("fan").in_graph
    CM = cms(pd.read_parquet(RO + f"{mode}_rrf012_5000.parquet"))
    print(f"\n## {mode} 5,000 fans: rrf012_k10_w0.5 - 012f by in-graph")
    for st in ("uniform", "R0", "ooe"):
        for bk in ("val", "train"):
            ff = fans(CM, "012f", st, bk)
            for g in (True, False):
                f2 = [f for f in ff if bool(ig.get(f, False)) == g]
                if len(f2) < 20:
                    print(f"  {st} {bk} in_graph={g} n={len(f2)}"); continue
                print(f"  {st} {bk} in_graph={g} n={len(f2)} 012f {100*CM['012f'].loc[f2,'recall@100'].mean():.2f} d R@100 {fmt(delta(CM,'rrf012_k10_w0.5',CM,'012f',f2))} R@20 {fmt(delta(CM,'rrf012_k10_w0.5',CM,'012f',f2,'recall@20'))}")
