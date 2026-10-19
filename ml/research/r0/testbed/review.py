"""Answers to critique 1 on the stored rows (no new grid): tests 1, 2, 3 and 8, plus the strict parts once present.

- Every paired difference against the popularity config tuned for that metric (selected at T1, applied at T2, strict
  and the person), for the R@20-selected co-purchase config and for the R@20-selected EASE config.
- Pooled over both cutoffs with the fan-clustered bootstrap (evalkit._boot, fans resampled whole).
- Label restricted to targets that are real labels (label_id known), not the band fallback.
- Transfer: Kendall tau over co-purchase configs only (RP3 + EASE), bootstrap interval, per metric.

    ml/bin/py research/r0/testbed/review.py > research/r0/testbed/review.md
"""
import os, sys
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from lib import evalkit as ek

D = "research/r0/testbed/"
fam = lambda n: n.split("|")[0]
mean = lambda r, m: ek.case_metrics(r)[m].mean()
c = lambda t: f"{100 * t[0]:+.2f} [{100 * t[1]:+.2f}, {100 * t[2]:+.2f}]"
METRICS = ("recall@20", "recall@100", "auc")


def load(folder, task, unit, pre=True):
    p = f"{D}{folder}/{task}_{unit}.parquet"
    if not os.path.exists(p):
        return None
    d = pd.read_parquet(p)
    return d[d.tag == "pre"] if task == "person" and pre else d


def real_label(d):
    """Only targets that are real labels; cases left without one drop out."""
    return None if d is None else d[d.target.str.startswith("l")]


def pick(d, names, m):
    return max(names, key=lambda n: (mean(d[d.ranker == n], m), n))


print("# Critique 1: the stored rows re-read\n")
print("Snapshot crawl-20261017T154616. Differences in recall/AUC points, 95% paired bootstrap (2,000). Pooled = both cutoffs, fans resampled whole (clustered). "
      "Popularity is tuned for the metric in the row on T1 validation and then frozen; `pop@T2-hindsight` is tuned on T2 itself.\n")
for unit, sub in (("band", None), ("label", None), ("label", "real"), ("album", None), ("track", None)):
    f1, f2, p = load("out", "fan", unit), load("out_T2", "fan", unit), load("out", "person", unit)
    s1, s2, sp = load("out_strict", "fan", unit), load("out_strict_T2", "fan", unit), load("out_strict", "person", unit)
    if sub == "real":
        f1, f2, p, s1, s2, sp = map(real_label, (f1, f2, p, s1, s2, sp))
    names = list(f1.ranker.unique())
    pops = [n for n in names if fam(n) == "pop"]
    co = pick(f1, [n for n in names if fam(n) in ("rp3", "ease", "012")], "recall@20")
    ease = pick(f1, [n for n in names if fam(n) == "ease"], "recall@20")
    tg = f1.drop_duplicates(["fan", "target"])
    print(f"## {unit}{' (real labels only)' if sub else ''}\n")
    pt = p.drop_duplicates(["origin", "target"]) if p is not None else []
    print(f"Person pre-ship: {len(pt)} targets over {p.origin.nunique() if p is not None else 0} origins. T1 cases {f1[f1.ranker == co].fan.nunique()}, targets {len(tg)}; real-label share of targets {100 * tg.target.str.startswith('l').mean():.1f}%. "
          f"R@20-selected co-purchase: `{co}`; EASE: `{ease}`.\n")
    print("| Metric | pop tuned for it | co-purchase | T1 | T2 | pooled (clustered) | T2 vs pop@T2-hindsight | T2 both hindsight | strict T1 | strict T2 | person pre | strict person pre |")
    print("|---|---|---|---|---|---|---|---|---|---|---|---|")
    for m in METRICS:
        bp = pick(f1, pops, m)
        hp = pick(f2, pops, m)
        for cn in dict.fromkeys((co, ease)):
            r = [m, f"`{bp}`", f"`{cn}`"]
            hc = pick(f2, [n for n in f2.ranker.unique() if fam(n) == fam(cn)], m)  # the same family, tuned on T2 for m
            for d, cc, pn in ((f1, cn, bp), (f2, cn, bp), (None if f2 is None else pd.concat([f1, f2]), cn, bp), (f2, cn, hp), (f2, hc, hp), (s1, cn, bp), (s2, cn, bp), (p, cn, bp), (sp, cn, bp)):
                if d is None or cc not in set(d.ranker) or d[d.ranker == cc].empty:
                    r.append("not run"); continue
                r.append(c(ek.paired(d[d.ranker == cc], d[d.ranker == pn], m, 2000)) + (f" `{cc}`" if cc != cn else ""))
            print("| " + " | ".join(r) + " |")
    if p is not None and not p.empty:
        cos = sorted(n for n in names if fam(n) in ("rp3", "ease"))
        r = []
        for m in METRICS:
            t = ek.kendall_boot({n: f1[f1.ranker == n] for n in cos}, {n: p[p.ranker == n] for n in cos}, m, 500)
            r.append(f"{m} {t[0]:.2f} [{t[1]:.2f}, {t[2]:.2f}]")
        print(f"\nTransfer, Kendall tau over the {len(cos)} RP3 and EASE configs (fan T1 vs person pre-ship), bootstrap 500: " + "; ".join(r) + "\n")
    print()
