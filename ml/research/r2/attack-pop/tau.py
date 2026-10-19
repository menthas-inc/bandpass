"""Transfer: Kendall tau between the uniform-holdout val ranking of the frozen rankers and the person's (55 carts, R@100,
cart means); plus two-sided bootstrap p for the H3 blends on uniform val and train (fans resampled)."""
import sys; sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r2/attack-pop")
import numpy as np, pandas as pd
from scipy.stats import kendalltau
D = "/work/research/r2/attack-pop/"
P = pd.concat([pd.read_parquet(D + "rows_full.parquet").query("tie == 'idx' and tag == 'pre'"), pd.read_parquet(D + "rows_mix.parquet").query("ranker == 'mix|pop2+rp3'")])
P["hit"] = (P["rank"].fillna(1e9) < 100).astype(float)
pl = P.groupby(["ranker", "origin"]).hit.mean().groupby(level=0).mean() * 100
F = pd.read_parquet(D + "rows_fan.parquet"); F["hit"] = (F["rank"].fillna(1e9) < 100).astype(float)
names = {"pop2|w=30,g=0.5": "pop2", "pop|w=60": "pop|w=60", "rp3|a=0.5,b=0": "rp3", "ease|l=3000": "ease", "mix|pop2+rp3": "mix|pop2+rp3"}
for b in ("val", "train"):
    U = F[(F.stratum == "uniform") & (F.bucket == b)]
    fl = U.groupby(["ranker", "fan", "origin"]).hit.mean().groupby(level=0).mean() * 100
    a = [pl[k] for k in names]; c = [fl[v] for v in names.values()]
    print(b, "person", dict(zip(names.values(), np.round(a, 2))), "fans", dict(zip(names.values(), np.round(c, 2))), "tau %.2f" % kendalltau(a, c)[0])
    cl = U.groupby(["ranker", "fan", "origin"]).hit.mean().unstack(0)
    rng = np.random.default_rng(0)
    for mx, par in (("mix|pop2+ease", "ease"), ("mix|pop2+rp3", "rp3")):
        d = (cl[mx] - cl[par]).groupby(level=0).agg(["sum", "count"])
        I = rng.integers(0, len(d), (4000, len(d))); B = d["sum"].values[I].sum(1) / d["count"].values[I].sum(1)
        print(f"  {b} {mx} - {par}: {d['sum'].sum() / d['count'].sum() * 100:+.2f}  two-sided p {min(1, 2 * min((B <= 0).mean(), (B >= 0).mean())):.4f}")
