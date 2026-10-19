"""Synthesis 0 audit: recompute round 0's headline numbers from the stored rows with the current lib/evalkit.py.

    ml/bin/py research/r0/synthesis/audit.py
"""
import sys
sys.path.insert(0, "/work")
import pandas as pd
from lib import evalkit as ek

R = "research/r0/testbed/"
c = lambda t: f"{100 * t[0]:+.2f} [{100 * t[1]:+.2f}, {100 * t[2]:+.2f}]"
def rows(p, person=None, real_label=False):
    d = pd.read_parquet(R + p)
    if person: d = d[d.tag == person]
    if real_label: d = d[d.target.str.startswith("l")]
    return d
def pair(d, a, b, m):
    return c(ek.paired(d[d.ranker == a], d[d.ranker == b], m))
CHECKS = [
    # (label, file, filter, co, pop, metric, claimed)
    ("album T1 R@20 rp3 - pop120", "out/fan_album.parquet", {}, "rp3|a=0.5,b=0.0", "pop|w=120", "recall@20", "+0.01 [-0.32, +0.36]"),
    ("track T1 R@20 ease1000 - pop30", "out/fan_track.parquet", {}, "ease|l=1000", "pop|w=30", "recall@20", "-0.02 [-0.26, +0.23]"),
    ("band T1 R@20 rp3.75 - pop180", "out/fan_band.parquet", {}, "rp3|a=0.75,b=0.0", "pop|w=180", "recall@20", "+1.65 [+0.93, +2.44]"),
    ("band T2 R@20 rp3.75 - pop180", "out_T2/fan_band.parquet", {}, "rp3|a=0.75,b=0.0", "pop|w=180", "recall@20", "+1.22 [+0.21, +2.21]"),
    ("band T3 R@20 rp3.75 - pop180 (H10)", "out_T3/fan_band.parquet", {}, "rp3|a=0.75,b=0.0", "pop|w=180", "recall@20", "+0.37 [-1.12, +1.97]"),
    ("band T3 R@100 rp3.75 - pop540 (H10)", "out_T3/fan_band.parquet", {}, "rp3|a=0.75,b=0.0", "pop|w=540", "recall@100", "-0.70 [-2.60, +1.09]"),
    ("real-label T3 R@100 rp3.5 - pop120 (H10)", "out_T3/fan_label.parquet", {"real_label": True}, "rp3|a=0.5,b=0.0", "pop|w=120", "recall@100", "+7.75 [+4.73, +11.07]"),
    ("person pre album R@100 rp3.5 - pop60", "out/person_album.parquet", {"person": "pre"}, "rp3|a=0.5,b=0.0", "pop|w=60", "recall@100", "+0.04 [-3.51, +3.22]"),
    ("strict person pre album R@100 rp3.5 - pop60", "out_strict/person_album.parquet", {"person": "pre"}, "rp3|a=0.5,b=0.0", "pop|w=60", "recall@100", "+0.28 [-3.09, +3.41]"),
]
print("| check | claimed | recomputed now |\n|---|---|---|")
for lab, f, flt, a, b, m, claim in CHECKS:
    try:
        print(f"| {lab} | {claim} | {pair(rows(f, **flt), a, b, m)} |")
    except Exception as e:
        print(f"| {lab} | {claim} | ERROR {type(e).__name__}: {e} |")
# H7
for T in ("T1", "T2"):
    try:
        h = pd.read_parquet(f"{R}out_h7/fan_album_{T}.parquet"); base = pd.read_parquet(R + ("out/" if T == "T1" else "out_T2/") + "fan_album.parquet")
        names = sorted(h.ranker.unique())
        print(f"| H7 {T} rankers {names} | +0.17/-0.05 | {c(ek.paired(h[h.ranker == names[0]], base[base.ranker == 'pop|w=120'], 'recall@20'))} |")
    except Exception as e:
        print(f"| H7 {T} | | ERROR {type(e).__name__}: {e} |")
# baseline table: the person's pre-ship ceilings at each unit (best-selected pop row)
for u in ek.UNITS:
    for d in ("out", "out_strict"):
        try:
            x = rows(f"{d}/person_{u}.parquet", person="pre"); s = ek.summary(x[x.ranker == x.ranker.iloc[0]], 200)
            print(f"| person pre ceiling {u} ({d}) | | {100 * s['ceiling'][0]:.1f} (cases {s['cases']}, targets {s['targets']}) |")
        except Exception as e:
            print(f"| person pre ceiling {u} ({d}) | | ERROR {e} |")
