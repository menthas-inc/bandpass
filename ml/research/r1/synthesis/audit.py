"""Synthesis 1 audit: recompute round 1's headline numbers from stored rows with the current lib/evalkit.py.
    ml/bin/py research/r1/synthesis/audit.py
Beside evalkit.paired (carts/origins then targets) it prints a cart-level bootstrap of per-case means (no target
resampling) and the micro hit counts, so a claim can be read three ways."""
import sys
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from lib import evalkit as ek

R = "research/r1/"
c = lambda t: f"{100*t[0]:+.2f} [{100*t[1]:+.2f}, {100*t[2]:+.2f}]"

def cartboot(a, b, metric="recall@100", boot=10000, seed=0):
    ca, cb = ek.case_metrics(a), ek.case_metrics(b)
    d = (ca[metric] - cb[metric]).values
    rnd = np.random.default_rng(seed); B = d[rnd.integers(0, len(d), (boot, len(d)))].mean(1)
    return d.mean(), np.quantile(B, .025), np.quantile(B, .975)

def micro(a, b, k=100):
    ha = (a.sort_values(["fan","origin","target"])["rank"].astype(float).fillna(np.inf).values < k)
    hb = (b.sort_values(["fan","origin","target"])["rank"].astype(float).fillna(np.inf).values < k)
    return f"{ha.sum()} vs {hb.sum()} of {len(ha)} (only-a {int((ha&~hb).sum())}, only-b {int((hb&~ha).sum())})"

def check(label, d, a, b, claim, metric="recall@100", filt=None):
    if filt is not None: d = d[filt(d)]
    A, B = d[d.ranker == a], d[d.ranker == b]
    try:
        print(f"| {label} | {claim} | {c(ek.paired(A, B, metric))} | {c(cartboot(A, B, metric))} | {micro(A, B)} | {A.groupby(['fan','origin']).ngroups} |")
    except Exception as e:
        print(f"| {label} | {claim} | ERROR {type(e).__name__}: {e} | | | |")

since = lambda y: (lambda d: (d.tag == "pre") & (d.origin >= ek.ms(y)))
pre = lambda d: d.tag == "pre"
print("| check | claimed | evalkit.paired (two-stage) | cart/origin-level | micro hits@100 | cases |\n|---|---|---|---|---|---|")
st = R + "structure/out_rev/"
check("structure P3: person album carts 2024+, pop2(30,0.5) - 012", pd.read_parquet(st + "port_person_cart_album.parquet"), "pop2|w=30,g=0.5", "012|l2=0.01,steps=120", "+4.70 [1.91, 7.42]", filt=pre)
b21 = pd.read_parquet(st + "person_cart_band_2021.parquet")
check("structure P1: band carts 2021+, rp3(0.75,0) - pop2(30,2)", b21, "rp3|a=0.75,b=0.0", "pop2|w=30,g=2", "-0.64 [-2.07, 0.71]", filt=pre)
check("structure P1: band carts 2024+, rp3(0.75,0) - pop2(30,2)", b21, "rp3|a=0.75,b=0.0", "pop2|w=30,g=2", "+0.82 [-1.36, 3.33]", filt=since("2024-01-01"))
for T in ("T1", "T2", "T3"):
    try:
        p = pd.read_parquet(st + f"port_album_{T}.parquet")
        check(f"structure P3: fan R0 album {T}, pop2(30,0.5) - 012", p, "pop2|w=30,g=0.5", "012|l2=0.01,steps=120", {"T1": "+2.20", "T2": "+1.34", "T3": "+1.88"}[T])
    except Exception as e:
        print(f"| structure P3 {T} | | ERROR {e} | | | |")
h6 = pd.read_parquet(R + "person/out/h6/g72.parquet")
check("person H6: album carts 2024+, h6 - pop60", h6, "h6", "pop|w=60", "-0.50 [-2.43, 1.45]", filt=since("2024-01-01"))
check("person H6: album carts 2022+, h6 - pop60", h6, "h6", "pop|w=60", "+0.49 [-1.92, 3.66]", filt=pre)
check("person H6: c-rec - pop60, carts 2024+", h6, "c-rec", "pop|w=60", "+7.00 [-1.01, 20.80]", filt=since("2024-01-01"))
sp = pd.read_parquet(R + "supply/rev_c22.parquet")
check("supply E1: feed-mix - pop60, carts 2024+", sp, "feed-mix", "pop|w=60", "+9.26 [+1.18, +22.68] (cart-level)", filt=since("2024-01-01"))
check("supply E2: feed-mix - pop60, carts 2024+, avail", sp, "feed-mix", "pop|w=60", "+2.95 [-0.02, +6.47] (cart-level)", filt=lambda d: since("2024-01-01")(d) & d.avail.astype(bool))
check("supply E1b: feed-mix - pop120, carts 2022-23", sp, "feed-mix", "pop|w=120", "+0.80 [-1.31, +2.95]", filt=lambda d: pre(d) & (d.origin < ek.ms("2024-01-01")))
check("supply R1: S-mix - feed-mix, carts 2024+", sp, "S-mix", "feed-mix", "-8.25 [-22.09, +0.25]", filt=since("2024-01-01"))
check("supply R2: U-mix - feedF-mix, carts 2024+", sp, "U-mix", "feedF-mix", "-1.66 [-4.09, +0.26]", filt=since("2024-01-01"))
check("supply: rec-mix - pop60, carts 2024+, avail", sp, "rec-mix", "pop|w=60", "(critic 2: no interval above zero)", filt=lambda d: since("2024-01-01")(d) & d.avail.astype(bool))
check("supply: ease l=3000 - pop60, carts 2024+", sp, "ease|l=3000", "pop|w=60", "(EASE below pop)", filt=since("2024-01-01"))
check("supply: 012 - pop60, carts 2024+", sp, "012", "pop|w=60", "(012 below pop)", filt=since("2024-01-01"))
# one ranker, two files: pop|w=60 on the 2024+ album carts should agree between person, supply and structure's pop2 run
for lab, d, r in (("person h6 file", h6, "pop|w=60"), ("supply file", sp, "pop|w=60")):
    x = d[since("2024-01-01")(d) & (d.ranker == r)]
    s = ek.summary(x, 200)
    print(f"| level: pop60 album carts 2024+ ({lab}) | 5.95 | R@100 {100*s['recall@100'][0]:.2f}, ceiling {100*s['ceiling'][0]:.1f}, targets {s['targets']} | | | {s['cases']} |")
# crawl H21: RP3 1k -> 5k point estimate from breadth2 rows
b = pd.read_csv(R + "crawl/out/breadth2-rows.csv")
b = b[b.strict == True]
b["r"] = b.hits / b.targets
m = b.groupby(["set", "N", "ranker", "i"]).r.mean().reset_index()
for rk in ("pop60", "rp3", "ease"):
    full = m[(m.set == "full") & (m.ranker == rk)].r.mean()
    one = b[(b.N == 1000) & (b.ranker == rk)].groupby("i").r.mean().mean() if (b.N == 1000).any() else np.nan
    print(f"| crawl H21 point: {rk} 5k - 1k (strict, macro over origins) | rp3 +1.86, pop60 +1.77, ease +0.78 | {100*(full-one):+.2f} | | | |")
# structure P3 on the R0 fans only (the claim's population)
import sqlite3
con = sqlite3.connect("file:data/snapshots/crawl-20261017T184704.db?mode=ro", uri=True)
R0 = {int(f) for (f,) in con.execute("select json_extract(r.params,'$.fan_id') from responses r join jobs j on j.response_id = r.id where j.requester = 'round0-pages100' and r.outcome = 'ok'")}
for T, cl in (("T1", "+2.20"), ("T2", "+1.34"), ("T3", "+1.88")):
    p = pd.read_parquet(st + f"port_album_{T}.parquet")
    check(f"structure P3: fan R0-only album {T}, pop2(30,0.5) - 012", p, "pop2|w=30,g=0.5", "012|l2=0.01,steps=120", cl, filt=lambda d: d.fan.isin(R0))
