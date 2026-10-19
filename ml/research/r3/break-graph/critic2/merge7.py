"""critic 2: (a) own-shelf merges with a pop7 / pop30 / dec30 tail at s, the merge's tuning the hand-off promises but B3 did not run;
(b) spot check that fwd2's strict masked walk at s equals bl.rp3beta on an independent as_of(s). 0 calls.
    ml/bin/py research/r3/break-graph/critic2/merge7.py train -> out/critic2_merge7_train.parquet"""
import dataclasses, gc, sys
sys.path.insert(0, "/work/research/r3/break-graph")
from common import *
from lib import baselines as bl
OUT = D + "out/"; DAY = ek.DAY
bk = sys.argv[1]
W = world(); to = ek.unit_of(W, "album"); mine = {to(k) for k in W.owned}
NOW = int(W.edges.t.max()) + 1
spec = [(int(f), int(s), list(h), list(t)) for f, s, h, t in pd.read_parquet(OUT + f"spec_fwd_{bk}.parquet").itertuples(index=False)]
start = {f: s for f, s, _, _ in spec}
e = W.edges; drop = e.fan.map(start).fillna(np.inf).values <= e.t.values
W2 = dataclasses.replace(W, edges=e[~drop].reset_index(drop=True)); del e; W.edges = None; gc.collect()
Gt = ek.as_of(W2, NOW, "album"); N = len(Gt.ents)
Tc = Gt.Tm.tocoo(); o = np.argsort(Tc.data, kind="stable"); tt, tcol = Tc.data[o], Tc.col[o]; del Tc, o
def own_fast(G, H):
    bc = pd.factorize(G.attrs["band"].values)[0]; lc = pd.factorize(G.attrs["label"].values)[0]
    out = np.zeros((H.shape[0], len(G.ents)), np.float32)
    for i in range(H.shape[0]):
        idx = H[i].indices
        out[i] = np.bincount(bc[idx], minlength=bc.max() + 1)[bc] + np.bincount(lc[idx], minlength=lc.max() + 1)[lc]
    return out
rows = []; checked = 0
months = sorted({ek.ms(pd.Timestamp(s, unit="ms", tz="UTC").to_period("M").start_time.tz_localize("UTC")) for _, s, _, _ in spec})
for m0 in months:
    grp = [x for x in spec if ek.ms(pd.Timestamp(x[1], unit="ms", tz="UTC").to_period("M").start_time.tz_localize("UTC")) == m0]
    Gm = ek.as_of(W2, NOW, "album", edges=W2.edges[W2.edges.t < m0]); Gm.excluded = {Gm.ent_index[x] for x in mine if x in Gm.ent_index}
    cs = [ek.Case(f, [h for h in hist if h in Gm.ent_index], tg, Gm.fan_index.get(f, -1), s, "") for f, s, hist, tg in grp]
    cs = [c for c in cs if len(c.history) >= 3]
    idx = np.array([Gt.ent_index.get(x, -1) for x in Gm.ents]); okc = idx >= 0; Nm = len(Gm.ents)
    onto = lambda v: np.where(okc, np.asarray(v)[np.maximum(idx, 0)], 0).astype(np.float64)
    exc = np.zeros(Nm, bool); exc[list(Gm.excluded)] = True
    for c0 in range(0, len(cs), 5):
        cc = cs[c0:c0 + 5]; Hm = Gm.hist([c.history for c in cc]); ownv = own_fast(Gm, Hm); S = {}
        for i, c in enumerate(cc):
            s = c.origin; b = np.searchsorted(tt, s)
            P = {f"pop{w}": onto(np.bincount(tcol[np.searchsorted(tt, s - w * DAY):b], minlength=N)) for w in (7, 30)}
            P["dec30"] = onto(np.bincount(tcol[:b], weights=np.exp2(-(s - tt[:b]) / (30 * DAY)), minlength=N))
            cnt = ownv[i]; hm = np.zeros(Nm, bool); hm[Hm[i].indices] = True
            for pn, p in P.items():
                key = np.where((cnt > 0.5) & ~hm & ~exc, cnt * 1e7 + p, -1.0); order = np.argsort(-key, kind="stable")
                for k in (20, 50, 100, 200):
                    top = order[:k]; top = top[key[top] > 0]; v = p.copy(); v[top] = 1e9 + key[top]
                    S.setdefault(f"m{k}_{pn}", []).append(v)
        for n, v in S.items():
            rows.append(ek.evaluate(Gm, cc, np.stack(v), n, tie_seed=0).assign(m0=m0))
    if checked < 6:  # strict walk at s against an independent as_of(s)
        for c in cs[:2]:
            Gs = ek.as_of(W2, c.origin, "album", edges=W2.edges[W2.edges.t < c.origin])
            h = [x for x in c.history if x in Gs.ent_index]
            r = np.asarray(bl.rp3beta(Gs, Gs.hist([h]), [Gs.fan_index.get(c.fan, -1)], 0.5, 0.0))[0]
            ix = np.array([Gs.ent_index.get(x, -1) for x in Gm.ents]); v = np.where(ix >= 0, r[np.maximum(ix, 0)], 0)
            ev = ek.evaluate(Gm, [c], v[None], "rp3@s_indep", tie_seed=0).assign(m0=m0, hist_lost=len(c.history) - len(h)); rows.append(ev); checked += 1
            del Gs; gc.collect()
    print("month", pd.Timestamp(m0, unit="ms").date(), len(cs), flush=True)
    del Gm; gc.collect()
pd.concat(rows).to_parquet(OUT + f"critic2_merge7_{bk}.parquet"); print("done")
