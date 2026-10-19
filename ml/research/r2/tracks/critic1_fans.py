"""critic-1: fans r* minus featured / position on known-size albums, per cutoff, fan-clustered bootstrap. 0 calls."""
import numpy as np, pandas as pd
F = pd.read_parquet("/work/research/r2/tracks/rows_fans.parquet"); F = F[(F.n >= 2)]
rng = np.random.default_rng(0)
def boot(d, a, b):
    x = ((d["w_" + a] == 0).astype(float) - (d["w_" + b] == 0).astype(float))
    per = x.groupby([d.fan, d.tag]).mean().reset_index(); per.columns = ["fan", "tag", "v"]
    g = per.groupby("fan").v.apply(list).values
    bs = [np.mean(np.concatenate([g[i] for i in rng.integers(0, len(g), len(g))])) for _ in range(1000)]
    return f"{100*per.v.mean():+.1f} [{100*np.quantile(bs,.025):+.1f}, {100*np.quantile(bs,.975):+.1f}]"
for lab, d in (("all", F), ("known size", F[F.n_src != "unknown"])):
    print(lab, "r*-feat", boot(d, "rstar", "feat"), "r*-pos", boot(d, "rstar", "pos"))
    for T in ("T1", "T2", "T3"):
        e = d[d.tag == T]; print("  ", T, "r*-feat", boot(e, "rstar", "feat"), "r*-pos", boot(e, "rstar", "pos"))
