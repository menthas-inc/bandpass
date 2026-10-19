import sys; sys.path.insert(0,"/work"); sys.path.insert(0,"/work/research/r2/pop-ship")
import pandas as pd
sys.argv=["x","person","album"]
exec(open("/work/research/r2/pop-ship/analyse.py").read().split("if task ==")[0])
R=pd.read_parquet("/work/research/r2/pop-ship/out/stale_7.parquet"); by={n:g for n,g in R.groupby("ranker")}
for n,g in by.items(): print(n, "R@100", round(100*ek.case_metrics(g)["recall@100"].mean(),2), "micro", int((g["rank"].astype(float)<100).sum()), "of", len(g))
print("pop60m - 012s stale7: cart", c(cartboot(by["pop60m"],by["012s"])), "two-stage", c(ek.paired(by["pop60m"],by["012s"],"recall@100",boot=2000)), micro(by["pop60m"],by["012s"]), "loo", loo(by["pop60m"],by["012s"]))
import pickle
W = pickle.load(open("/work/research/r2/pop-ship/world.pkl", "rb")); to = ek.unit_of(W, "album")
first = {}
for k, at in W.owned.items():
    e = to(k); first[e] = min(first.get(e, at), at)
org = ek.cart_origins(W, "2021-01-01"); nxt = {a: b for a, b in zip(org, org[1:] + [ek.SHIP])}
R = R[[first[t] < min(nxt[o], ek.SHIP) for t, o in zip(R.target, R.origin)]]
by = {n: g for n, g in R.groupby("ranker")}
print("cart windows only (H2's targets):")
for n, g in by.items(): print(n, "R@100", round(100*ek.case_metrics(g)["recall@100"].mean(), 2), "micro", int((g["rank"].astype(float) < 100).sum()), "of", len(g), "carts", g.origin.nunique())
print("pop60m - 012s stale7: cart", c(cartboot(by["pop60m"], by["012s"])), "two-stage", c(ek.paired(by["pop60m"], by["012s"], "recall@100", boot=2000)), micro(by["pop60m"], by["012s"]), "loo", loo(by["pop60m"], by["012s"]))
