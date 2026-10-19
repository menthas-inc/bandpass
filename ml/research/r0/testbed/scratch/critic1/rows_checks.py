"""Critic 1: checks on the stored rows (no grid rerun)."""
import sys
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from scipy.stats import kendalltau
from lib import evalkit as ek
D = "research/r0/testbed/"
fam = lambda n: n.split("|")[0]
def load(o, u, task):
    d = pd.read_parquet(f"{D}{o}/{task}_{u}.parquet")
    return d
mean = lambda r, m: ek.case_metrics(r)[m].mean()
for u in ("band", "label", "album"):
    f1, f2, p = load("out", u, "fan"), load("out_T2", u, "fan"), load("out", u, "person")
    p = p[p.tag == "pre"]
    names = sorted(n for n in f1.ranker.unique() if fam(n) in ("pop", "rp3", "ease", "012"))
    # 1. tau within family and between, point only, AUC and R@20 / R@100
    for m in ("auc", "recall@100", "recall@20"):
        fv = {n: mean(f1[f1.ranker == n], m) for n in names}
        pv = {n: mean(p[p.ranker == n], m) for n in names}
        out = []
        for grp in ("pop", "rp3", "ease", "012"):
            g = [n for n in names if fam(n) == grp]
            if len(g) > 3:
                out.append(f"{grp} {kendalltau([fv[n] for n in g], [pv[n] for n in g]).statistic:.2f}")
        allt = kendalltau([fv[n] for n in names], [pv[n] for n in names]).statistic
        # family means
        fm = {grp: (np.mean([fv[n] for n in names if fam(n) == grp]), np.mean([pv[n] for n in names if fam(n) == grp])) for grp in ("pop", "rp3", "ease", "012") if any(fam(n) == grp for n in names)}
        print(u, m, "tau all", round(allt, 2), "within:", ", ".join(out), "| family means fan/person:", {k: (round(100*a, 2), round(100*b, 2)) for k, (a, b) in fm.items()})
    # 2. selection-robust comparison: median config per family, and T2 oracle-pop vs T1-fixed co
    for m in ("recall@20",):
        med = {grp: np.median([mean(f1[f1.ranker == n], m) for n in names if fam(n) == grp]) for grp in ("pop", "rp3", "ease")}
        print(u, "T1 median config R@20 %:", {k: round(100*v, 2) for k, v in med.items()})
        t2 = {n: mean(f2[f2.ranker == n], m) for n in names}
        bp = max((n for n in names if fam(n) == "pop"), key=t2.get)
        print(u, "T2 oracle pop", bp, round(100*t2[bp], 2), "| T2 best rp3", max((round(100*t2[n],2), n) for n in names if fam(n)=="rp3"), "| T2 best ease", max((round(100*t2[n],2), n) for n in names if fam(n)=="ease"))
    # 3. pooled bootstrap clustered by fan
    sel = {"band": ("rp3|a=0.75,b=0.0", "pop|w=180"), "label": ("ease|l=300", "pop|w=365"), "album": ("rp3|a=0.5,b=0.0", "pop|w=120")}[u]
    cm = lambda d, n: ek.case_metrics(d[d.ranker == n]).set_index(["fan", "origin"])
    a = pd.concat([cm(f1, sel[0]), cm(f2, sel[0])]); b = pd.concat([cm(f1, sel[1]), cm(f2, sel[1])])
    diff = (a["recall@20"] - b["recall@20"]).reset_index()
    fans = diff.fan.unique(); byf = {f: g["recall@20"].values for f, g in diff.groupby("fan")}
    rng = np.random.default_rng(0); bs = []
    for _ in range(2000):
        pick = rng.choice(fans, len(fans))
        v = np.concatenate([byf[f] for f in pick]); bs.append(v.mean())
    print(u, "pooled fan-clustered dR@20", round(100*diff["recall@20"].mean(), 2), np.round(100*np.quantile(bs, [.025, .975]), 2), "cases", len(diff), "distinct fans", len(fans))
    # 4. how concentrated: fans with nonzero difference at T1
    d1 = (cm(f1, sel[0])["recall@20"] - cm(f1, sel[1])["recall@20"])
    print(u, "T1 fans better/worse/equal", int((d1 > 0).sum()), int((d1 < 0).sum()), int((d1 == 0).sum()))
    # 5. person paired AUC / R@100 for selected
    pa, pb = p[p.ranker == sel[0]], p[p.ranker == sel[1]]
    print(u, "person pre paired AUC", np.round(np.array(ek.paired(pa, pb, "auc"))*100, 2), "R@100", np.round(np.array(ek.paired(pa, pb, "recall@100"))*100, 2), "R@20", np.round(np.array(ek.paired(pa, pb, "recall@20"))*100, 2))
    # person: how many hits per origin at R@100
    pc = ek.case_metrics(pa)[["origin", "recall@100", "auc", "ceiling"]]; pc["origin"] = pd.to_datetime(pc.origin, unit="ms").dt.date
    pb_ = ek.case_metrics(pb)[["recall@100", "auc"]]
    print(pd.concat([pc.reset_index(drop=True), pb_.add_prefix("pop_").reset_index(drop=True)], axis=1).round(3).to_string())
