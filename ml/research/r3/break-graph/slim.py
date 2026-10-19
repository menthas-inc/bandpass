"""W.pkl -> Ws.pkl: drop buyer-list edges of items the person never had (as_of and admissible never read them). 0 calls."""
import dataclasses, pickle, sys
sys.path.insert(0, "/work")
W = pickle.load(open("/work/research/r3/break-graph/W.pkl", "rb"))
had = set(W.owned) | set(W.wished)
e = W.edges
keep = (e.src != "list") | e.key.isin(had)
E = e[keep].reset_index(drop=True)
E["key"] = E.key.astype("category")
meta = W.meta[W.meta.index.isin(set(E.key.astype(str)) | had)]
Ws = dataclasses.replace(W, edges=E, meta=meta)
print("edges", len(e), "->", len(E), E.src.value_counts().to_dict(), "meta", len(W.meta), "->", len(meta), "fans p100", len(W.pages100), "person", W.person, "owned", len(W.owned), "min_shared", W.min_shared)
pickle.dump(Ws, open("/work/research/r3/break-graph/Ws.pkl", "wb"))
