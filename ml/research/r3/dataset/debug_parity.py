import pickle, sys, collections
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/dataset")
import numpy as np, pandas as pd
from lib import evalkit as ek
import bench
W = pickle.load(open("/work/research/r3/embed/out/W.pkl", "rb"))
D = bench.load("/work/data/dataset/v1", verify=False)
owned, wished, mine = D.mine("album")
print("owned export", len(W.owned), "dataset", len(owned), "common", len(set(W.owned) & set(owned)))
print("wished export", len(W.wished), sum(1 for v in W.wished.values() if v > 0), "dataset", len(wished))
d = [k for k in W.owned if k not in owned][:5]; print("export-only", d, [W.owned[k] for k in d])
p = D.person(); print("person rows", len(p), "dated", p.purchased.notna().sum(), "types", p.item_type.value_counts().to_dict())
to = ek.unit_of(W, "album"); emine = {to(k) for k in W.owned}
print("mine export", len(emine), "dataset", len(mine), "common", len(emine & mine))
x = [k for k in W.owned if k.startswith("t")][:2000]
diff = [(k, to(k)) for k in x if to(k) != (lambda r: f"a{int(r)}" if r == r and r is not None else k)(D.t("releases").set_index(["item_type","item_id"]).album.get(("t", int(k[1:])), None))]
print("fold differences on 2000 owned tracks", len(diff), diff[:5])
