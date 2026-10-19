"""Why v2's RH targets differ from the harness's: pool differences per fan, and v2 with the export's owned set."""
import pickle, sys, gc
sys.path.insert(0, "/work/dataset")
import numpy as np, pandas as pd, bench
O = "/work/research/r3/dataset/out/"
hc = {c[0]: c for c in pickle.load(open(O + "harness_cases.pkl", "rb"))["RH"][3]}
fans_, OWNED, WISHED = pickle.load(open(O + "harness_aux.pkl", "rb"))
D = bench.load("/work/data/dataset/v2", verify=False)
owned, wished, mine = D.mine()
print("v2 owned", len(owned), "export owned", len(OWNED), "v2 wished", len(wished), "export wished", len(WISHED))
print("v2 mine", len(mine))
s = D.split("RH"); L = {r.fan: r for r in s.cases.itertuples()}
diff = [f for f in hc if f in L and set(hc[f][2]) != set(L[f].targets)]
pool_eq = sum(set(hc[f][1]) | set(hc[f][2]) == set(L[f].history) | set(L[f].targets) for f in diff)
print("differing", len(diff), "of which same pool (hist+targets)", pool_eq)
ex = diff[:3]
for f in ex:
    a, b = set(hc[f][1]) | set(hc[f][2]), set(L[f].history) | set(L[f].targets)
    print(f, "pool harness", len(a), "v2", len(b), "only harness", list(a - b)[:4], "only v2", list(b - a)[:4], "in mine?", [e in mine for e in list(a - b)[:4]])
del s; gc.collect()
# v2 with the export's owned set, as parity.py export-owned
rel = D.t("releases").set_index(["item_type", "item_id"]).album
def fold(k):
    a = rel.get((k[0], int(k[1:])), pd.NA) if k[0] == "t" else pd.NA
    return f"a{int(a)}" if pd.notna(a) else k
D.mine = lambda unit="album": (OWNED, WISHED, {fold(k) for k in OWNED})
s = D.split("RH"); L = {r.fan: r for r in s.cases.itertuples()}
print("v2 export-owned identical targets", round(float(np.mean([set(hc[f][2]) == set(L[f].targets) for f in hc if f in L])), 4), "common", len(set(hc) & set(L)))
