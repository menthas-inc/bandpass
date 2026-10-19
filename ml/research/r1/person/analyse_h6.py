"""Tables for H6 (prereg addendum 3) from out/h6/*.parquet.

    ml/bin/py research/r1/person/analyse_h6.py > research/r1/person/out/h6.md
"""
import sys, glob, os
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from lib import evalkit as ek

D = "research/r1/person/out/h6"
S24 = ek.ms("2024-01-01")
f = lambda t: f"{100 * t[0]:.2f} [{100 * t[1]:.2f}, {100 * t[2]:.2f}]"


def periods(R):
    pre = R.tag == "pre"
    return {"2024+ pre (primary)": R[pre & (R.origin >= S24)], "2022-23 pre": R[pre & (R.origin < S24)], "2022+ pre pooled": R[pre], "post": R[~pre]}


def table(tag):
    R = pd.read_parquet(f"{D}/{tag}.parquet")
    I = pd.read_csv(f"{D}/{tag}-info.csv")
    print(f"\n## {tag}\n")
    print("| period | carts | targets | ceiling graph | ceiling 120 d (H6 universe) | ceiling any release | pop w=60 | H6 | C-rec | C-rand s0 | H6 - pop | H6 - C-rec | H6 - C-rand s0 | C-rand s1-4 points | MDE per-cart sd | candidates / cart |")
    print("|" + "---|" * 16)
    for name, P in periods(R).items():
        if P.empty:
            continue
        by = {n: g for n, g in P.groupby("ranker")}
        s = {n: ek.summary(by[n], boot=1000)["recall@100"] for n in ("pop|w=60", "h6", "c-rec", "c-rand|s=0")}
        d = {n: ek.paired(by["h6"], by[n], "recall@100", boot=2000) for n in ("pop|w=60", "c-rec", "c-rand|s=0")}
        rnd = [100 * ek.summary(by[f"c-rand|s={k}"], boot=10)["recall@100"][0] for k in range(1, 5)]
        cm = {n: ek.case_metrics(by[n]).set_index("origin")["recall@100"] for n in ("h6", "pop|w=60")}
        dd = cm["h6"] - cm["pop|w=60"]
        mde = 100 * 2.8 * dd.std(ddof=1) / np.sqrt(len(dd)) if len(dd) > 1 else np.nan
        ii = I[I.origin.isin(P.origin.unique())]
        print(f"| {name} | {P.origin.nunique()} | {len(by['h6'])} | {100 * ii.ceil_graph.mean():.1f} | {100 * ii.ceil_win.mean():.1f} | {100 * ii.ceil_any.mean():.1f} | "
              + " | ".join(f(s[n]) for n in s) + " | " + " | ".join(f(d[n]) for n in d)
              + f" | {', '.join(f'{x:.2f}' for x in rnd)} | {mde:.1f} | {ii.cands.mean():.0f} |")
    if tag == "g72":
        P = periods(R)["2024+ pre (primary)"]
        two = ek.paired(P[P.ranker == "h6"], P[P.ranker == "pop|w=60"], "recall@100", boot=2000)
        print(f"\nTwo-stage MDE (2.8 x interval width / 3.92), 2024+ pre: {100 * 2.8 * (two[2] - two[1]) / 3.92:.1f} points.")
        cm = {n: ek.case_metrics(g).set_index("origin")["recall@100"] for n, g in P.groupby("ranker")}
        x = pd.DataFrame({k: 100 * cm[k] for k in ("pop|w=60", "h6", "c-rec", "c-rand|s=0")})
        x.index = pd.to_datetime(x.index, unit="ms").date
        print("\nPer cart, 2024+ pre (R@100, %):\n")
        print(x.round(1).to_string())
        ii = I[(I.tag == "pre") & (I.origin >= S24)]
        print(f"\nCost, 2024+ pre: owned entities with a discography at the origin {ii.ents.mean():.0f} ({ii.new_bands.mean():.0f} bands, {ii.labels.mean():.0f} labels); "
              f"candidates in the 120-day window {ii.cands.mean():.0f} per cart ({ii.cands.min()}-{ii.cands.max()}); releases per owned entity per 120 days {(ii.cands / ii.ents).mean():.2f}.")


for tag in ("g72", "g72-lag3", "g336"):
    if os.path.exists(f"{D}/{tag}.parquet"):
        table(tag)
ph = sorted(glob.glob(f"{D}/r1-phase*.parquet"))
if ph:
    print("\n## R1 refresh replay (2024+ pre, weekly top-300 affinity, monthly the rest)\n")
    full = pd.read_parquet(f"{D}/g72.parquet")
    full = full[(full.tag == "pre") & (full.origin >= S24)]
    base = ek.summary(full[full.ranker == "h6"], boot=10)["recall@100"][0]
    for p in ph:
        R = pd.read_parquet(p)
        R = R[R.tag == "pre"]
        h = ek.summary(R[R.ranker == "h6"], boot=10)["recall@100"][0]
        I = pd.read_csv(p.replace(".parquet", "-info.csv"))
        I = I[I.tag == "pre"]
        print(f"- {os.path.basename(p)}: H6 R@100 {100 * h:.2f} (full {100 * base:.2f}, ratio {h / base if base else float('nan'):.2f}); ceiling 120 d {100 * I.ceil_win.mean():.1f}")
