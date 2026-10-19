import sys; sys.path.insert(0, "/work/research/r3/density")
import numpy as np, pandas as pd, dg, os
rng = np.random.default_rng(0)
def delta(df):
    bp = "pop" if df["pop"].mean() >= df.get("pop60", df["pop"] * 0).mean() else "pop60"
    return (df["RP3*"] - df[bp]).values, bp
for which in ("full", "eighth"):
    p = dg.OUT + f"h3_{which}.parquet"
    if not os.path.exists(p):
        continue
    R = pd.read_parquet(p); Dn = pd.read_csv(dg.OUT + f"h3_{which}_density.csv")
    b = R[R.cond == "base"].sort_values("fan"); fans = b.fan.values
    db, _ = delta(b)
    dd = delta(R[R.cond == "depth"].sort_values("fan"))[0] - db
    F = np.stack([delta(R[(R.cond == "fanout") & (R.draw == r)].sort_values("fan"))[0] - db for r in range(R[R.cond == "fanout"].draw.max() + 1)])
    nd = Dn[Dn.cond == "depth"].iloc[0]; nb = Dn[Dn.cond == "base"].iloc[0]; nf = Dn[Dn.cond == "fanout"]
    calls = 406
    B = 2000; bs = []
    for _ in range(B):
        i = rng.integers(0, len(fans), len(fans)); r = rng.integers(0, len(F), len(F))
        bs.append(dd[i].mean() - F[r][:, i].mean())
    print(f"\nH3 {which} base: {len(fans)} cases, {calls} calls each arm")
    print(f"  depth gain in delta R@100: {dg.fmt(dg.boot_mean(dd))}")
    print(f"  fan-out gain (mean of {len(F)} draws): {F.mean()*100:+.3f}, sd across draws {F.mean(1).std()*100:.3f}")
    print(f"  depth minus fan-out: {np.mean(bs)*100:+.3f} [{np.percentile(bs,2.5)*100:+.3f}, {np.percentile(bs,97.5)*100:+.3f}] (cases x draws bootstrap)")
    for col in ("edges", "ents", "k10_edges", "k10_ents", "k5_edges"):
        print(f"  per call {col}: depth {(nd[col]-nb[col])/calls:7.2f}  fan-out {(nf[col].mean()-nb[col])/calls:7.2f}")
    print(f"  reach: base {b.reach.mean()*100:.2f} depth {R[R.cond=='depth'].reach.mean()*100:.2f} fan-out {R[R.cond=='fanout'].reach.mean()*100:.2f}")
p = dg.OUT + "h4.parquet"
if os.path.exists(p):
    R = pd.read_parquet(p); Dn = pd.read_csv(dg.OUT + "h4_density.csv")
    b = R[R.policy == "base"].sort_values("fan"); db, bp = delta(b); fans = b.fan.values
    nb = Dn[Dn.policy == "base"].iloc[0]
    print(f"\nH4 base: RP3* {b['RP3*'].mean()*100:.2f}, best pop {bp} {b[bp].mean()*100:.2f}, reach {b.reach.mean()*100:.1f}, fans {nb.fans}, 10-core edges {nb.k10_edges}")
    G = {}
    for (pol, bud), g in R[R.policy != "base"].groupby(["policy", "budget"]):
        g = g.sort_values("fan"); d, bp2 = delta(g); G[(pol, bud)] = d - db
        n = Dn[(Dn.policy == pol) & (Dn.budget == bud)].iloc[0]
        print(f"  {pol:13s} {bud:5d}  delta gain {dg.fmt(dg.boot_mean(d - db))}  per 100 calls {(d-db).mean()*100*100/bud:+.3f}  RP3* gain {(g['RP3*'].values-b['RP3*'].values).mean()*100:+.2f}  reach +{(g.reach.mean()-b.reach.mean())*100:.2f}"
              f"  k10 edges/call {(n.k10_edges-nb.k10_edges)/bud:6.1f}  edges/node {n.edges_per_node:.2f}  deg1 {n.deg1_share:.3f}  closed {n.closed_share:.2f}  added base-deg {n.added_mean_base_deg:.0f}  bestpop {bp2}")
    best = {}
    for bud in (500, 1000, 3000):
        if ("v0", bud) not in G:
            continue
        print(f"  at {bud}: each minus v0 (paired):", "  ".join(f"{pol} {dg.fmt(dg.boot_mean(G[(pol, bud)] - G[('v0', bud)]))}" for pol in ("ring-pages", "ring-lists", "overlap-first", "design-v3", "uniform", "depth") if (pol, bud) in G))
