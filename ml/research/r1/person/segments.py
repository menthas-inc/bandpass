"""P4 and the repeat/explore split (Li et al. 2023): each person target tagged *repeat* (its band, or its label, was owned
at the origin) or *explore*; recall per segment, and the paired cart interval on the repeat subset.

    ml/bin/py research/r1/person/segments.py research/r1/person/out/grid-2022-g72 2024-01-01
"""
import sys
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r1/person")
import numpy as np, pandas as pd
from lib import evalkit as ek

D, SINCE = sys.argv[1], ek.ms(sys.argv[2])
W = ek.load_world("data/snapshots/crawl-20261017T184704.db")
band, label = W.meta["band"].to_dict(), W.meta["label"].to_dict()
ab = W.meta.groupby("album")["band"].first().to_dict()
al = W.meta.groupby("album")["label"].first().to_dict()
f = lambda t: f"{100 * t[0]:+.2f} [{100 * t[1]:+.2f}, {100 * t[2]:+.2f}]"
BEST = {"track": "pop|w=120", "album": "pop|w=60", "band": "rp3|a=0.5,b=0.25", "label": "rp3|a=0.5,b=0.25"}
owned_at = {}


def seg(unit, t, o):
    if o not in owned_at:
        ks = [k for k, at in W.owned.items() if at < o]
        owned_at[o] = ({band.get(k) for k in ks}, {label.get(k) for k in ks})
    ob, ol = owned_at[o]
    if unit == "band":
        return t in ob
    if unit == "label":
        return t in ol
    b = band.get(t) or ab.get(t)
    l = label.get(t) or al.get(t)
    return b in ob or (l in ol and not str(l).startswith("b"))


for target in ("disc", "keep"):
    for unit in ek.UNITS:
        R = pd.read_parquet(f"{D}/{unit}_{target}.parquet")
        R = R[(R.origin >= SINCE) & (R.tag == "pre")].copy()
        R["repeat"] = [seg(unit, t, o) for t, o in zip(R.target, R.origin)]
        by = {n: g for n, g in R.groupby("ranker")}
        b = by[BEST[unit]]
        print(f"\n### {target} {unit}: repeat share {100 * b.repeat.mean():.1f}% of {len(b)} targets; ceiling repeat {100 * b[b.repeat].in_universe.mean():.1f}%, explore {100 * b[~b.repeat].in_universe.mean():.1f}%\n")
        print("| ranker | R@100 repeat (micro) | R@100 explore (micro) | paired R@100 on repeat vs best | paired R@100 on explore vs best |\n|---|---|---|---|---|")
        for n in ("own|decay", "ctl|own", "pop|w=60", "pop|w=365", "rp3|a=0.5,b=0.0", BEST[unit]):
            g = by[n]
            k = g["rank"].astype(float).fillna(np.inf)
            cells = []
            for s in (True, False):
                a_, b_ = g[g.repeat == s], b[b.repeat == s]
                cells.append(f(ek.paired(a_, b_, "recall@100")) if n != BEST[unit] and len(a_) else "")
            print(f"| {n} | {100 * (k[g.repeat] < 100).mean():.1f} | {100 * (k[~g.repeat] < 100).mean():.1f} | {cells[0]} | {cells[1]} |")
