import sys, glob; sys.path.insert(0, "/work/research/r3/density")
import numpy as np, pandas as pd, dg
O = dg.OUT
def gains(df):
    b = df[df.policy == "base"].sort_values("fan"); db = (b["RP3*"] - b["pop"]).values
    return {k: (g.sort_values("fan")["RP3*"] - g.sort_values("fan")["pop"]).values - db for k, g in df[df.policy != "base"].groupby(["policy", "budget"])}
V = gains(pd.concat([pd.read_parquet(O + "h4.parquet"), pd.read_parquet(O + "h4v1.parquet").query("policy != 'base'")]))
print("val 3000 v1 minus design-v3", dg.fmt(dg.boot_mean(V[("v1", 3000)] - V[("design-v3", 3000)])))
print("val 3000 uniform minus design-v3", dg.fmt(dg.boot_mean(V[("uniform", 3000)] - V[("design-v3", 3000)])))
print("val 3000 design-v3 minus overlap-first", dg.fmt(dg.boot_mean(V[("design-v3", 3000)] - V[("overlap-first", 3000)])))
print("val 3000 uniform minus overlap-first", dg.fmt(dg.boot_mean(V[("uniform", 3000)] - V[("overlap-first", 3000)])))
print("val 3000 ring-pages minus overlap-first", dg.fmt(dg.boot_mean(V[("ring-pages", 3000)] - V[("overlap-first", 3000)])))
print("val 500 uniform minus overlap-first", dg.fmt(dg.boot_mean(V[("uniform", 500)] - V[("overlap-first", 500)])))
T = gains(pd.read_parquet(O + "h4train.parquet"))
print("train 1500 v1 minus design-v3", dg.fmt(dg.boot_mean(T[("v1", 1500)] - T[("design-v3", 1500)])))
# RP3* absolute (not minus pop) gains, val 3000
X = pd.concat([pd.read_parquet(O + "h4.parquet"), pd.read_parquet(O + "h4v1.parquet").query("policy != 'base'")])
b = X[X.policy == "base"].sort_values("fan")["RP3*"].values
for p in ("v1", "uniform", "design-v3", "overlap-first", "ring-pages", "v0"):
    g = X[(X.policy == p) & (X.budget == 3000)].sort_values("fan")["RP3*"].values
    print(f"  RP3* abs gain {p} @3000 {dg.fmt(dg.boot_mean(g - b))}")
# H4-post interval
H = pd.read_parquet(O + "h4post.parquet"); print(H.columns.tolist(), H.shape)
# orphan second pages in the v1 replay
R = pd.concat([pd.read_parquet(f) for f in sorted(glob.glob(O + "resp-*.parquet"))]); C = R[R.endpoint == "collection_items"]
W = dg.world(); cf = {c.fan for c in W["cases"]}
uni = C[(C.requester == "holdout") & ~C.fan.isin(cf)]
uorder = [r for _, r in sorted((dg.md5(f"r3-density-uni:{f}"), r) for f, r in zip(uni.fan, uni.rid))]
deep = C[C.deep & ~C.fan.isin(cf) & (C.fan != dg.PERSON)].rid
dpool = [r for _, r in sorted((dg.md5(f"ring1-depth:{r}"), r) for r in C[C.requester == "depth-probe"].rid if r in set(deep))]
fan_of = dict(zip(C.rid, C.fan)); B0fans = set(W["E"][~W["E"].rid.isin(set(uorder) | set(deep) | set(C[C.requester.isin(["bg-ring","bg-round0","synthesis-r2"])].rid)) & (W["E"].src != "list")].fan)
for b in (500, 1000, 1600, 3000):
    nd = min(round(0.25 * b), len(dpool)); up = {fan_of[r] for r in uorder[:b - nd]}
    dd = [fan_of[r] for r in dpool[:nd]]
    orphan = sum(f not in up and f not in B0fans for f in dd)
    print(f"v1 replay {b}: second pages {nd}, orphan (fan has no first page in graph) {orphan} ({orphan / max(nd,1):.0%})")
