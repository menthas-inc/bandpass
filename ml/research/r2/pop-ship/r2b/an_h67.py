"""Tables for H6 (person ablation) and H7 (staleness). Person: cart-level bootstrap (10,000 draws, seed 0, as H2's primary);
holdout: fan-clustered (2,000). ml/bin/py research/r2/pop-ship/r2b/an_h67.py"""
import json, os, sys
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from lib import evalkit as ek
D = "/work/research/r2/pop-ship/out/"


def table(rows, metric):
    return pd.DataFrame({n: ek.case_metrics(g).set_index(["fan", "origin"])[metric] for n, g in rows.groupby("ranker")})


def boot(M, a, b, cluster, n=10000, seed=0):
    d = (M[a] - M[b])
    cl = pd.factorize(M.index.get_level_values(0) if cluster == "fan" else M.index.get_level_values(1))[0]
    S, k = np.bincount(cl, d.values), np.bincount(cl).astype(float)
    rnd = np.random.default_rng(seed)
    B = [(lambda c: (c * S).sum() / (c * k).sum())(np.bincount(rnd.integers(0, len(S), len(S)), minlength=len(S))) for _ in range(n)]
    return f"{100*d.mean():+.2f} [{100*np.quantile(B,.025):+.2f}, {100*np.quantile(B,.975):+.2f}]"


if os.path.exists(D + "h6_person.parquet"):
    R = pd.read_parquet(D + "h6_person.parquet")
    for met in ("recall@20", "recall@100"):
        M = table(R, met)
        print(f"\n## H6 person, {len(M)} carts, {met}: levels", {c: round(100 * M[c].mean(), 2) for c in M.columns})
        for c in M.columns:
            if c != "pop60m":
                print(f"  pop60m - {c:16s} {boot(M, 'pop60m', c, 'cart')}")
    fits = pd.DataFrame(json.load(open(D + "h6_person_fits.json")))
    w = pd.DataFrame(list(fits.w)).assign(v=fits.v)
    print("\n  training cases per cart (median, min):", fits.groupby("v").cases.agg(["median", "min"]).to_dict("index"))
    print("  person case in training (share of carts):", fits.groupby("v").person_case.mean().round(2).to_dict())
    print("  median w:\n", w.groupby("v").median().round(2).to_string())
for which, cl, nb in (("person", "cart", 10000), ("holdout", "fan", 2000)):
    p = D + f"h7_{which}.parquet"
    if not os.path.exists(p):
        continue
    R = pd.read_parquet(p)
    if which == "person":
        # person_cases with one origin runs 90 days: keep each cart's own targets (first bought before the next cart), as H2
        import pickle
        W = pickle.load(open("/work/research/r2/pop-ship/world.pkl", "rb")); to = ek.unit_of(W, "album")
        o = sorted(ek.cart_origins(W, "2021-01-01")); nxt = dict(zip(o, o[1:] + [ek.SHIP]))
        ft = pd.Series({k: t for k, t in W.owned.items()}).groupby(lambda k: to(k)).min()
        R = R[R.target.map(ft).values < R.origin.map(nxt).values]
        print("person rows kept to each cart's window:", len(R) // R.ranker.nunique(), "targets")
    M = table(R, "recall@100")
    n0 = len(M); M = M.dropna()  # staleness can drop a case's history below 3 in G: compare on the carts every rule keeps
    print(f"\n## H7 ({n0} carts in any rule) {which}: {len(M)} carts; R@100", {c: round(100 * M[c].mean(), 2) for c in M.columns})
    for a, b in (("rule3", "shipped"), ("fresh", "shipped"), ("real", "shipped"), ("fresh", "real")):
        print(f"  {a} - {b}: {boot(M, a, b, cl, nb)}")
    if which == "holdout":
        c = pd.DataFrame(json.load(open(D + "h7_calls.json")))
        c = c[c["T"] >= ek.ms("2026-01-01")]
        print("  2026: active fans per T", int(c.active.median()), "of", int(c.fans.iloc[0]), "extension fans (all close: shared >= 3);",
              f"calls/day shipped {c.fans.iloc[0] / 7:.0f}, rule3 {(c.active / 3 + (c.fans - c.active) / 7).median():.0f}")
