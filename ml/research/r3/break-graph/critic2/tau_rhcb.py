import sys; sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from scipy.stats import kendalltau
from lib import evalkit as ek
O = "/work/research/r3/break-graph/out/"
F = pd.read_parquet(O + "fans.parquet"); uni = set(F[(F.stratum == "uniform") & (F.bucket == "train")].fan)
cm = lambda R: pd.concat({n: ek.case_metrics(g).set_index(["fan", "origin"])[["recall@100", "recall@20"]] * 100 for n, g in R.groupby("ranker")}, axis=1).dropna()
fw = pd.read_parquet(O + "fwd2_train.parquet"); fw = fw[fw.fan.isin(uni)]
for proto in ("rhcb", "rhm", "rh"):
    R = pd.read_parquet(O + f"{proto}_train.parquet"); R = R[R.fan.isin(uni)]
    print(proto, sorted(R.ranker.unique()))
    common = set(R.fan) & set(fw.fan)
    Mh = cm(R[R.fan.isin(common) & R.ranker.isin(["popall", "pop60m", "rp3", "RP3*", "own"])])
    Mf = cm(fw[fw.fan.isin(common) & fw.ranker.isin(["popall_s", "pop60@s", "rp3@s", "RP3*@s", "own", "merge50@s"])])
    pairs = [("pop60m", "pop60@s"), ("rp3", "rp3@s"), ("RP3*", "RP3*@s"), ("own", "own")]
    a = [Mh[(x, "recall@100")].mean() for x, _ in pairs]; b = [Mf[(y, "recall@100")].mean() for _, y in pairs]
    print(proto, len(common), "levels", dict(zip([p[0] for p in pairs], np.round(a, 2))), "fwd", dict(zip([p[1] for p in pairs], np.round(b, 2))), "tau", kendalltau(a, b).statistic)
    fans = Mh.index.get_level_values(0)
    for x, y in (("rp3", "RP3*"), ("rp3", "own"), ("RP3*", "own")):
        d = (Mh[(x, "recall@100")] - Mh[(y, "recall@100")]).groupby(level=0).mean()
        rng = np.random.default_rng(0); B = [d.values[rng.integers(0, len(d), len(d))].mean() for _ in range(2000)]
        print(f"  {proto} {x}-{y} {d.mean():+.2f} [{np.quantile(B,.025):+.2f}, {np.quantile(B,.975):+.2f}]")
Mf = cm(fw[fw.ranker.isin(["rp3@s", "RP3*@s", "own", "merge50@s", "pop7@s"])])
for x, y in (("rp3@s", "RP3*@s"),):
    d = (Mf[(x, "recall@100")] - Mf[(y, "recall@100")]).groupby(level=0).mean()
    rng = np.random.default_rng(0); B = [d.values[rng.integers(0, len(d), len(d))].mean() for _ in range(2000)]
    print(f"  fwd {x}-{y} {d.mean():+.2f} [{np.quantile(B,.025):+.2f}, {np.quantile(B,.975):+.2f}]")
