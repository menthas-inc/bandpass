"""out/bandmap.parquet: album entity -> band (majority of its keys), for post hoc target strata. 0 calls."""
import pickle, sys; sys.path.insert(0, "/work")
import pandas as pd
W = pickle.load(open("/work/research/r3/break-graph/Ws.pkl", "rb"))
m = W.meta[["album", "band"]]
m = m[~m.band.str.startswith("b?")]
b = m.groupby("album").band.agg(lambda s: s.value_counts().index[0])
k = W.meta.band[~W.meta.band.str.startswith("b?")]  # unfolded keys are their own entity
out = pd.concat([b, k[~k.index.isin(b.index)]]).rename("band").rename_axis("ent").reset_index()
out.to_parquet("/work/research/r3/break-graph/out/bandmap.parquet"); print(len(out))
