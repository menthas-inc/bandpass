"""Amendment 1: H7 (a cold list ranked own band first, then band-unit RP3) and H8 (which bands' discographies to crawl)."""
import sys
sys.argv = sys.argv[:1]
sys.path.insert(0, "/work/research/r1/content"); sys.path.insert(0, "/work")
import numpy as np, pandas as pd
import run as R
from lib import evalkit as ek
from lib.baselines import rp3beta, popularity

pct = lambda t: f"{100 * t[0]:.2f} [{100 * t[1]:.2f}, {100 * t[2]:.2f}]"
src = pd.read_parquet(f"{R.OUT}/page_sources.parquet"); R0 = set(src[src.requester == "round0-pages100"].fan.astype(int))

def cold_scores(G2, cold, cases, Gb):
    bands = G2.attrs.band.values
    codes, uniq = pd.factorize(bands); uniq = pd.Index(uniq)
    hb = np.zeros((len(cases), len(uniq)), np.float32)
    for i, c in enumerate(cases):
        for h in c.history:
            j = G2.ent_index.get(h)
            b = bands[j] if j is not None else R.BAND.get(h)
            if b in uniq: hb[i, uniq.get_loc(b)] += 1
    own = hb[:, codes]
    Hb = Gb.hist([[G2.attrs.band.get(h, R.BAND.get(h, "")) if h in G2.ent_index else R.BAND.get(h, "") for h in c.history] for c in cases])
    sb = rp3beta(Gb, Hb, [Gb.fan_index.get(c.fan, -1) if c.fan != R.W.person else -1 for c in cases], 0.5, 0.25)
    bi = np.array([Gb.ent_index.get(b, -1) for b in bands])
    br = np.where(bi[None, :] >= 0, sb[:, np.maximum(bi, 0)], 0).astype(np.float64)
    p = np.asarray(popularity(G2, np.zeros((1, 1)), [0], 365)[0], np.float64)
    warm = ~cold
    bsum = np.bincount(codes, weights=p * warm, minlength=len(uniq)); bcnt = np.bincount(codes, weights=warm.astype(float), minlength=len(uniq))
    bp = np.where(bcnt > 0, bsum / np.maximum(bcnt, 1), 0)[codes]
    tie = (np.log1p(G2.pop) / (10 * np.log1p(G2.pop.max() + 1)))[None, :]
    big = br.max(1, keepdims=True) * 2 + 1
    return {"ctl|own": own + tie + 1e-6, "bandrp3": br, "bandpop|w=365": np.broadcast_to(bp, br.shape), "own>rp3": own * big + br + 1e-6}

def rows(G2, cold, cases, S, k, name):
    wt = np.where(cold, k, 1.0)
    out = []
    excl = np.zeros(len(G2.ents), bool); excl[list(G2.excluded)] = True; excl |= ~cold
    H = G2.hist([c.history for c in cases])
    for i, c in enumerate(cases):
        s = np.array(S[i], np.float64); s[H[i].indices] = -np.inf; s[excl] = -np.inf
        for t in c.targets:
            j = G2.ent_index[t]
            rank = None if s[j] <= 0 or not np.isfinite(s[j]) else float(wt[s > s[j]].sum() + wt[:j][s[:j] == s[j]].sum())
            out.append((name, c.fan, c.origin, c.tag, t, rank, True, 0, len(c.targets), np.nan))
    return pd.DataFrame(out, columns=["ranker", "fan", "origin", "tag", "target", "rank", "in_universe", "candidates", "n_targets", "auc"])

def origin_level(a, b, boot=10000):
    f = lambda r: r.assign(h=r["rank"].astype(float).fillna(np.inf) < 100).groupby("origin").h.mean()
    d = (f(a) - f(b)).values
    bs = np.random.default_rng(0).choice(d, (boot, len(d))).mean(1)
    return float(d.mean()), float(np.quantile(bs, 0.025)), float(np.quantile(bs, 0.975))

NAMES = ("ctl|own", "bandrp3", "bandpop|w=365", "own>rp3")
print("## H7, fan task, cold-only R@100 (round0-pages100 val fans; all pages100 val fans in brackets of the second line)\n")
for Tn, T in (("T1", "2026-07-01"), ("T2", "2026-04-01"), ("T3", "2026-01-01")):
    T = ek.ms(T)
    G2, cold = R.extend(ek.as_of(R.W, T, "album"))
    Gb = ek.as_of(R.W, T, "band")
    allc = ek.fan_cases(R.W, G2)
    for label, pop in (("r0", [c for c in allc if c.fan in R0]), ("all", allc)):
        cc = [ek.Case(c.fan, c.history, [t for t in c.targets if t in G2.ent_index and cold[G2.ent_index[t]]], c.self_row, c.origin, c.tag) for c in pop]
        cc = [c for c in cc if c.targets]
        S = {}
        for i in range(0, len(cc), 60):
            part = cold_scores(G2, cold, cc[i:i + 60], Gb)
            for n in NAMES: S.setdefault(n, []).append(np.asarray(part[n]))
        S = {n: np.vstack(v) for n, v in S.items()}
        for k in (1, 3):
            rr = {n: rows(G2, cold, cc, S[n], k, n) for n in NAMES}
            v = " ".join(f"{n} {100 * ek.summary(rr[n], 200)['recall@100'][0]:.2f}" for n in NAMES)
            print(f"{Tn} {label} k={k} cases {len(cc)} targets {sum(len(c.targets) for c in cc)}: {v}; own>rp3 - bandrp3 {pct(ek.paired(rr['own>rp3'], rr['bandrp3'], 'recall@100', 2000))};"
                  f" own>rp3 - ctl|own {pct(ek.paired(rr['own>rp3'], rr['ctl|own'], 'recall@100', 2000))}", flush=True)

print("\n## H7 and H8, the person, pre-ship\n")
acc = {k: {n: [] for n in NAMES} for k in (1, 3)}
h8 = []
for G, c in ek.person_cases(R.W, "album"):
    if c.tag != "pre": continue
    G2, cold = R.extend(G)
    Gb = ek.as_of(R.W, c.origin, "band")
    ctc = [t for t in c.targets if t in G2.ent_index and cold[G2.ent_index[t]]]
    if ctc:
        cc = ek.Case(c.fan, c.history, ctc, -1, c.origin, c.tag)
        S = cold_scores(G2, cold, [cc], Gb)
        for k in (1, 3):
            for n in NAMES: acc[k][n].append(rows(G2, cold, [cc], S[n], k, n))
    # H8: every cold target (in C(T) or not), its band's rank by the person's band RP3 and by band popularity
    allcold = [t for t in c.targets if t not in G.ent_index]
    Hb = Gb.hist([[R.BAND.get(h, "") for h in c.history]])
    sb = rp3beta(Gb, Hb, [-1], 0.5, 0.25)[0]
    order_rp3 = {Gb.ents[j]: r for r, j in enumerate(np.argsort(-sb, kind="stable")) if sb[j] > 0}
    order_pop = {Gb.ents[j]: r for r, j in enumerate(np.argsort(-Gb.pop, kind="stable"))}
    for t in allcold:
        b = R.BAND.get(t, "?")
        h8.append((c.origin, t, order_rp3.get(b, np.inf), order_pop.get(b, np.inf), b in {R.BAND.get(h) for h in c.history}))
for k in (1, 3):
    rr = {n: pd.concat(v) for n, v in acc[k].items()}
    v = " ".join(f"{n} {100 * ek.summary(rr[n], 200)['recall@100'][0]:.2f}" for n in NAMES)
    print(f"person k={k} targets {len(rr['bandrp3'])} in {rr['bandrp3'].origin.nunique()} origins: {v}; origin-level own>rp3 - bandpop {pct(origin_level(rr['own>rp3'], rr['bandpop|w=365']))};"
          f" own>rp3 - bandrp3 {pct(origin_level(rr['own>rp3'], rr['bandrp3']))}")
D = pd.DataFrame(h8, columns=["origin", "target", "r_rp3", "r_pop", "own"])
print(f"\nH8: {len(D)} pre-ship cold album targets over {D.origin.nunique()} origins; band in G {np.isfinite(D.r_pop).mean():.1%}; own band {D.own.mean():.1%}")
for N in (300, 1000, 3000):
    g = D.assign(a=D.r_rp3 < N, b=D.r_pop < N).groupby("origin")[["a", "b"]].mean()
    d = (g.a - g.b).values
    bs = np.random.default_rng(0).choice(d, (10000, len(d))).mean(1)
    print(f"N={N}: top-N by person band RP3 cover {100 * g.a.mean():.1f}%, by band popularity {100 * g.b.mean():.1f}%; difference {100 * d.mean():.1f} [{100 * np.quantile(bs, .025):.1f}, {100 * np.quantile(bs, .975):.1f}] (origin-level)")
