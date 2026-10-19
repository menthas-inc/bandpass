import pickle, sys
sys.path.insert(0, "/work")
G, cs = pickle.load(open("/work/research/r3/fix-012/out/rh_Gcs.pkl", "rb"))
b = G.attrs["band"]
print(b.head(5).tolist(), (b == "").mean(), b.str.startswith("b?").mean(), len(cs), cs[0].fan, cs[0].origin, cs[0].history[:3])
import numpy as np
print(G.Tm.nnz, G.X.nnz, type(G.Tm))
