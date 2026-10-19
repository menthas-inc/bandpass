"""Critic 2: (A) pre-T edges per call by policy (the TC truncation confound), (B) fan-clustered bootstrap of the TC
contrasts across cutoffs, (C) shared counts of each pool vs R1O's prospective head. 0 calls."""
import sys, glob; sys.path.insert(0, "/work/research/r3/density"); sys.path.insert(0, "/work")
import numpy as np, pandas as pd, dg
from late import pools
O = dg.OUT

# (B) fan-clustered bootstrap over cutoffs, per draw file; two-level across draws 0-2
def gains(f):
    T = pd.read_parquet(O + f)
    dl = lambda d: d["RP3*"].values - d[max(("pop", "pop60"), key=lambda c: d[c].mean())].values
    out = {}
    for c, dc in T.groupby("cut"):
        dc = dc.sort_values(["policy", "fan"]); b = dc[dc.policy == "base"]
        out[c] = (b.fan.values, {p: dl(g) - dl(b) for p, g in dc.groupby("policy") if p != "base"})
    return out
G = [gains(f) for f in ("tc.parquet", "tc_d1.parquet", "tc_d2.parquet")]
fans = np.unique(np.concatenate([v[0] for v in G[0].values()]))
fi = {f: i for i, f in enumerate(fans)}
idx = {c: np.array([fi[f] for f in v[0]]) for c, v in G[0].items()}
print("cases per cutoff", {c: len(v) for c, v in idx.items()}, "distinct fans", len(fans))
ov = [len(set(G[0][a][0]) & set(G[0][b][0])) / len(G[0][a][0]) for a, b in zip(sorted(G[0])[:-1], sorted(G[0])[1:])]
print("share of a cutoff's cases also cases at the next cutoff", np.round(ov, 2))
rng = np.random.default_rng(1)
def contrast(a, b, draws, B=2000, clustered=True):
    pt = np.mean([np.mean([(G[d][c][1][a] - G[d][c][1][b]).mean() for c in idx]) for d in draws])
    bs = np.empty(B)
    for i in range(B):
        w = np.bincount(rng.integers(0, len(fans), len(fans)), minlength=len(fans)).astype(float)
        ds = rng.choice(draws, len(draws))
        vals = []
        for d in ds:
            m = []
            for c in idx:
                x = G[d][c][1][a] - G[d][c][1][b]
                if clustered:
                    ww = w[idx[c]]; m.append((ww * x).sum() / ww.sum())
                else:
                    m.append(x[rng.integers(0, len(x), len(x))].mean())
            vals.append(np.mean(m))
        bs[i] = np.mean(vals)
    return f"{pt*100:+.2f} [{np.percentile(bs,2.5)*100:+.2f}, {np.percentile(bs,97.5)*100:+.2f}]"
for a, b in (("uniform", "v0"), ("ring-pages", "v0"), ("uniform", "overlap-first"), ("uniform", "ring-pages")):
    print(f"TC {a} minus {b}: draw 0 independent-cutoff {contrast(a, b, [0], clustered=False)} | draw 0 fan-clustered {contrast(a, b, [0])} | draws 0-2 fan-clustered {contrast(a, b, [0,1,2])}")

# (A) pre-T edges per call by policy, draw 0
W = dg.world(); E, NOW = W["E"], W["NOW"]
base, draws, _ = pools(W)
for d in (90, 150, 240):
    T = NOW - d * dg.DAY
    row = {}
    for p in ("uniform", "design-v3", "overlap-first", "ring-pages", "v0", "ring-lists"):
        e = E[E.rid.isin(set(draws[p][0]))]
        pg = e[e.src != "list"]; ls = e[e.src == "list"]
        row[p] = (round((e.t < T).sum() / 1500, 1), round(len(e) / 1500, 1), round(float((pg.t < T).mean()) if len(pg) else float("nan"), 2),
                  round(float((ls.t < T).mean()) if len(ls) else float("nan"), 2))
    print(f"T-{d}d (pre-T edges per call, all edges per call, page share pre-T, list share pre-T):", row)

# (C) shared count (lists of the person's items naming the fan) of each pool's fans vs R1O's prospective head
from lib.bpdata import load_export
x = load_export(); own = set(x.owned.key) | set(x.wished)
L = pd.concat([pd.read_parquet(f, columns=["key", "fan"]) for f in sorted(glob.glob(O + "lmem-*.parquet"))])
s = L[L.key.isin(own)].drop_duplicates().groupby("fan").size()
R = pd.concat([pd.read_parquet(f) for f in sorted(glob.glob(O + "resp-*.parquet"))])
rf = dict(zip(R.rid, R.fan))
for p in ("uniform", "design-v3", "overlap-first", "ring-pages"):
    f = pd.Series([rf[r] for r in draws[p][0]]); v = s.reindex(f).fillna(0)
    print(p, "shared mean", round(v.mean(), 2), "share >=2", round((v >= 2).mean(), 2), "share 0", round((v == 0).mean(), 2))
C = R[(R.endpoint == "collection_items") & (R.requester == "bg-round0")].sort_values("rid")
for nm, part in (("bg-round0 first 3000", C.head(3000)), ("bg-round0 last 3000 (H6 reserve)", C.tail(3000))):
    v = s.reindex(part.fan).fillna(0); print(nm, "shared mean", round(v.mean(), 2), "share >=2", round((v >= 2).mean(), 2))
paged = set(R.fan[R.endpoint == "collection_items"])
u = s[~s.index.isin(paged)].sort_values(ascending=False)
print("R1O prospective first 1500: shared mean", round(u.head(1500).mean(), 2), "min", u.head(1500).min(), "| first 40000 share >=2", round((u.head(40000) >= 2).mean(), 2))
H = pd.read_csv("/work/data/holdout/holdout-2026-10-18-5000.csv"); hf = set(H.fan_id.astype(int))
print("holdout fans unpaged and in the ring-1 frontier:", len(hf - paged), "of which in ring1:", len((hf - paged) & set(u.index)), "val:", sum(dg.bucket(f) == "val" for f in (hf - paged) & set(u.index)))
