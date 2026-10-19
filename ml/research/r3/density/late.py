"""H6 (prereg addendum 2): every policy contrast at the late base (about 27k paged fans), 1,500 calls, with draw variance.
0 calls.  ml/bin/py research/r3/density/late.py      (tc.py imports pools() from here)"""
import sys, csv, glob, time; sys.path.insert(0, "/work/research/r3/density")
import numpy as np, pandas as pd, dg

B = 1500
DRAWS = {"uniform": 5, "design-v3": 5, "overlap-first": 5, "ring-pages": 5, "v0": 3, "ring-lists": 3}


def pools(W):
    """(base edges, {policy: [draw rid lists]}). Reserves leave the base whole; draws are random subsets of a reserve."""
    E, cf = W["E"], {c.fan for c in W["cases"]}
    R = pd.concat([pd.read_parquet(f) for f in sorted(glob.glob(dg.OUT + "resp-*.parquet"))])
    C = R[R.endpoint == "collection_items"]
    ringR = R[R.requester == "bg-ring"]
    page_rid = dict(zip(ringR.fan[ringR.endpoint == "collection_items"], ringR.rid[ringR.endpoint == "collection_items"]))
    list_rid = dict(zip(ringR.key[ringR.endpoint == "collectors"], ringR.rid[ringR.endpoint == "collectors"]))
    lg = list(csv.DictReader(open("/work/data/policies/ring/log.csv")))
    ringp = list(dict.fromkeys(page_rid[int(r["key"])] for r in lg if r["kind"] == "page" and int(r["key"]) in page_rid))
    ringl = list(dict.fromkeys(list_rid[r["key"]] for r in lg if r["kind"] == "list" and r["key"] in list_rid))
    res = {
        "uniform": C[(C.requester == "holdout") & ~C.fan.isin(cf) & ~C.deep].rid.tolist(),
        "design-v3": C[C.requester == "synthesis-r2"].rid.tolist(),
        "overlap-first": C[C.requester == "bg-round0"].sort_values("rid").rid.tolist()[-3000:],
        "ring-pages": ringp[-3000:],
        "ring-lists": ringl[-3000:],
    }
    out = set().union(*map(set, res.values())) | set(ringR.rid[ringR.endpoint == "collectors"]) | set(C[C.requester == "depth-probe"].rid)
    base = E[~E.rid.isin(out)]
    draws = {}
    for p, n in DRAWS.items():
        rng = np.random.default_rng(int(dg.md5(f"r3-late:{p}") * 2 ** 32))
        if p == "v0":
            draws[p] = [rng.choice(res["ring-pages"], B // 2, replace=False).tolist() + rng.choice(res["ring-lists"], B // 2, replace=False).tolist() for _ in range(n)]
        else:
            draws[p] = [rng.choice(res[p], B, replace=False).tolist() for _ in range(n)]
    return base, draws, {k: len(v) for k, v in res.items()}


def boot2(G, a, b, n=2000, seed=0):
    """Two-level bootstrap of mean(a) - mean(b): G[p] is draws x cases; cases resampled, each side's draws resampled."""
    rng = np.random.default_rng(seed); A, Bm = G[a], G[b]; nc = A.shape[1]
    pt = A.mean() - Bm.mean(); bs = np.empty(n)
    for i in range(n):
        c = rng.integers(0, nc, nc)
        bs[i] = A[rng.integers(0, len(A), len(A))][:, c].mean() - Bm[rng.integers(0, len(Bm), len(Bm))][:, c].mean()
    return pt, np.percentile(bs, 2.5), np.percentile(bs, 97.5)


def boot1(G, a, b, n=2000, seed=0):
    """Cases only (the first report's interval), draws averaged."""
    return dg.boot_mean(G[a].mean(0) - G[b].mean(0), n, seed)


if __name__ == "__main__":
    t0 = time.time(); log = lambda *a: print(f"[{time.time()-t0:5.0f}s]", *a, flush=True)
    W = dg.world(); cases, NOW, mine = W["cases"], W["NOW"], W["mine"]
    base, draws, sizes = pools(W)
    log("reserves", sizes, "base paged fans", base.fan[base.src != "list"].nunique())
    rows = []
    def run(name, d, add):
        g = dg.graph(pd.concat([base, W["E"][W["E"].rid.isin(set(add))]]), cases, len(W["ents"]))
        s = dg.score(g, cases, NOW, mine, rankers=("pop", "pop60", "RP3*", "rp3")).assign(policy=name, draw=d)
        rows.append(s); log(name, d, len(add), s[["pop", "pop60", "RP3*", "rp3", "reach"]].mean().round(4).to_dict())
        pd.concat(rows).to_parquet(dg.OUT + "late.parquet")
    run("base", 0, [])
    for p, ds in draws.items():
        for d, add in enumerate(ds):
            run(p, d, add)
    log("done")
