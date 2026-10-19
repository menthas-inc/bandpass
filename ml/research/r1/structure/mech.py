"""Mechanism: why the walk collapses to popularity in an ego graph. Per album validation case (strict, T1, T2, T3):
the share of graph fans one step away (co-buyers of the case's history), the Spearman correlation of RP3(0.5, 0)
and all-time popularity over the walk's support, and the overlap of their top 100. For the person at each origin too.

    ml/bin/py research/r1/structure/mech.py > research/r1/structure/mech.md
"""
import sys; sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from scipy.stats import spearmanr
from lib import evalkit as ek, baselines as bl

W = ek.load_world("data/snapshots/crawl-20261017T184704.db")


def stats(G, cases):
    H = G.hist([c.history for c in cases])
    selves = [c.self_row for c in cases]
    S = bl.rp3beta(G, H, selves, 0.5, 0.0)
    P = np.asarray(bl.popularity(G, H, selves, 60))
    reach1 = np.asarray(((H @ G.X.T) > 0).sum(1)).ravel() / G.X.shape[0]
    out = []
    for i, c in enumerate(cases):
        s = S[i].copy(); s[H[i].indices] = -1
        sup = s > 0
        rho = spearmanr(s[sup], G.pop[sup]).statistic if sup.sum() > 2 else np.nan
        top_r = set(np.argsort(-s)[:100]); p = P[i].copy(); p[H[i].indices] = -1
        top_p = set(np.argsort(-p)[:100])
        out.append((reach1[i], sup.mean(), rho, len(top_r & top_p) / 100))
    return pd.DataFrame(out, columns=["cobuyers_share", "support_share", "spearman_rp3_pop", "top100_overlap_pop60"])


print("# Mechanism: the walk against popularity in the ego graph\n")
print("| case set | cutoff | n | co-buyers / graph fans | walk support / entities | Spearman(rp3, pop) | top-100 overlap with pop w=60 |")
print("|---|---|---|---|---|---|---|")
for T in ("2026-07-01", "2026-04-01", "2026-01-01"):
    G = ek.as_of(W, ek.ms(T), "album", strict=True)
    d = stats(G, ek.fan_cases(W, G))
    print(f"| fans (album, strict) | {T} | {len(d)} | " + " | ".join(f"{d[c].median():.2f} (IQR {d[c].quantile(.25):.2f}-{d[c].quantile(.75):.2f})" for c in d.columns) + " |")
rows = []
for G, c in ek.person_cases(W, "album", strict=True):
    d = stats(G, [c])
    rows.append((pd.Timestamp(c.origin, unit="ms").date(), c.tag, *d.iloc[0].values))
print()
print("| person origin | tag | co-buyers / graph fans | walk support | Spearman(rp3, pop) | top-100 overlap |\n|---|---|---|---|---|---|")
for r in rows:
    print(f"| {r[0]} | {r[1]} | " + " | ".join(f"{x:.2f}" for x in r[2:]) + " |")
