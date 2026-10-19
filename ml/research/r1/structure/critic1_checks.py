"""Critic 1's reruns on structure's saved rows (no new ranker runs, 0 calls).

    ml/bin/py research/r1/structure/critic1_checks.py
"""
import sqlite3, sys
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from scipy.stats import kendalltau
from lib import evalkit as ek

D = "research/r1/structure/"
con = sqlite3.connect("file:data/snapshots/crawl-20261017T184704.db?mode=ro", uri=True)
R0 = {int(x[0]) for x in con.execute("select json_extract(r.params,'$.fan_id') from responses r join jobs j on j.response_id = r.id "
                                     "where j.requester = 'round0-pages100' and r.outcome = 'ok' and r.endpoint = 'collection_items'")}
RP, P2, P1 = "rp3|a=0.75,b=0.0", "pop2|w=30,g=2", "pop|w=730"
TW = "shuf-rp3|a=0.75,b=0.0"
c = lambda t: f"{100 * t[0]:+.2f} [{100 * t[1]:+.2f}, {100 * t[2]:+.2f}]"


def origin_paired(a, b, m, boot=4000, seed=0):
    ma, mb = ek.case_metrics(a).set_index("origin")[m], ek.case_metrics(b).set_index("origin")[m]
    d = (ma - mb.reindex(ma.index)).dropna()
    rnd = np.random.default_rng(seed)
    B = np.array([d.values[rnd.integers(0, len(d), len(d))].mean() for _ in range(boot)])
    return (float(d.mean()), float(np.quantile(B, .025)), float(np.quantile(B, .975))), d


def rows(folder, kind, unit, names):
    out = []
    for k in (kind, "ctl_" + kind):
        d = pd.read_parquet(f"{D}{folder}/{k}_{unit}.parquet")
        out.append(d[d.ranker.isin(names)])
    return pd.concat(out)


# A. person, band: the walk against its shuffled twin and both popularities, per origin
pb = rows("out_s_T1", "person", "band", None or [RP, P2, P1, TW])
pb = pb[pb.tag == "pre"]
by = {n: g for n, g in pb.groupby("ranker")}
print("## A. Person, band, pre-ship, strict, R@100, origin-level\n")
for o in (P2, P1, TW):
    t, d = origin_paired(by[RP], by[o], "recall@100")
    print(f"- {RP} minus {o}: {c(t)}; per origin: " + ", ".join(f"{pd.Timestamp(i, unit='ms').date()} {100 * v:+.1f}" for i, v in d.items()))
print()

# B. transfer at band with the popularity families in the set (point tau; and the sign of family-best minus pop2)
fan = pd.read_parquet(f"{D}out_s_T1/fan_band.parquet"); fan = pd.concat([fan, pd.read_parquet(f"{D}out_s_T1/ctl_fan_band.parquet")[fan.columns]])
fan = fan[fan.fan.isin(R0)]
per = pd.concat([pd.read_parquet(f"{D}out_s_T1/person_band.parquet"), pd.read_parquet(f"{D}out_s_T1/ctl_person_band.parquet")])
per = per[per.tag == "pre"]
names = sorted(set(fan.ranker) & set(per.ranker))
fm = {n: ek.case_metrics(g)["recall@100"].mean() for n, g in fan[fan.ranker.isin(names)].groupby("ranker")}
pm = {n: ek.case_metrics(g)["recall@100"].mean() for n, g in per[per.ranker.isin(names)].groupby("ranker")}
print("## B. Transfer at band, R@100, fan R0 T1 vs person pre-ship (point tau)\n")
for fams in (("rp3", "ease"), ("rp3", "ease", "pop", "pop2"), ("pop", "pop2", "rp3"), ("pop", "pop2"), None):
    ns = [n for n in names if fams is None or n.split("|")[0] in fams]
    print(f"- {('+'.join(fams) if fams else 'every shared config')} ({len(ns)}): tau {kendalltau([fm[n] for n in ns], [pm[n] for n in ns]).statistic:.2f}")
# does the fan task's best config pick the person's best?
top = sorted(names, key=lambda n: -fm[n])[:10]
print("\nFan task's top 10 configs by R@100 and their person R@100 (person's best: "
      f"`{max(names, key=lambda n: pm[n])}` {100 * max(pm.values()):.2f}; pop2 {100 * pm[P2]:.2f}):\n")
for n in top:
    print(f"- `{n}` fan {100 * fm[n]:.2f}, person {100 * pm[n]:.2f}")
print()

# C. fan task: the margin by closeness s (the person-likeness of the fan), R0 strict, T1-T3 pooled into quartiles per cutoff
print("## C. Fan task, band, rp3 minus pop2 R@100 by closeness quartile (R0, strict; quartiles cut per cutoff)\n")
print("| cutoff | q1 (least close) | q2 | q3 | q4 (closest) |\n|---|---|---|---|---|")
allq = {q: [] for q in range(4)}
for k, f in (("T1", "out_s_T1"), ("T2", "out_s_T2"), ("T3", "out_s_T3")):
    d = rows(f, "fan", "band", [RP, P2]); d = d[d.fan.isin(R0)]
    cv = pd.read_parquet(f"{D}{f}/cov_band.parquet"); cv = cv[cv.fan.isin(set(d.fan))]
    q = pd.qcut(cv.s.rank(method="first"), 4, labels=False); qf = dict(zip(cv.fan, q))
    cells = []
    for i in range(4):
        fs = {x for x, v in qf.items() if v == i}
        a, b = d[(d.ranker == RP) & d.fan.isin(fs)], d[(d.ranker == P2) & d.fan.isin(fs)]
        t = ek.paired(a, b, "recall@100", 2000)
        cells.append(c(t) + f" n={len(fs)} s~{int(cv.s[q == i].median())}")
        diff = ek.case_metrics(a).set_index("fan")["recall@100"] - ek.case_metrics(b).set_index("fan")["recall@100"]
        allq[i] += list(diff.values)
    print(f"| {k} | " + " | ".join(cells) + " |")
print("\nPooled per-case means (not a fan-clustered interval; fans repeat across cutoffs): " +
      ", ".join(f"q{i + 1} {100 * np.mean(v):+.2f} (n={len(v)})" for i, v in allq.items()))
cv1 = pd.read_parquet(f"{D}out_s_T1/cov_band.parquet")
print(f"\nCloseness s of R0 strict band cases at T1: median {cv1[cv1.fan.isin(R0)].s.median():.0f}, max {cv1[cv1.fan.isin(R0)].s.max()}.")
print()

# D. NEW population with this round's frozen config against the stronger popularity (the report only shows round 0's configs on NEW)
print("## D. NEW population, rp3(0.75, 0) against pop2(w=30, g=2) and the twin, R@100, strict\n")
for k, f in (("T1", "out_s_T1"), ("T2", "out_s_T2"), ("T3", "out_s_T3")):
    d = rows(f, "fan", "band", [RP, P2, TW]); d = d[~d.fan.isin(R0)]
    g = {n: x for n, x in d.groupby("ranker")}
    print(f"- {k} (cases {g[RP].fan.nunique()}): vs pop2 {c(ek.paired(g[RP], g[P2], 'recall@100', 2000))}; vs twin {c(ek.paired(g[RP], g[TW], 'recall@100', 2000))}")
print()

# E. overlap of the fan cases across cutoffs (how independent is T2/T3 replication?)
fs = {}
for k, f in (("T1", "out_s_T1"), ("T2", "out_s_T2"), ("T3", "out_s_T3")):
    cv = pd.read_parquet(f"{D}{f}/cov_band.parquet"); fs[k] = set(cv.fan) & R0
print("## E. R0 band cases shared across cutoffs\n")
print(f"- T1 {len(fs['T1'])}, T2 {len(fs['T2'])}, T3 {len(fs['T3'])}; T2 in T1 {len(fs['T2'] & fs['T1'])}, T3 in T1 {len(fs['T3'] & fs['T1'])}, in all three {len(fs['T1'] & fs['T2'] & fs['T3'])}")
