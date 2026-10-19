"""D6 analysis: R@100 points lost per 1,000 calls by source (two-level bootstrap: draws, then cases), the page 10-core
edge loss on the same draws, Kendall tau between them, and the kill. 0 calls."""
import json
import numpy as np, pandas as pd
from scipy.stats import kendalltau
O = "/work/research/r3/dataset/out/"
z = np.load(O + "d6_cases.npz"); full = z["full"]
df = pd.read_csv(O + "d6.csv")
core_full = int(df[df.source == "full"].core10_edges.iloc[0])
rng = np.random.default_rng(0); rows = []
for so in [s for s in df.source.unique() if s != "full"]:
    keys = [k for k in z.files if k.startswith(so.replace(":", "__") + "_")]
    L = np.vstack([full - z[k] for k in keys]) * 100            # draws x cases, points lost
    n = L.shape[1]
    bs = [L[rng.integers(0, len(L), len(L))][:, rng.integers(0, n, n)].mean() for _ in range(2000)]
    c = core_full - df[df.source == so].core10_edges.values
    rows.append({"source": so, "draws": len(keys), "r100_loss": L.mean(), "lo": np.percentile(bs, 2.5), "hi": np.percentile(bs, 97.5),
                 "draw_sd": L.mean(1).std(), "core10_loss": c.mean(), "core10_lo": c.min(), "core10_hi": c.max(),
                 "fans_lost": int(df[df.source == "full"].graph_fans.iloc[0] - df[df.source == so].graph_fans.mean())})
R = pd.DataFrame(rows).sort_values("r100_loss", ascending=False)
pd.set_option("display.width", 200); print(R.round(3).to_string(index=False))
tau = kendalltau(R.core10_loss, R.r100_loss)
sep = any(a.lo > b.hi for a in R.itertuples() for b in R.itertuples())
print("Kendall tau(core10 loss, R@100 loss)", round(tau.statistic, 3), "p", round(tau.pvalue, 3), "| two sources separated", sep)
print("KILL direction 2:", not (tau.statistic >= 0.6 and sep))
json.dump({"table": R.to_dict("records"), "tau": tau.statistic, "separated": bool(sep), "kill": bool(not (tau.statistic >= 0.6 and sep))},
          open(O + "d6_summary.json", "w"), indent=1, default=float)
