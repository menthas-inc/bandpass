"""Critic 1: does the H4 ordering (uniform ring-1 pages > overlap-first, ring-2 pages) hold at the scale v1 will run?
Late base = the full pin minus the compared pools (about 30k paged fans, not B0's 5k), bg-ring lists out (v1 never
trains on lists). 1,500 calls a policy. Uniform drawn 5 times (draw variance). v1 = 75% uniform + 25% TRUE second pages
(depth-probe fans whose first page stays in the base). 0 calls.  ml/bin/py research/r3/density/critic1/scale.py"""
import sys, csv, glob, time; sys.path.insert(0, "/work/research/r3/density")
import numpy as np, pandas as pd, dg
t0 = time.time(); log = lambda *a: print(f"[{time.time()-t0:5.0f}s]", *a, flush=True)
W = dg.world(); E, cases, NOW, mine = W["E"], W["cases"], W["NOW"], W["mine"]
cf = {c.fan for c in cases}
R = pd.concat([pd.read_parquet(f) for f in sorted(glob.glob(dg.OUT + "resp-*.parquet"))])
C = R[R.endpoint == "collection_items"]
ringR = C[C.requester == "bg-ring"]; page_rid = dict(zip(ringR.fan, ringR.rid))
ringp = [page_rid[int(r["key"])] for r in csv.DictReader(open("/work/data/policies/ring/log.csv")) if r["kind"] == "page" and int(r["key"]) in page_rid]
ringp = list(dict.fromkeys(ringp))
dprobe = C[(C.requester == "depth-probe") & ~C.fan.isin(cf)]
dfans = set(dprobe.fan)
upool = C[(C.requester == "holdout") & ~C.fan.isin(cf) & ~C.fan.isin(dfans)].rid.tolist()
B = 1500
O = C[C.requester == "bg-round0"].sort_values("rid").rid.tolist()[-B:]
P = ringp[-B:]
DV = C[C.requester == "synthesis-r2"].sort_values("rid").rid.tolist()[-B:]
D = [r for _, r in sorted((dg.md5(f"critic1-d:{r}"), r) for r in dprobe.rid)]
ringlists = set(R[(R.requester == "bg-ring") & (R.endpoint == "collectors")].rid)
held = set(upool) | set(O) | set(P) | set(DV) | set(D) | ringlists
base = E[~E.rid.isin(held)]
log("uniform pool", len(upool), "depth pages", len(D), "base paged fans", base.fan[base.src != "list"].nunique())
rows = []
def run(name, add):
    g = dg.graph(pd.concat([base, E[E.rid.isin(set(add))]]), cases, len(W["ents"]))
    s = dg.score(g, cases, NOW, mine, rankers=("pop", "RP3*", "rp3")).assign(policy=name)
    rows.append(s); log(name, len(add), s[["pop", "RP3*", "rp3", "reach"]].mean().round(4).to_dict())
run("base", [])
for sd in range(5):
    rng = np.random.default_rng(100 + sd)
    run(f"uniform{sd}", rng.choice(upool, B, replace=False).tolist())
run("overlap-first", O); run("ring-pages", P); run("design-v3", DV)
nd = min(B // 4, len(D))
run("v1", np.random.default_rng(100).choice(upool, B - nd, replace=False).tolist() + D[:nd])
pd.concat(rows).to_parquet(dg.OUT + "critic1_scale.parquet")
X = pd.concat(rows)
for r in ("RP3*", "rp3"):
    piv = (X.pivot_table(index="fan", columns="policy", values=r) - X.pivot_table(index="fan", columns="policy", values="pop"))
    g = piv.sub(piv["base"], axis=0)
    print(f"== {r} minus pop, gain over base at {B} calls (points)")
    for p in g.columns:
        if p != "base":
            print(f"  {p:14s} {dg.fmt(dg.boot_mean(g[p]))}")
    for a, b in (("uniform0", "overlap-first"), ("uniform0", "ring-pages"), ("v1", "overlap-first"), ("v1", "uniform0"), ("design-v3", "overlap-first")):
        print(f"  {a} minus {b}: {dg.fmt(dg.boot_mean(g[a] - g[b]))}")
    u = g[[f"uniform{i}" for i in range(5)]].mean(0) * 100
    print("  uniform draws:", u.round(3).tolist(), "sd", round(float(u.std()), 3))
log("done")
