"""H7 (prereg addendum 2): does the list harm survive a popularity penalty tuned with the lists in the graph?
RP3 alpha 0.5, beta grid, tuned per graph on 1,000 seeded train cases, scored on the 928 val cases. 0 calls.
    ml/bin/py research/r3/density/lists_tuned.py [beta ...]"""
import sys, glob, time; sys.path.insert(0, "/work/research/r3/density")
import numpy as np, pandas as pd, dg

t0 = time.time(); log = lambda *a: print(f"[{time.time()-t0:5.0f}s]", *a, flush=True)
BETAS = tuple(map(float, sys.argv[1:])) or (0.0, 0.25, 0.5, 0.75, 1.0)   # argv: an exploratory finer grid
TAG = "" if len(sys.argv) == 1 else "_fine"
R = pd.concat([pd.read_parquet(f) for f in sorted(glob.glob(dg.OUT + "resp-*.parquet"))])
ring_lists = set(R.rid[(R.requester == "bg-ring") & (R.endpoint == "collectors")])


def curve(W, n_cases=None):
    """{graph: draws x cases R@100 per beta} for 'pages' and 'pages+lists' (memberships of paged fans only)."""
    E, cases, mine = W["E"], W["cases"], W["mine"]
    idx_all = np.arange(len(cases))
    if n_cases:
        idx_all = np.sort(np.random.default_rng(7).choice(len(cases), n_cases, replace=False))
    out = {}
    for name, e in (("pages", E[E.src != "list"]), ("pages+lists", E[(E.src != "list") | E.rid.isin(ring_lists)])):
        g = dg.graph(e, cases, len(W["ents"]), min_list=10 ** 9)
        res = {b: np.zeros(len(idx_all)) for b in BETAS}
        for k in range(0, len(idx_all), 32):
            idx = idx_all[k:k + 32]
            S0 = dg.rp3(g, g["case_row"][idx], 0.5, 0.0)
            for b in BETAS:
                res[b][k:k + len(idx)] = dg.recall100(g, cases, S0 / np.maximum(g["deg"], 1) ** b, idx, mine)[0]
        out[name] = res
        log(name, g["X"].nnz, {b: round(v.mean() * 100, 2) for b, v in res.items()})
    return out


tr = curve(dg.world(buckets=("train",)), 1000)
best = {k: max(BETAS, key=lambda b: v[b].mean()) for k, v in tr.items()}
log("tuned on train:", best)
va = curve(dg.world())
pd.DataFrame([{"split": s, "graph": k, "beta": b, "r100": v[b].mean()} for s, c in (("train", tr), ("val", va)) for k, v in c.items() for b in BETAS]).to_csv(dg.OUT + f"lists_tuned{TAG}.csv", index=False)
d = va["pages+lists"][best["pages+lists"]] - va["pages"][best["pages"]]
print(f"H7 val: lists at tuned beta {best['pages+lists']} minus pages at tuned beta {best['pages']}: {dg.fmt(dg.boot_mean(d))}")
for b in BETAS:
    print(f"  val beta {b}: lists minus pages {dg.fmt(dg.boot_mean(va['pages+lists'][b] - va['pages'][b]))}")
bv = {k: max(BETAS, key=lambda b: v[b].mean()) for k, v in va.items()}
print(f"  val-best (oracle) beta {bv}: {dg.fmt(dg.boot_mean(va['pages+lists'][bv['pages+lists']] - va['pages'][bv['pages']]))}")
log("done")
