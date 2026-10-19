"""Amendment 2, H10: the r0-replay out-of-ego buyers, ranked over U(T) by frozen rankers."""
import sys
sys.argv = sys.argv[:1]
sys.path.insert(0, "/work/research/r1/content"); sys.path.insert(0, "/work")
import numpy as np, pandas as pd
import run as R
from lib import evalkit as ek
src = pd.read_parquet(f"{R.OUT}/page_sources.parquet")
REP = set(src[src.requester == "r0-replay"].fan.astype(int)) - set(src[src.requester != "r0-replay"].fan.astype(int)) - set(R.W.edges.fan[(R.W.edges.src == "list") & R.W.edges.key.isin(set(R.W.owned) | set(R.W.wished))])  # never on a list of the person's items
print(len(REP), "out-of-ego fans")
pct = lambda t: f"{100 * t[0]:.2f} [{100 * t[1]:.2f}, {100 * t[2]:.2f}]"
E = R.W.edges[(R.W.edges.src == "p100") & R.W.edges.fan.isin(REP)].copy()
E["ent"] = E.key.map(R.to)
KEEP = ("pop|w=60", "ctl|own", "text", "text_noband", "bandrp3", "bt+text|w=60,lam=1.0,g=2.0", "random")
for Tn, T in (("T1", "2026-07-01"), ("T2", "2026-04-01")):
    T = ek.ms(T)
    G = ek.as_of(R.W, T, "album")
    assert not (REP & set(G.fans))
    G2, cold = R.extend(G)
    G2.excluded = {G2.ent_index[R.to(k)] for k in R.W.owned if R.to(k) in G2.ent_index}
    cases = []
    for f, g in E.groupby("fan"):
        h = sorted(set(g.ent[g.t < T])); hs = set(h)
        tg = sorted({e for e in g.ent[(g.t >= T) & (g.t < T + ek.HORIZON)]} - hs)
        if len(h) >= 3 and tg: cases.append(ek.Case(int(f), h, tg, -1, T, "ooe"))
    rows = pd.concat([R.run(G2, cold, cases[i:i + 60], ek.as_of(R.W, T, "band"), "ooe", Tn) for i in range(0, len(cases), 60)])
    a = rows[rows.scope == "all"]; c = rows[rows.scope == "cold"]
    s = ek.summary(a[a.ranker == "pop|w=60"], 500)
    print(f"\n{Tn}: {len(cases)} out-of-ego cases, {s['targets']} targets; warm ceiling {pct(ek.summary(a[a.ranker == 'pop|w=all'], 500)['reached'])}, extended ceiling {pct(s['ceiling'])}")
    for n in KEEP:
        if n == "bandrp3": continue
        x = a[a.ranker == n]
        print(f"  all  {n}: R@100 {pct(ek.summary(x, 500)['recall@100'])}  minus pop|w=60 {pct(ek.paired(x, a[a.ranker == 'pop|w=60'], 'recall@100', 2000))}")
    for n in ("random", "ctl|own", "bandrp3", "bandpop|w=365", "text", "text_noband"):
        x = c[c.ranker == n]
        print(f"  cold {n}: R@100 {pct(ek.summary(x, 500)['recall@100'])}  minus bandpop|w=365 {pct(ek.paired(x, c[c.ranker == 'bandpop|w=365'], 'recall@100', 2000))}")
