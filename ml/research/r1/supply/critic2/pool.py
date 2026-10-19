"""Critic 2: pooled 2022+ cart test on availability-proven targets, the pure lists, and release age of the feed's hits."""
import sys; sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r1/supply")
import numpy as np, pandas as pd
from scipy.stats import binomtest
from lib import evalkit as ek
from supply import world, person_meta, discographies, Supply, origin_level, D
R = pd.read_parquet(D + "rev_c22.parquet"); R = R[R.tag == "pre"]
R["o"] = pd.to_datetime(R.origin, unit="ms")
def hit(r): return r.sort_values(["origin", "target"])["rank"].astype(float).fillna(np.inf).values < 100
def cmp(sub, a, b):
    A, B = sub[sub.ranker == a], sub[sub.ranker == b]
    ha, hb = hit(A), hit(B); x, y = int((ha & ~hb).sum()), int((~ha & hb).sum())
    d, lo, hi = origin_level(A, B)
    # micro bootstrap over carts (hits/targets pooled), the ratio estimator
    A2 = A.sort_values(["origin", "target"]); B2 = B.sort_values(["origin", "target"])
    g = pd.DataFrame({"o": A2.origin.values, "a": ha, "b": hb}).groupby("o").agg(a=("a", "sum"), b=("b", "sum"), n=("a", "size"))
    rnd = np.random.default_rng(0); idx = rnd.integers(0, len(g), (10000, len(g)))
    av, bv, nv = g.a.values[idx].sum(1), g.b.values[idx].sum(1), g.n.values[idx].sum(1)
    dm = 100 * (av - bv) / nv
    return (f"{a} - {b}: macro {100*d:+.2f} [{100*lo:+.2f}, {100*hi:+.2f}]; micro {100*(ha.sum()-hb.sum())/len(ha):+.2f} "
            f"[{np.quantile(dm, .025):+.2f}, {np.quantile(dm, .975):+.2f}] ({ha.sum()} vs {hb.sum()} of {len(ha)}), discordant {x}:{y} p {binomtest(x, x+y).pvalue if x+y else 1:.2f}")
for nm, m in (("E1 avail", (R.o >= "2024-01-01") & R.avail), ("E1b avail", (R.o < "2024-01-01") & R.avail),
              ("pooled 2022+ avail", R.avail), ("pooled 2022+ all", R.o > "2000")):
    sub = R[m]; print(f"\n## {nm}: {sub.origin.nunique()} carts, {(sub.ranker=='pop|w=60').sum()} targets")
    for a, b in (("feed-mix", "pop|w=60"), ("feed-mix", "pop|w=120"), ("rec-mix", "pop|w=60"), ("rec-mix", "pop|w=120"),
                 ("feed-mix", "rec-mix"), ("feedF", "pop|w=120"), ("feedF", "pop|w=60"), ("feed", "pop|w=120"), ("feedF", "feedF-mix"), ("S-mix", "feed-mix")):
        print("-", cmp(sub, a, b))
# release age at T of hits
W = world(); pb, pl = person_meta(W)
S = Supply(W, discographies("/work/data/snapshots/crawl-20261017T200735.db"), pb, pl)
rows = []
for r in R[(R.ranker.isin(["feed-mix", "pop|w=60", "rec-mix"]))].itertuples():
    if r.rank is not None and not np.isnan(r.rank) and r.rank < 100:
        e = S.ent.get(r.target)
        age = (r.origin - e[2]) / ek.DAY if e else np.nan
        rows.append((r.ranker, str(r.o.date()), r.target, r.seg, r.cold, r.avail, age))
h = pd.DataFrame(rows, columns=["ranker", "cart", "target", "seg", "cold", "avail", "age_d"])
for per, m in (("E1", h.cart >= "2024-01-01"), ("E1b", h.cart < "2024-01-01")):
    print(f"\n## release age at T (days) of hits, {per}")
    for k, g in h[m].groupby("ranker"):
        a = g.age_d
        print(k, len(g), "with date", a.notna().sum(), "<=7d", int((a <= 7).sum()), "<=30d", int((a <= 30).sum()), "<=90d", int((a <= 90).sum()), "median", round(a.median(), 1))
    f = h[m & (h.ranker == "feed-mix")]; p = h[m & (h.ranker == "pop|w=60")]
    only = f[~f.target.isin(p.target) | ~f.cart.isin(p.cart)]
    only = f.merge(p[["cart", "target"]], how="left", indicator=True).query("_merge == 'left_only'")
    print("feed-mix-only hits (not pop|w=60):", len(only), "ages", sorted(only.age_d.round(1).tolist()))
print("\n2025-08-02 cart:"); print(h[h.cart == "2025-08-02"].to_string())
t = R[(R.o.dt.date.astype(str) == "2025-08-02") & (R.ranker == "pop|w=60")]
for x in t.itertuples():
    e = S.ent.get(x.target); print(x.target, "T", pd.Timestamp(x.origin, unit="ms"), "release", pd.Timestamp(e[2], unit="ms") if e else None)
