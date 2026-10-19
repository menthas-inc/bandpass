"""S7: the 012 port's candidate cut on every album validation fan at T1, non-strict (round 0 used 40 fans).
Per case: targets in the pool before the cut and after it (top 1,000 by the prior), each feature's share of the
prior's variance in the pool; and which feature, removed from the prior, changes the cut most.

    ml/bin/py research/r1/structure/port_verify.py > research/r1/structure/port_verify.md
"""
import sys; sys.path.insert(0, "/work")
import numpy as np
from lib import evalkit as ek
import lib.port012 as P
W = ek.load_world("data/snapshots/crawl-20261017T184704.db")
G = ek.as_of(W, ek.ms("2026-07-01"), "album")
cases = ek.fan_cases(W, G)
m = P.Port012(W, G, W.follows)
names = [n for n in m.names if n != "pop"]
tot = before = after = 0
var, keep_wo = [], {n: 0 for n in names}
keep_only = {n: 0 for n in names}
ex_share, after_ex, after_ex_walk = [], 0, 0
EX = np.array(sorted(G.excluded))
per_case = []
for c in cases:
    hist = [G.ent_index[e] for e in c.history]
    E, R = m._rows(c.self_row, hist, None, 10**9, [], None)
    tg = {G.ent_index[t] for t in c.targets if t in G.ent_index}
    prior = np.delete(R, 1, 1)
    order = np.lexsort((E, -prior.sum(1)))[:P.SCORE_CANDIDATES]
    cut = set(E[order].tolist())
    b, a = len(tg & set(E.tolist())), len(tg & cut)
    # the person's entities are never candidates in the fan task (G.excluded); the port's cut does not know that
    ex_share.append(np.isin(E[order], EX).mean())
    ok_ = ~np.isin(E, EX)
    o2 = np.lexsort((E[ok_], -prior[ok_].sum(1)))[:P.SCORE_CANDIDATES]
    after_ex += len(tg & set(E[ok_][o2].tolist()))
    o3 = np.lexsort((E[ok_], -prior[ok_][:, 0]))[:P.SCORE_CANDIDATES]
    after_ex_walk += len(tg & set(E[ok_][o3].tolist()))
    before += b; after += a; tot += len(c.targets)
    per_case.append((b / len(c.targets), a / len(c.targets)))
    v = np.var(prior, 0); var.append(v / max(np.var(prior.sum(1)), 1e-12))
    for i, n in enumerate(names):  # the cut without feature i: targets kept
        o = np.lexsort((E, -(prior.sum(1) - prior[:, i])))[:P.SCORE_CANDIDATES]
        keep_wo[n] += len(tg & set(E[o].tolist()))
        o = np.lexsort((E, -prior[:, i]))[:P.SCORE_CANDIDATES]  # the cut by this feature alone
        keep_only[n] += len(tg & set(E[o].tolist()))
pc = np.array(per_case)
rnd = np.random.default_rng(0)
B = np.array([pc[rnd.integers(0, len(pc), len(pc))].mean(0) for _ in range(2000)])
print(f"# S7: the 012 port's cut, every album validation fan at T1 (non-strict)\n")
print(f"{len(cases)} cases, {tot} targets.\n")
print(f"- targets in the pool before the cut: {100 * before / tot:.1f}% (pooled); per-case mean {100 * pc[:, 0].mean():.1f} [{100 * np.quantile(B[:, 0], .025):.1f}, {100 * np.quantile(B[:, 0], .975):.1f}]")
print(f"- after the 1,000 cut: {100 * after / tot:.1f}% (pooled); per-case mean {100 * pc[:, 1].mean():.1f} [{100 * np.quantile(B[:, 1], .025):.1f}, {100 * np.quantile(B[:, 1], .975):.1f}]")
print("- each feature's variance / the prior's variance in the pool (mean over cases): " + ", ".join(f"{n} {x:.3f}" for n, x in zip(names, np.mean(var, 0))))
print("- targets kept by the cut when the feature is left out of the prior (pooled %): " + ", ".join(f"{n} {100 * k / tot:.1f}" for n, k in keep_wo.items()))
print("- targets kept by a cut on the feature alone (pooled %): " + ", ".join(f"{n} {100 * k / tot:.1f}" for n, k in keep_only.items()))
print(f"- share of the 1,000 cut that is the person's own entities (removed later by evalkit): mean {100 * np.mean(ex_share):.1f}%")
print(f"- after a cut that first drops the person's entities: {100 * after_ex / tot:.1f}% (pooled); by the walk alone: {100 * after_ex_walk / tot:.1f}%")
