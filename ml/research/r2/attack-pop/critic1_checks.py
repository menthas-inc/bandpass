"""Critic 1 checks (no crawl calls). Per pre-ship cart since 2021, strict as-of graph, one at a time:
1. unknown-date follows (date 0) count, and how many E targets rest on them;
2. ctl|feed decomposed: how many albums carry a followed-fan count, and whether ctl|feed's top-100 hits come from that
   count or from the 0.01 x pop2 tie-break; a feed-only list (unscored elsewhere);
3. placebo stratifiers that do not use follows: R30 = any fan in G has an edge to the target in the 30 days before T
   (pop2's own window term), N = released in [T-90d, T+30d) regardless of band follow."""
import sys; sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r2/attack-pop")
import numpy as np, pandas as pd
from lib import evalkit as ek
from world import load, D
from run_lib import pop2
from exposure import Exposure
W, fb, rel, prov = load()
X = Exposure(W, fb, rel)
print("follows", len(W.follows), "date 0", sum(1 for v in W.follows.values() if v == 0))
org = ek.cart_origins(W, since="2021-01-01")
rows = []
for i, o in enumerate(org):
    if o >= ek.SHIP: continue
    cs = ek.person_cases(W, "album", origins=org[i:i + 2], strict=True, post_ship=False)[:1]
    if not cs: continue
    G, c = cs[0]
    if c.origin != G.T or c.tag != "pre": continue
    T = G.T
    fol = np.array([1.0 if 0 < W.follows.get(f, 0) < T else 0.0 for f in G.fans])
    Tm = G.Tm.tocoo()
    m90f = (Tm.data >= T - 90 * ek.DAY) & (fol[Tm.row] > 0)
    cnt = np.bincount(Tm.col[m90f], minlength=len(G.ents))
    m30 = Tm.data >= T - 30 * ek.DAY
    r30 = np.bincount(Tm.col[m30], minlength=len(G.ents))
    p = pop2(G)[0]
    feed = np.log1p(cnt) + 0.01 * p / max(p.max(), 1e-9)
    feedonly = np.log1p(cnt).astype(np.float64)
    ev = {}
    for n, s in (("pop2", p), ("feed", feed), ("feedonly", feedonly)):
        ev[n] = ek.evaluate(G, [c], np.asarray(s, np.float32)[None, :], n).set_index("target")["rank"]
    # flags with date-0 follows dropped
    fol0 = {f for f, at in W.follows.items() if at < T}; fol1 = {f for f, at in W.follows.items() if 0 < at < T}
    H = set(G.hist([c.history])[0].indices)
    ncnt_cand = int(((cnt > 0) & ~np.isin(np.arange(len(G.ents)), list(H))).sum())
    for a in c.targets:
        j = G.ent_index.get(a)
        ed0 = [t for f, t in X.fe.get(a, []) if f in fol0 and t < T]
        ed1 = [t for f, t in X.fe.get(a, []) if f in fol1 and t < T]
        r = X.rel[a]
        rows.append(dict(origin=o, target=a, F90_nodate0=any(t >= T - 90 * ek.DAY for t in ed1),
                         R30=bool(j is not None and r30[j] > 0), N=r is not None and T - 90 * ek.DAY <= r < T + 30 * ek.DAY,
                         cnt=int(cnt[j]) if j is not None else 0, n_cnt_cands=ncnt_cand,
                         r_pop2=ev["pop2"].get(a), r_feed=ev["feed"].get(a), r_feedonly=ev["feedonly"].get(a)))
    print(pd.Timestamp(o, unit="ms").date(), "targets", len(c.targets), "albums with followed-fan count (non-owned)", ncnt_cand, flush=True)
pd.DataFrame(rows).to_parquet(D + "critic1_rows.parquet"); print("done")
