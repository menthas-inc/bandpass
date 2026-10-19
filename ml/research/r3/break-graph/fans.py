"""out/fans.parquet: fan, stratum, pi, bucket, overlap (the person's items whose buyer lists hold the fan). 0 calls."""
from common import *
W = world(); ST = strata(W)
e = W.edges
ov = e[(e.src == "list") & e.key.isin(set(W.owned))].groupby("fan").key.nunique()
rows = [(f, s, pi, ek.bucket(f), int(ov.get(f, 0))) for f, v in ST.items() for s, pi in v if ek.bucket(f) != "locked"]
pd.DataFrame(rows, columns=["fan", "stratum", "pi", "bucket", "overlap"]).to_parquet(D + "out/fans.parquet")
print(pd.DataFrame(rows, columns=["fan", "stratum", "pi", "bucket", "overlap"]).groupby(["stratum", "bucket"]).overlap.describe())
