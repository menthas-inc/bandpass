import sys; sys.path.insert(0, "/work/research/r3/density")
import numpy as np, pandas as pd, dg, os
S = sys.argv[1] if len(sys.argv) > 1 else ""
R = pd.read_parquet(dg.OUT + f"h2{S}.parquet"); Dn = pd.read_csv(dg.OUT + f"h2_density{S}.csv")
if os.path.exists(dg.OUT + "h2e.parquet") and not S:
    Ee = pd.read_parquet(dg.OUT + "h2e.parquet"); g = R[R.cand == "all"]
    m = Ee.merge(g[["fan", "frac", "pop"]], on=["fan", "frac"])
    for f, x in m.groupby("frac"):
        print(f"EASE1000 minus pop at {f:g}: {dg.fmt(dg.boot_mean((x.ease1000 - x['pop']).values))}  EASE {x.ease1000.mean()*100:.2f}")
    piv = m.assign(d=m.ease1000 - m["pop"]).pivot(index="fan", columns="frac", values="d"); fr = np.log2(piv.columns.values); fc = fr - fr.mean()
    print("EASE slope per doubling", dg.fmt(dg.boot_mean((piv.values * fc).sum(1) / (fc ** 2).sum())))
x = np.log2(Dn.frac.values); xc = x - x.mean()
def slope(M):  # M: fans x fracs -> per fan OLS slope on log2 frac
    return (M * xc).sum(1) / (xc ** 2).sum()
for cand in ("all", "U10"):
    g = R[R.cand == cand]
    print(f"\ncandidates: {cand}")
    for rk in ("RP3*", "rp3"):
        piv = lambda col: g.pivot(index="fan", columns="frac", values=col)[Dn.frac.values].values
        best = "pop"  # pop beats pop60 at every frac (check below)
        dM = piv(rk) - piv(best)
        print(f"  {rk} minus pop per frac:", "  ".join(f"{f:g}: {dg.fmt(dg.boot_mean(dM[:, i]))}" for i, f in enumerate(Dn.frac)))
        print(f"  {rk} slope per doubling of fans: {dg.fmt(dg.boot_mean(slope(dM)))}")
        for col in ("edges_per_node", "k10_edges", "mean_ent_deg", "deg1_share"):
            v = Dn[col].values.astype(float); vc = v - v.mean()
            s = (dM * vc).sum(1) / (vc ** 2).sum()
            unit = 1e6 if col == "k10_edges" else 1
            print(f"    per unit {col}{' (per million)' if unit > 1 else ''}: {dg.fmt(dg.boot_mean(s * unit))}")
    print("  pop vs pop60 mean:", g.groupby("frac")[["pop", "pop60"]].mean().round(4).to_dict())
    print("  reach:", g.groupby("frac").reach.mean().round(3).to_dict())
