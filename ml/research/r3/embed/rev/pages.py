"""Page edges (src p100) at album unit, for the extension-scale graphs (prereg A5.2). 0 calls.
    ml/bin/py research/r3/embed/rev/pages.py  -> rev/out/pages.parquet (fan, ent)"""
import pickle, sys
sys.path.insert(0, "/work")
import pandas as pd
from lib import evalkit as ek
O = "/work/research/r3/embed/out/"
W = pickle.load(open(O + "W.pkl", "rb"))
e = W.edges[W.edges.src == "p100"][["fan", "key"]]
to = ek.unit_of(W, "album")
d = pd.DataFrame({"fan": e.fan.astype("int64").values, "ent": e.key.map(to).values}).drop_duplicates()
d.to_parquet("/work/research/r3/embed/rev/out/pages.parquet"); print("page edges", len(d), "fans", d.fan.nunique())
