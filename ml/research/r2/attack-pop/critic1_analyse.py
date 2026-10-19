import sys; sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r2/attack-pop")
import numpy as np, pandas as pd
import analyse as A
C = pd.read_parquet(A.D + "critic1_rows.parquet")
FL = pd.read_parquet(A.D + "flags.parquet")
C = C.merge(FL[["origin", "target", "E", "F90", "Bnew"]], on=["origin", "target"])
h = lambda s: (s.fillna(1e9) < 100)
print("targets", len(C), "carts", C.origin.nunique(), "median followed-fan albums per cart", C.groupby("origin").n_cnt_cands.first().median())
print("ctl|feed hits", h(C.r_feed).sum(), " of which cnt>0:", (h(C.r_feed) & (C.cnt > 0)).sum(), "| feed-only hits", h(C.r_feedonly).sum(), "| pop2 hits", h(C.r_pop2).sum())
print("pop2 hits with cnt>0", (h(C.r_pop2) & (C.cnt > 0)).sum(), "| pop2 hits that are R30 (pop2 window term > 0)", (h(C.r_pop2) & C.R30).sum())
pc = C.assign(p=h(C.r_pop2), f=h(C.r_feedonly)).groupby("origin")[["p", "f"]].mean()
t = A.diff(pc, "p", "f"); print("pop2 - feedonly (all)", A.fmt(t))
print("F90 with date-0 follows dropped: E share", round((C.F90_nodate0 | C.Bnew).mean(), 3), "vs", round(C.E.mean(), 3), "| F90", C.F90.mean().round(3), "->", C.F90_nodate0.mean().round(3))
print("overlap: P(R30|E)", C[C.E].R30.mean().round(3), "P(R30|U)", C[~C.E].R30.mean().round(3), "| P(N|E)", C[C.E].N.mean().round(3), "P(N|U)", C[~C.E].N.mean().round(3))
R = A.load("full", "idx").merge(C[["origin", "target", "R30", "N", "F90_nodate0"]], on=["origin", "target"])
rng = np.random.default_rng(0)
for nm, s in (("R30 (pop2's own 30-day term)", R.R30), ("N (new release, no follow)", R.N), ("E", R.E == True),
              ("E without R30 targets", (R.E == True) & ~R.R30)):
    for x in ["rp3|a=0.5,b=0", "ease|l=3000"]:
        pe, pu = A.per_cart(R, s, "hit"), A.per_cart(R, ~s if nm != "E without R30 targets" else (R.E == False) & ~R.R30, "hit")
        dE = A.diff(pe, A.BASE, x); dU = A.diff(pu, A.BASE, x)
        dd = ((pe[A.BASE] - pe[x]) - (pu[A.BASE] - pu[x])).dropna().values * 100
        B = dd[rng.integers(0, len(dd), (4000, len(dd)))].mean(1)
        print(f"{nm:30s} {x:14s} n_in {int(s.sum()/R.ranker.nunique())}  in: {A.fmt(dE)}  out: {A.fmt(dU)}  int {dd.mean():+.2f} [{np.percentile(B,2.5):+.2f}, {np.percentile(B,97.5):+.2f}] carts {len(dd)}")
# within R30-free targets, E vs U
for x in ["rp3|a=0.5,b=0", "ease|l=3000"]:
    for nm, s in (("E & ~R30", (R.E == True) & ~R.R30), ("U & ~R30", (R.E == False) & ~R.R30), ("U & R30", (R.E == False) & R.R30)):
        print(f"  {nm:10s} pop2 - {x}: {A.fmt(A.diff(A.per_cart(R, s, 'hit'), A.BASE, x))}  micro {A.micro(R, s, A.BASE, x)}")
print("\n-- carts where ctl|feed has no followed-fan count (ctl|feed == pop2 up to scale)")
g = C.groupby("origin").agg(n=("n_cnt_cands", "first"), t=("target", "size"))
print("carts with 0 feed albums", int((g.n == 0).sum()), "of", len(g), "targets", int(g[g.n == 0].t.sum()), "| carts <=10:", int((g.n <= 10).sum()))
F = A.load("feed", "idx").merge(g.reset_index()[["origin", "n"]], on="origin")
for nm, m in (("feed albums > 0", F.n > 0), ("feed albums == 0", F.n == 0)):
    print(nm, "pop2 - ctl|feed", A.fmt(A.diff(A.per_cart(F, m, "hit"), A.BASE, "ctl|feed")), A.micro(F, m, A.BASE, "ctl|feed"))
