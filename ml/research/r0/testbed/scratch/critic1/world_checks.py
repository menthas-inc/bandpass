"""Critic 1: label-unit composition, pseudo-bands, AUC mechanics of popularity windows, tau without pop windows."""
import sys
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from scipy.stats import kendalltau
from lib import evalkit as ek
D = "research/r0/testbed/"
fam = lambda n: n.split("|")[0]
mean = lambda r, m: ek.case_metrics(r)[m].mean()
# AUC vs window / scored share
for u in ("band", "label"):
    f1, p = pd.read_parquet(f"{D}out/fan_{u}.parquet"), pd.read_parquet(f"{D}out/person_{u}.parquet")
    p = p[p.tag == "pre"]
    names = sorted(n for n in f1.ranker.unique() if fam(n) in ("pop", "rp3", "ease", "012"))
    print(u, "pop by window: fan AUC / person AUC / fan ranker-reach(reached) / person reached")
    for n in [n for n in names if fam(n) == "pop"]:
        print("  ", n, round(100*mean(f1[f1.ranker == n], "auc"), 1), round(100*mean(p[p.ranker == n], "auc"), 1), round(100*mean(f1[f1.ranker == n], "reached"), 1), round(100*mean(p[p.ranker == n], "reached"), 1))
    for sub, keep in (("no pop", lambda n: fam(n) != "pop"), ("rp3+ease", lambda n: fam(n) in ("rp3", "ease")), ("pop w>=365 + rp3 + ease", lambda n: fam(n) in ("rp3", "ease") or (fam(n) == "pop" and n.split("=")[1] in ("365", "540", "730", "1095", "1825", "None")))):
        g = [n for n in names if keep(n)]
        for m in ("auc", "recall@100"):
            fv = [mean(f1[f1.ranker == n], m) for n in g]; pv = [mean(p[p.ranker == n], m) for n in g]
            print(u, sub, m, len(g), "tau", round(kendalltau(fv, pv).statistic, 2))
    # cross-family pairs only
    fv = {n: mean(f1[f1.ranker == n], "auc") for n in names}; pv = {n: mean(p[p.ranker == n], "auc") for n in names}
    conc = disc = 0
    for i, a in enumerate(names):
        for b in names[i+1:]:
            if fam(a) == fam(b):
                continue
            s = np.sign(fv[a]-fv[b]) * np.sign(pv[a]-pv[b])
            conc += s > 0; disc += s < 0
    print(u, "AUC cross-family pairs concordant/discordant", conc, disc)

W = ek.load_world(D.replace("research/r0/testbed/", "") + "data/snapshots/crawl-20261017T154616.db")
T = ek.ms("2026-07-01")
for u in ("band", "label"):
    G = ek.as_of(W, T, u)
    cases = ek.fan_cases(W, G)
    tg = [t for c in cases for t in c.targets]
    ents = pd.Series(G.ents)
    print(u, "entities", len(ents), "share 'b?' pseudo", round((ents.str.startswith("b?")).mean()*100, 1), "share real label 'l'", round(ents.str.startswith("l").mean()*100, 1))
    tgs = pd.Series(tg)
    print(u, "targets", len(tgs), "pseudo", round(tgs.str.startswith("b?").mean()*100, 1), "real label", round(tgs.str.startswith("l").mean()*100, 1))
    if u == "label":
        Gb = ek.as_of(W, T, "band"); cb = {c.fan: set(c.targets) for c in ek.fan_cases(W, Gb)}
        to_b, to_l = ek.unit_of(W, "band"), ek.unit_of(W, "label")
        same = sum(1 for c in cases for t in c.targets if t.startswith("b")) / max(len(tg), 1)
        print("label targets that are a band (fallback):", round(100*same, 1), "%; label cases", len(cases), "band cases", len(cb), "shared fans", len(set(cb) & {c.fan for c in cases}))
