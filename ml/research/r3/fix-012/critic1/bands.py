"""Critic 1: how band strings look in the dumped RH graph (unknown-band placeholders shared or unique?)."""
import pickle, sys; sys.path.insert(0, "/work")
import pandas as pd
G, cs = pickle.load(open("/work/research/r3/fix-012/out/rh_Gcs.pkl", "rb"))
b = pd.Series(G.attrs["band"].values)
print("ents", len(b), "null", b.isna().sum(), "empty", (b == "").sum())
q = b[b.astype(str).str.startswith("b?")]
print("b? count", len(q), "unique", q.nunique(), q.value_counts().head(5).to_dict())
print(b.value_counts().head(8).to_dict())
print(b.sample(8, random_state=0).tolist())
