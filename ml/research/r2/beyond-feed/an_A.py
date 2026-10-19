"""Test A tables (prereg.md): micro first, cart-level ratio bootstrap, sign test; macro and LOO beside.
    ml/bin/py research/r2/beyond-feed/an_A.py [rows parquet] [tie: idx|seed0]"""
import sys
import numpy as np, pandas as pd
from scipy.stats import binomtest

D = "/work/research/r2/beyond-feed/"
R = pd.read_parquet(D + (sys.argv[1] if len(sys.argv) > 1 else "rows_A.parquet"))
R = R[R.tie == (sys.argv[2] if len(sys.argv) > 2 else "idx")]
R = R[R.avail].copy()
R["o"] = pd.to_datetime(R.origin, unit="ms")
R["hit"] = R["rank"].astype(float).fillna(np.inf) < 100
R = R.sort_values(["ranker", "origin", "target"])
PER = {"pooled 2022+": R.o >= "2022-01-01", "E1 2024+": R.o >= "2024-01-01", "E1b 2022-23": R.o < "2024-01-01"}


def cmp(sub, a, b, boot=10000):
    A, B = sub[sub.ranker == a], sub[sub.ranker == b]
    assert (A[["origin", "target"]].values == B[["origin", "target"]].values).all()
    ha, hb = A.hit.values, B.hit.values
    n = len(ha)
    if n == 0:
        return dict(n=0)
    x, y = int((ha & ~hb).sum()), int((~ha & hb).sum())
    g = pd.DataFrame({"o": A.origin.values, "a": ha, "b": hb}).groupby("o").agg(a=("a", "sum"), b=("b", "sum"), n=("a", "size"))
    idx = np.random.default_rng(0).integers(0, len(g), (boot, len(g)))
    dm = 100 * (g.a.values[idx].sum(1) - g.b.values[idx].sum(1)) / g.n.values[idx].sum(1)
    mac = 100 * (g.a / g.n - g.b / g.n)
    mb = mac.values[idx].mean(1)
    loo = [100 * (g.a.drop(o).sum() - g.b.drop(o).sum()) / g.n.drop(o).sum() for o in g.index] if len(g) > 1 else [np.nan]
    return dict(n=n, carts=len(g), ha=int(ha.sum()), hb=int(hb.sum()), micro=100 * (ha.sum() - hb.sum()) / n,
                lo=np.quantile(dm, .025), hi=np.quantile(dm, .975), x=x, y=y, p=binomtest(x, x + y).pvalue if x + y else 1.0,
                macro=mac.mean(), mlo=np.quantile(mb, .025), mhi=np.quantile(mb, .975), loo_lo=min(loo), loo_hi=max(loo))


def fmt(r):
    if not r.get("n"):
        return "no targets"
    return (f"micro {r['micro']:+.2f} [{r['lo']:+.2f}, {r['hi']:+.2f}] ({r['ha']} vs {r['hb']} of {r['n']}, {r['carts']} carts), "
            f"discordant {r['x']}:{r['y']} p {r['p']:.2f}; macro {r['macro']:+.2f} [{r['mlo']:+.2f}, {r['mhi']:+.2f}]; LOO micro [{r['loo_lo']:+.2f}, {r['loo_hi']:+.2f}]")


PAIRS = [("feed-mix", "pop|w=60"), ("rec-mix", "pop|w=60"), ("feedF-mix", "pop|w=60"), ("feed-mix", "pop|w=120"), ("rec-mix", "pop|w=120"),
         ("feedF-mix", "pop|w=120"), ("feed-mix", "rec-mix")]
for per, m in PER.items():
    sub = R[m]
    p60 = sub[sub.ranker == "pop|w=60"]
    print(f"\n## {per}: {p60.origin.nunique()} carts, {len(p60)} availability-proven targets "
          f"(old {int((p60.agecls == 'old').sum())}, young {int((p60.agecls == 'young').sum())}, unknown {int((p60.agecls == 'unknown').sum())}; "
          f"feed-delivered {int(p60.feed_deliv.sum())})")
    print("\n| ranker | hits all | old | young | unknown | not feed-delivered |\n|---|---|---|---|---|---|")
    for n in ["pop|w=60", "pop|w=120", "feed-mix", "feedF-mix", "rec-mix", "feed", "feedF", "rec"]:
        s = sub[sub.ranker == n]
        print(f"| {n} | {int(s.hit.sum())} | {int(s[s.agecls == 'old'].hit.sum())} | {int(s[s.agecls == 'young'].hit.sum())} | "
              f"{int(s[s.agecls == 'unknown'].hit.sum())} | {int(s[~s.feed_deliv].hit.sum())} |")
    for stratum, sm in (("OLD", sub.agecls == "old"), ("young", sub.agecls == "young"), ("unknown", sub.agecls == "unknown"),
                        ("not feed-delivered", ~sub.feed_deliv), ("all", sub.agecls.notna())):
        print(f"\n### {per}, {stratum}")
        for a, b in PAIRS:
            print(f"- {a} - {b}: {fmt(cmp(sub[sm], a, b))}")

# A4: share of feedF-mix's list-side hits (pop|w=60 misses) that are not feed-delivered; and age of every list-side hit
print("\n## A4 and hit ages (pooled 2022+)")
for a in ("feedF-mix", "feed-mix", "rec-mix"):
    A, B = R[R.ranker == a], R[R.ranker == "pop|w=60"]
    side = A[A.hit.values & ~B.hit.values]
    print(f"- {a}: list-side hits {len(side)}, not feed-delivered {int((~side.feed_deliv).sum())} "
          f"({100 * (~side.feed_deliv).mean() if len(side) else float('nan'):.0f}%), old {int((side.agecls == 'old').sum())}; ages {sorted(side.age_d.round(1).tolist())}")
    popside = B[B.hit.values & ~A.hit.values]
    print(f"  pop|w=60 side vs {a}: {len(popside)}, old {int((popside.agecls == 'old').sum())}, not feed-delivered {int((~popside.feed_deliv).sum())}")
