"""Exploratory (post-hoc, after H5's probe): the H3/H4 comparisons when every cold candidate stands for k real ones (k=3 for a
new-release generator, about 2.5x measured; k=36 for whole discographies). A cold entity counts k times when it outranks a
target; its copies are never targets. k=1 reproduces run.py.

usage: sens.py <pop variant> <bt variant> <bt+text variant>
"""
import sys
sys.argv, NAMES = sys.argv[:1], sys.argv[1:]
sys.path.insert(0, "/work/research/r1/content"); sys.path.insert(0, "/work")
import numpy as np, pandas as pd
import run as R
from lib import evalkit as ek
from lib.baselines import popularity

def scores(G2, cold, cases, name):
    H = G2.hist([c.history for c in cases]); selves = [c.self_row for c in cases]
    kv = dict(x.split("=") for x in name.split("|")[1].split(","))
    w = R.WINDOWS[kv["w"]]
    p = np.asarray(popularity(G2, H[:1], selves[:1], w)[0], np.float64)
    if name.startswith("pop|"):
        return np.broadcast_to(p, (len(cases), len(p)))
    codes, uniq = pd.factorize(G2.attrs.band.values)
    warm = ~cold
    bsum = np.bincount(codes, weights=p * warm, minlength=len(uniq)); bcnt = np.bincount(codes, weights=warm.astype(float), minlength=len(uniq))
    bt = np.where(warm, p, float(kv["lam"]) * np.where(bcnt > 0, bsum / np.maximum(bcnt, 1), 0)[codes])
    if name.startswith("bt|"):
        return np.broadcast_to(bt, (len(cases), len(p)))
    cos = R.profiles(cases, R.EF) @ R.ent_emb(G2, R.EF).T + 1
    return np.log1p(bt)[None, :] + float(kv["g"]) * cos + 1e-6

def rows(G2, cold, cases, S, k, name):
    wt = np.where(cold, k, 1.0)
    H = G2.hist([c.history for c in cases])
    out = []
    for i, c in enumerate(cases):
        s = np.array(S[i], np.float64); s[H[i].indices] = -np.inf
        if G2.excluded: s[list(G2.excluded)] = -np.inf
        for t in c.targets:
            j = G2.ent_index.get(t)
            if j is None or s[j] <= 0 or not np.isfinite(s[j]):
                rank = None
            else:
                rank = float(wt[s > s[j]].sum() + wt[:j][s[:j] == s[j]].sum())
            out.append((name, c.fan, c.origin, c.tag, t, rank, j is not None, 0, len(c.targets), np.nan))
    return pd.DataFrame(out, columns=["ranker", "fan", "origin", "tag", "target", "rank", "in_universe", "candidates", "n_targets", "auc"])

pct = lambda t: f"{100 * t[0]:.2f} [{100 * t[1]:.2f}, {100 * t[2]:.2f}]"
src = pd.read_parquet(f"{R.OUT}/page_sources.parquet"); R0 = set(src[src.requester == "round0-pages100"].fan.astype(int))
for Tn, T in (("T1", "2026-07-01"), ("T2", "2026-04-01")):
    G2, cold = R.extend(ek.as_of(R.W, ek.ms(T), "album"))
    cases = [c for c in ek.fan_cases(R.W, G2) if c.fan in R0]
    S = {n: scores(G2, cold, cases, n) for n in NAMES}
    for k in (1, 3, 36):
        rr = {n: rows(G2, cold, cases, S[n], k, n) for n in NAMES}
        a, b, h = NAMES
        print(f"fan {Tn} k={k}: R@100 pop {100 * ek.summary(rr[a], 200)['recall@100'][0]:.2f} bt {100 * ek.summary(rr[b], 200)['recall@100'][0]:.2f} bt+text {100 * ek.summary(rr[h], 200)['recall@100'][0]:.2f};"
              f" bt-pop {pct(ek.paired(rr[b], rr[a], 'recall@100', 1000))}; bt+text-pop {pct(ek.paired(rr[h], rr[a], 'recall@100', 1000))}; bt+text-bt {pct(ek.paired(rr[h], rr[b], 'recall@100', 1000))}", flush=True)
def origin_level(a, b, boot=10000):
    f = lambda r: r.assign(h=r["rank"].astype(float).fillna(np.inf) < 100).groupby("origin").h.mean()
    d = (f(a) - f(b)).values
    bs = np.random.default_rng(0).choice(d, (boot, len(d))).mean(1)
    return float(d.mean()), float(np.quantile(bs, 0.025)), float(np.quantile(bs, 0.975))

for k in (1, 3, 6):
    acc = {n: [] for n in NAMES}
    for G, c in ek.person_cases(R.W, "album"):
        if c.tag != "pre": continue
        G2, cold = R.extend(G)
        for n in NAMES:
            acc[n].append(rows(G2, cold, [c], scores(G2, cold, [c], n), k, n))
    rr = {n: pd.concat(v) for n, v in acc.items()}
    a, b, h = NAMES
    print(f"person pre-ship k={k}: R@100 pop {100 * ek.summary(rr[a], 200)['recall@100'][0]:.2f} bt {100 * ek.summary(rr[b], 200)['recall@100'][0]:.2f} bt+text {100 * ek.summary(rr[h], 200)['recall@100'][0]:.2f};"
          f" origin-level bt-pop {pct(origin_level(rr[b], rr[a]))}; bt+text-pop {pct(origin_level(rr[h], rr[a]))}; bt+text-bt {pct(origin_level(rr[h], rr[b]))}", flush=True)
