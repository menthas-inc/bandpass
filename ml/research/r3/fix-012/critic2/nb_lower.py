"""Critic 2: unmasked hits@100 on in-graph new-band targets for rankers r4 did not mask (lower bounds on their masked hits)."""
import glob, sys
sys.path.insert(0, "/work")
import pandas as pd
from lib import evalkit as ek
D = "/work/research/r3/fix-012/out/"
S = pd.read_parquet(D + "strata.parquet"); S = S[S.stratum == "uniform"]; BK = dict(zip(S.fan, S.bucket))
KEY = ["fan", "origin", "target"]
for mode, pats, kp in (("tc", ["tc_17*[0-9].parquet", "tc_17*_ease.parquet"], "r4kind_tc_*.parquet"),
                       ("rh", ["rh.parquet", "rh_ease.parquet", "rh_ease300.parquet"], "r4kind_rh_p*.parquet"),
                       ("rhc", ["rhc.parquet", "rhc_ease.parquet"], "r4kind_rhc_p*.parquet")):
    R = pd.concat([pd.read_parquet(p) for pt in pats for p in glob.glob(D + pt)])
    K = pd.concat([pd.read_parquet(p) for p in glob.glob(D + kp)])
    J = K[K.kind == "new"][KEY + (["T"] if mode == "tc" else [])].merge(R, on=KEY + (["T"] if mode == "tc" else []))
    J = J[J.fan.map(BK).isin(["train", "val"])]
    J["hit"] = (J["rank"] <= 100).fillna(False)
    print(mode, J.groupby([J.fan.map(BK), "ranker"]).hit.agg(["mean", "size"]).assign(mean=lambda x: (100 * x["mean"]).round(2)).to_string())
