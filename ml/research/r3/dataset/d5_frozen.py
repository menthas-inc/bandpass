"""D5 (prereg addendum 1): freeze v1p's val cases; (a) frozen == live on v1p; (b) evaluable on v2; (c) paired RP3* R@100
delta v2 - v1p on the frozen RH cases, against the unpaired difference of the two releases' live splits. 0 calls."""
import json, sys, time
sys.path.insert(0, "/work/dataset"); sys.path.insert(0, "/work/research/r3/dataset")
import numpy as np, pandas as pd, bench
from rank import rp3_recall, boot, fmt

t0 = time.time(); log = lambda *a: print(f"[{time.time() - t0:5.0f}s]", *a, flush=True)
FZ = "/work/data/dataset/frozen/"
SPLITS = {"RH": ("RH", None), "RHC": ("RHC", None), "TC-2026-03-01": ("TC", "2026-03-01"), "TC-2026-07-01": ("TC", "2026-07-01")}
res = {}
A = bench.load("/work/data/dataset/v1p")
live = {}
for name, (p, T) in SPLITS.items():
    s = A.split(p, population="uniform", bucket="val", T=T)
    s.freeze(FZ + f"r3-v1p-{name}.parquet")
    f = A.split(frozen=FZ + f"r3-v1p-{name}.parquet")
    k = lambda g: g.sort_values(["fan", "ent"]).reset_index(drop=True)
    same_g = k(s.train).equals(k(f.train))
    same_c = (list(s.cases.fan) == list(f.cases.fan) and all(list(a) == list(b) for a, b in zip(s.cases.history, f.cases.history))
              and all(list(a) == list(b) for a, b in zip(s.cases.targets, f.cases.targets)) and bool(f.cases.evaluable.all()))
    res[f"D5a {name}"] = {"same_graph": bool(same_g), "same_cases": bool(same_c), "edges": [len(s.train), len(f.train)], "cases": len(s.cases)}
    log("D5a", name, res[f"D5a {name}"])
    if name == "RH":
        live["v1p"] = s
del A
B = bench.load("/work/data/dataset/v2")
for name in SPLITS:
    f = B.split(frozen=FZ + f"r3-v1p-{name}.parquet")
    res[f"D5b {name}"] = {"cases": len(f.cases), "evaluable": float(f.cases.evaluable.mean()), "edges": len(f.train), "graph_fans": int(f.train.fan.nunique())}
    log("D5b", name, res[f"D5b {name}"])
    if name == "RH":
        fro = f
live["v2"] = B.split("RH", population="uniform", bucket="val")
r_a = rp3_recall(live["v1p"]); log("RP3* v1p live", np.nanmean(r_a))
r_b = rp3_recall(fro); log("RP3* v2 frozen", np.nanmean(r_b))
r_c = rp3_recall(live["v2"]); log("RP3* v2 live", np.nanmean(r_c))
# unpaired difference of the two live splits: independent case bootstraps
rng = np.random.default_rng(1)
ua = r_a[rng.integers(0, len(r_a), (2000, len(r_a)))].mean(1); uc = r_c[rng.integers(0, len(r_c), (2000, len(r_c)))].mean(1)
un = (float(np.nanmean(r_c) - np.nanmean(r_a)), float(np.percentile(uc - ua, 2.5)), float(np.percentile(uc - ua, 97.5)))
pa = boot(r_b - r_a)
res["D5c"] = {"v1p": float(np.mean(r_a)), "v2_frozen": float(np.mean(r_b)), "v2_live": float(np.mean(r_c)),
              "paired_v2_minus_v1p": pa, "unpaired_live_v2_minus_v1p": un,
              "paired_width": pa[2] - pa[1], "unpaired_width": un[2] - un[1], "cases": len(r_a)}
log("D5c paired", fmt(pa), "unpaired live", fmt(un))
np.save("/work/research/r3/dataset/out/d5_recall.npy", np.vstack([r_a, r_b]))
json.dump(res, open("/work/research/r3/dataset/out/d5.json", "w"), indent=1)
log("done")
