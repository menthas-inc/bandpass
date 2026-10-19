"""Kendall tau between the RH (and RHC) and TC orders of the parents, the cold components and the ownband route, uniform
val, R@100 on all targets, with a fan bootstrap over fans in both (300 draws). 0 calls."""
import sys
sys.path.insert(0, "/work/research/r3/age-route")
import numpy as np, pandas as pd
from scipy.stats import kendalltau
from lib_an import *
from analyse import Pop
B, q, cold, cat = int(sys.argv[1]), int(sys.argv[2]), sys.argv[3], sys.argv[4]
names = ["pop60m", "pop2", "rp3", "RP3*", "ease1000", "012", "ownband", "coband", "pop30d", "route"]
def vals(P):
    m = P.sel("uniform", "val")
    V = {n: (P.route(cold, cat, B, q) if n == "route" else P.slice(n, B, "all")) for n in names}
    return {n: pd.Series(v[m], index=P.fans[m]).groupby(level=0).mean() for n, v in V.items()}
L = []
TC = vals(Pop("tc"))
for md in sys.argv[5:]:
    O = vals(Pop(md))
    common = sorted(set(TC["rp3"].index) & set(O["rp3"].index))
    a = np.array([[TC[n].reindex(common).values for n in names]])[0]; b = np.array([[O[n].reindex(common).values for n in names]])[0]
    t0 = kendalltau(np.nanmean(a, 1), np.nanmean(b, 1))[0]
    rng = np.random.default_rng(0); TB = []
    for _ in range(300):
        i = rng.integers(0, len(common), len(common))
        TB.append(kendalltau(np.nanmean(a[:, i], 1), np.nanmean(b[:, i], 1))[0])
    order = lambda x: ", ".join(n for _, n in sorted(zip(-np.nanmean(x, 1), names)))
    L.append(f"- {md.upper()} vs TC over {len(common)} common fans: tau {t0:+.2f} [{np.quantile(TB, .025):+.2f}, {np.quantile(TB, .975):+.2f}]; TC order {order(a)}; {md.upper()} order {order(b)}")
    print(L[-1])
open(D + "tau.md", "w").write("\n".join(L) + "\n")
