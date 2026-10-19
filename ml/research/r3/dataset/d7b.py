"""D7(b) (prereg addendum 1), split from d7_lists.py to fit 3 GB: RP3* R@100 lists="all" minus lists="person", paired on
the frozen v1p RH val cases and TC 2026-07-01. 0 calls."""
import gc, json, sys, time
sys.path.insert(0, "/work/dataset"); sys.path.insert(0, "/work/research/r3/dataset")
import numpy as np, bench
from rank import rp3_recall, boot, fmt

t0 = time.time(); log = lambda *a: print(f"[{time.time() - t0:5.0f}s]", *a, flush=True)
FZ = "/work/data/dataset/frozen/r3-v1p-"
NAMES = ("RH", "TC-2026-07-01")
D = bench.load("/work/data/dataset/v1p", verify=False)
Q = lambda n: "history" if n.startswith("TC") else "row"  # TC: unadmitted case fans keep their history query
A = {n: rp3_recall(D.split(frozen=FZ + f"{n}.parquet", lists="person"), query=Q(n)) for n in NAMES}
log("person done")
D._edges.clear(); D.edges("album", "all"); D.mine()
c = D.t("collection"); D._t = {"collection": c[c.is_person].reset_index(drop=True), "wishlist": D.t("wishlist")}
del c; gc.collect(); log("all-lists edges", len(D._edges[("album", "all")]))
res = json.load(open("/work/research/r3/dataset/out/d7.json")) if len(sys.argv) > 1 else {}
for n in NAMES:
    s = D.split(frozen=FZ + f"{n}.parquet", lists="all")
    b = rp3_recall(s, query=Q(n)); a = A[n]
    res[f"D7b {n}"] = {"person": float(np.nanmean(a)), "all": float(np.nanmean(b)), "all_minus_person": boot(b - a),
                       "graph_edges_all": len(s.train), "cases": int(np.isfinite(a).sum()), "query": Q(n), "case_rows": float((s.cases.row >= 0).mean())}
    log("D7b", n, "person", np.nanmean(a), "all", np.nanmean(b), "all - person", fmt(boot(b - a)), "edges", len(s.train))
    del s; gc.collect()
json.dump(res, open("/work/research/r3/dataset/out/d7b.json", "w"), indent=1)
log("done")
