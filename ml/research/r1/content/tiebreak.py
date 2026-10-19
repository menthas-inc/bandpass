"""Exploratory: H11 with own>text replaced by own>random (own band, then a random tie-break), to size evalkit's index tie-break (albums sort before standalone tracks). The column labelled own>text is own>random."""
import sys
sys.argv = sys.argv[:1]
sys.path.insert(0, "/work/research/r1/content"); sys.path.insert(0, "/work")
import numpy as np, pandas as pd
import run as R
from lib import evalkit as ek
pct = lambda t: f"{100 * t[0]:.2f} [{100 * t[1]:.2f}, {100 * t[2]:.2f}]"
src = pd.read_parquet(f"{R.OUT}/page_sources.parquet")
R0 = set(src[src.requester == "round0-pages100"].fan.astype(int))
OOE = set(src[src.requester == "r0-replay"].fan.astype(int)) - set(src[src.requester != "r0-replay"].fan.astype(int)) - set(R.W.edges.fan[(R.W.edges.src == "list") & R.W.edges.key.isin(set(R.W.owned) | set(R.W.wished))])
E = R.W.edges[(R.W.edges.src == "p100") & R.W.edges.fan.isin(OOE)].copy(); E["ent"] = E.key.map(R.to)

def hbands(c, G2):
    return {G2.attrs.band.iloc[G2.ent_index[h]] if h in G2.ent_index else R.BAND.get(h, "") for h in c.history}

def score_rows(G2, cold, cases):
    """Cold-only rows (cold targets among C(T)) for random, text, text_noband, ctl|own, own>text; plus each target's own-band flag."""
    bands = G2.attrs.band.values
    codes, uniq = pd.factorize(bands); uniq = pd.Index(uniq)
    excl = np.zeros(len(G2.ents), bool); excl[list(G2.excluded)] = True; excl |= ~cold
    Mf, Mt = R.ent_emb(G2, R.EF), R.ent_emb(G2, R.ET)
    out = []
    for i0 in range(0, len(cases), 60):
        cs = cases[i0:i0 + 60]
        cf = R.profiles(cs, R.EF) @ Mf.T + 1; ct = R.profiles(cs, R.ET) @ Mt.T + 1
        H = G2.hist([c.history for c in cs])
        rnd = np.random.default_rng(i0).random(cf.shape) + 1e-6
        for i, c in enumerate(cs):
            hb = hbands(c, G2)
            cnt = pd.Series([b for b in (G2.attrs.band.iloc[G2.ent_index[h]] if h in G2.ent_index else R.BAND.get(h, "") for h in c.history)]).value_counts()
            own = np.array([cnt.get(b, 0) for b in uniq], float)[codes]
            S = {"random": rnd[i], "text": cf[i], "text_noband": ct[i], "ctl|own": own + 1e-6 + 1e-9 * (np.arange(len(own)) == -1), "own>text": own * 3 + 2 * rnd[i] + 1e-6}
            for n, s in S.items():
                s = np.array(s, np.float64); s[H[i].indices] = -np.inf; s[excl] = -np.inf
                for t in c.targets:
                    j = G2.ent_index[t]
                    rank = int((s > s[j]).sum() + (s[:j] == s[j]).sum())
                    out.append((n, c.fan, c.origin, c.tag, t, rank, True, 0, len(c.targets), np.nan, bands[j] in hb))
    return pd.DataFrame(out, columns=["ranker", "fan", "origin", "tag", "target", "rank", "in_universe", "candidates", "n_targets", "auc", "own"])

def report(label, D, person=False):
    g = lambda n, own=None: D[(D.ranker == n) & ((D.own == own) if own is not None else True)]
    pr = (lambda a, b: pct(origin_level(a, b))) if person else (lambda a, b: pct(ek.paired(a, b, "recall@100", 2000)))
    no = D[(D.ranker == "random") & ~D.own]
    print(f"{label}: cold targets {len(g('random'))}, not own band {len(no)} ({len(no) / max(len(g('random')), 1):.0%});"
          f" (a) non-own targets: text {100 * (g('text', False)['rank'] < 100).mean():.2f} noband {100 * (g('text_noband', False)['rank'] < 100).mean():.2f} random {100 * (no['rank'] < 100).mean():.2f};"
          f" text-random {pr(g('text', False), no)}; noband-random {pr(g('text_noband', False), no)};"
          f" (b) own>text {100 * (g('own>text')['rank'] < 100).mean():.2f} ctl|own {100 * (g('ctl|own')['rank'] < 100).mean():.2f}, diff {pr(g('own>text'), g('ctl|own'))}", flush=True)

def origin_level(a, b, boot=10000):
    f = lambda r: r.assign(h=r["rank"] < 100).groupby("origin").h.mean()
    d = (f(a) - f(b)).dropna().values
    bs = np.random.default_rng(0).choice(d, (boot, len(d))).mean(1)
    return float(d.mean()), float(np.quantile(bs, 0.025)), float(np.quantile(bs, 0.975))

for Tn, T in (("T1", "2026-07-01"),):
    T = ek.ms(T)
    G2, cold = R.extend(ek.as_of(R.W, T, "album"))
    coldc = lambda cs: [c for c in (ek.Case(c.fan, c.history, [t for t in c.targets if t in G2.ent_index and cold[G2.ent_index[t]]], c.self_row, c.origin, c.tag) for c in cs) if c.targets]
    fan = coldc([c for c in ek.fan_cases(R.W, G2) if c.fan in R0])
    report(f"in-ego r0 fans {Tn}", score_rows(G2, cold, fan))
    if Tn == "T3": continue
    G2.excluded = {G2.ent_index[R.to(k)] for k in R.W.owned if R.to(k) in G2.ent_index}
    oo = []
    for f, g in E.groupby("fan"):
        h = sorted(set(g.ent[g.t < T])); hs = set(h)
        tg = sorted({e for e in g.ent[(g.t >= T) & (g.t < T + ek.HORIZON)]} - hs)
        if len(h) >= 3 and tg: oo.append(ek.Case(int(f), h, tg, -1, T, "ooe"))
    report(f"out of ego {Tn}", score_rows(G2, cold, coldc(oo)))
P = []
raise SystemExit
for G, c in ek.person_cases(R.W, "album"):
    if c.tag != "pre": continue
    G2, cold = R.extend(G)
    cc = ek.Case(c.fan, c.history, [t for t in c.targets if t in G2.ent_index and cold[G2.ent_index[t]]], -1, c.origin, c.tag)
    if cc.targets: P.append(score_rows(G2, cold, [cc]))
report("person pre-ship (origin-level)", pd.concat(P), person=True)
