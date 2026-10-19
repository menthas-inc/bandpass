"""Tables for prereg amendment 3 from rev.py's rows.   ml/bin/py research/r1/supply/rev_an.py rev_q.parquet|rev_c22.parquet"""
import sys
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r1/supply")
import numpy as np, pandas as pd
from scipy.stats import binomtest
from lib import evalkit as ek
from supply import origin_level, D

R = pd.read_parquet(D + sys.argv[1])
R["o"] = pd.to_datetime(R.origin, unit="ms")
f = lambda t: f"{100*t[0]:+.2f} [{100*t[1]:+.2f}, {100*t[2]:+.2f}]"
LIST = ["S-mix", "feed-mix", "feedF-mix", "U-mix", "rec-mix", "S", "feed", "feedF", "U", "pop|w=60", "pop|w=120",
        "ease|l=100", "ease|l=300", "ease|l=3000", "012", "S-mix@q", "S-mix@w", "U-mix@q", "U-mix@w"]
BASE = ["pop|w=60", "pop|w=120", "ease|l=100", "ease|l=300", "ease|l=3000", "012"]
if "c22" in sys.argv[1]:
    SETS = {"E1 carts 2024+ pre": (R.tag == "pre") & (R.o >= "2024-01-01"), "E1b carts 2022-23 pre": (R.tag == "pre") & (R.o < "2024-01-01"),
            "post": R.tag == "post"}
else:
    SETS = {"quarterly pre": R.tag == "pre", "post": R.tag == "post"}


def hits(r):
    return r.sort_values(["origin", "target"])["rank"].astype(float).fillna(np.inf).values < 100


def micro(a, b):
    ha, hb = hits(a), hits(b)
    x, y = int((ha & ~hb).sum()), int((~ha & hb).sum())
    p = binomtest(x, x + y).pvalue if x + y else 1.0
    return f"micro {int(ha.sum())} vs {int(hb.sum())} hits, discordant {x}:{y} (sign p {p:.2f})"


def block(name, sub):
    g = {n: sub[sub.ranker == n] for n in LIST if (sub.ranker == n).any()}
    if not g:
        return
    print(f"\n## {name}: {sub.origin.nunique()} origins, {len(g['pop|w=60'])} targets\n")
    print("| ranker | R@100 macro | hits@100 | R@20 | ceiling |\n|---|---|---|---|---|")
    for n, r in g.items():
        cm = ek.case_metrics(r)
        print(f"| {n} | {100*cm['recall@100'].mean():.2f} | {int(hits(r).sum())} | {100*cm['recall@20'].mean():.2f} | {100*cm['ceiling'].mean():.1f} |")
    if len(g["pop|w=60"]) == 0 or sub.origin.nunique() < 2:
        return
    base = {n: ek.case_metrics(g[n])["recall@100"].mean() for n in BASE if n in g}
    best = max(base, key=base.get)
    print(f"\nbest baseline here: {best} ({100*base[best]:.2f})\n")
    for a, b in (("S-mix", "feed-mix"), ("S-mix", "feedF-mix"), ("U-mix", "feedF-mix"), ("U-mix", "feed-mix"), ("U-mix", best), ("feedF-mix", best),
                 ("feed-mix", best), ("S-mix", best), ("U-mix", "S-mix"), ("rec-mix", "feed-mix"),
                 ("S-mix", "S-mix@q"), ("S-mix", "S-mix@w"), ("U-mix", "U-mix@q"), ("U-mix", "U-mix@w")):
        if a in g and b in g:
            ca, cb = ek.case_metrics(g[a]), ek.case_metrics(g[b])
            d = 100 * (ca["recall@100"].values - cb["recall@100"].values)
            loo = [np.delete(d, i).mean() for i in range(len(d))]
            print(f"- {a} - {b}: {f(origin_level(g[a], g[b]))}; {micro(g[a], g[b])}; LOO [{min(loo):+.2f}, {max(loo):+.2f}]")


for name, m in SETS.items():
    sub = R[m]
    block(name, sub)
    block(name + ", availability-proven (E2)", sub[sub.avail])
    if name.startswith(("E1 ", "quarterly")):
        print(f"\n### {name}: unavailable-at-T targets dropped by E2: {int((~sub[sub.ranker == 'pop|w=60'].avail).sum())}")
        print(f"\n### {name}: micro R@100 by segment at T (owned/followed before T)\n")
        p = sub[sub.ranker == "pop|w=60"]
        print("| segment | targets | in G | in DF | " + " | ".join(LIST[:11]) + " |\n|" + "---|" * (15))
        for seg in ("both", "owned-only", "followed-only", "neither"):
            s2 = sub[sub.seg == seg]
            n = int((s2.ranker == "pop|w=60").sum())
            if not n:
                continue
            q = s2[s2.ranker == "pop|w=60"]
            print(f"| {seg} | {n} | {100*(~q.cold).mean():.0f}% | {100*q.in_DF.mean():.0f}% | " +
                  " | ".join(f"{int(hits(s2[s2.ranker == x]).sum())}" for x in LIST[:11]) + " |")
        if "c22" in sys.argv[1]:
            cm = pd.DataFrame({n: ek.case_metrics(sub[sub.ranker == n])["recall@100"].values * 100 for n in ("pop|w=60", "S-mix", "feed-mix", "feedF-mix", "U-mix")},
                              index=ek.case_metrics(sub[sub.ranker == "pop|w=60"]).origin.map(lambda x: str(pd.Timestamp(x, unit="ms").date())))
            cm["targets"] = sub[sub.ranker == "pop|w=60"].groupby("origin").size().values
            print("\nper cart R@100\n" + cm.round(1).to_string())
