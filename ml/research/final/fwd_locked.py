"""Final report, manifest C4 (break-graph B5): fwd2.py's forward construction on locked uniform fans, unchanged but for
the bucket, the spec builder (run.py's fwd block, same seed) and the output folder. 0 calls.

    BANDPASS_OPEN_LOCKED=final ml/bin/py research/final/fwd_locked.py   -> research/final/out/fwd_locked.parquet
"""
import dataclasses, gc, hashlib, os, sys, time
assert os.environ.get("BANDPASS_OPEN_LOCKED") == "final", "the locked bucket opens once, in the final report"
sys.path.insert(0, "/work/research/r3/break-graph")
from common import *
from lib import baselines as bl
import scipy.sparse as sp

OUT = "/work/research/final/out/"; os.makedirs(OUT + "parts", exist_ok=True); DAY = ek.DAY; GAP = 72 * 3_600_000
t0 = time.time(); log = lambda *a: print(f"[{time.time() - t0:6.0f}s]", *a, flush=True)
bk = "locked"; THIN = False
W = world(); to = ek.unit_of(W, "album"); mine = {to(k) for k in W.owned}
NOW = int(W.edges.t.max()) + 1
ST = strata(W)
fans = {f for f in ST if ek.bucket(f) == bk and any(s == "uniform" for s, _ in ST[f])}
sp_path = OUT + "spec_fwd_locked.parquet"
if not os.path.exists(sp_path):   # run.py's fwd spec, verbatim
    ent = W.edges.key.map(to)
    P = W.edges[(W.edges.src == "p100") & W.edges.fan.isin(fans)].assign(ent=ent)
    lo, hi = ek.ms("2025-10-01"), ek.ms("2026-10-01")
    spec = []
    for f, g in P.groupby("fan"):
        g = g.sort_values("t"); t, es = g.t.values, g.ent.values
        cut = np.r_[0, np.flatnonzero(np.diff(t) > GAP) + 1, len(t)]
        ok = []
        for a, b in zip(cut[:-1], cut[1:]):
            if lo <= t[a] < hi:
                hist = sorted(set(es[:a]) - mine); tg = sorted(set(es[a:b]) - set(hist) - mine)
                if len(hist) >= 3 and tg:
                    ok.append((int(t[a]), hist, tg))
        if ok:
            rng = np.random.default_rng(int(hashlib.md5(f"r3-break-graph:fwd:{f}".encode()).hexdigest()[:8], 16))
            spec.append((int(f),) + ok[rng.integers(len(ok))])
    pd.DataFrame(spec, columns=["fan", "start", "history", "targets"]).to_parquet(sp_path); del P, ent; gc.collect()
spec = [(int(f), int(s), list(h), list(t)) for f, s, h, t in pd.read_parquet(sp_path).itertuples(index=False)]
start = {f: s for f, s, _, _ in spec}
e = W.edges
drop = e.fan.map(start).fillna(np.inf).values <= e.t.values   # as run.py: the case fans' edges from the cart on
W2 = dataclasses.replace(W, edges=e[~drop].reset_index(drop=True)); del e; W.edges = None; gc.collect()
log(bk, "cases", len(spec), "dropped", int(drop.sum()))

# validity of every edge: when as_of(c) starts holding it
had_from = {}
for k, at in W.owned.items():
    had_from[k] = min(had_from.get(k, np.inf), at)
for k, at in W.wished.items():
    if at > 0:
        had_from[k] = min(had_from.get(k, np.inf), at)
E = W2.edges
islist = (E.src == "list").values
vf = E.t.values.astype(np.float64).copy()
vf[islist] = np.maximum(vf[islist], E.key[islist].map(had_from).fillna(np.inf).values)
admit = pd.Series(vf[islist], index=E.fan.values[islist]).groupby(level=0).min()
pagefirst = pd.Series(E.t.values[~islist], index=E.fan.values[~islist]).groupby(level=0).min()

Gt = ek.as_of(W2, NOW, "album"); Gt.excluded = {Gt.ent_index[x] for x in mine if x in Gt.ent_index}
F, N = len(Gt.fans), len(Gt.ents)
fi = E.fan.map(Gt.fan_index); ei = E.ent.map(Gt.ent_index) if "ent" in E else E.key.map(to).map(Gt.ent_index)
ok = fi.notna().values & ei.notna().values & (E.t.values < NOW)
V = pd.DataFrame({"r": fi.values[ok].astype(np.int64), "c": ei.values[ok].astype(np.int64), "v": vf[ok], "t": E.t.values[ok].astype(np.float64)}).groupby(["r", "c"]).agg(v=("v", "min"), t=("t", "min")).reset_index()
mk = lambda x: sp.csr_matrix((x + 1.0, (V.r.values, V.c.values)), shape=(F, N))   # +1: an entry valid from 0 stays stored
Vr, Vt = mk(V.v.values), mk(V.t.values)
assert ((Vr != 0) != (Gt.X != 0)).nnz == 0 and np.array_equal(Vr.indices, Vt.indices), "validity pattern differs from today's graph"
rows_r = np.repeat(np.arange(F), np.diff(Vr.indptr)); cols_r = Vr.indices; vf_r = Vr.data - 1.0; vt_r = Vt.data - 1.0
Vc = Vr.tocsc(); Vtc = Vt.tocsc(); assert np.array_equal(Vc.indices, Vtc.indices)
rows_c = Vc.indices; vf_c = Vc.data - 1.0; vt_c = Vtc.data - 1.0; del Vt, Vtc
u_r = np.random.default_rng(0).random(Vr.nnz)   # C1: one fixed uniform per entry, the same in row and column order
Uc = sp.csr_matrix((u_r + 1.0, Vr.indices, Vr.indptr), shape=Vr.shape).tocsc(); assert np.array_equal(Uc.indices, Vc.indices); u_c = Uc.data - 1.0; del Uc
A = np.array([admit.get(f, np.inf) for f in Gt.fans]); HPF = np.array([pagefirst.get(f, np.inf) for f in Gt.fans])
del V, fi, ei, ok, vf, islist; gc.collect()
Tc = Gt.Tm.tocoo(); o = np.argsort(Tc.data, kind="stable"); tt, tcol = Tc.data[o], Tc.col[o]; del Tc, o
log("Gt fans", F, "ents", N, "entries", Vr.nnz)


def own_fast(G, H):
    """run.py's own_fast (bl.own_items vectorised; asserted equal there)."""
    bc = pd.factorize(G.attrs["band"].values)[0]; lc = pd.factorize(G.attrs["label"].values)[0]
    tie = (np.log1p(G.pop) / (10 * np.log1p(G.pop.max() + 1))).astype(np.float32)
    out = np.zeros((H.shape[0], len(G.ents)), np.float32)
    for i in range(H.shape[0]):
        idx = H[i].indices
        out[i] = np.bincount(bc[idx], minlength=bc.max() + 1)[bc] + np.bincount(lc[idx], minlength=lc.max() + 1)[lc] + tie
    return out


def walk(c, hist, fan, hp=None, strict=True, thin=None):
    """rp3 (a 0.5, b 0) and RP3* (b 0.25) on Gt as it stood at c, rows limited to fans with a page edge before hp.
    strict=False is run.py's FWD-asof: edges cut at c, but rows admitted and the person's list edges kept as of today."""
    vfr, vfc = (vf_r, vf_c) if strict else (vt_r, vt_c)
    okrow = A < c if strict else np.ones(F, bool)
    if hp is not None:
        okrow &= HPF < hp
    me = Gt.fan_index.get(fan, -1)
    vr = (vfr < c) & okrow[rows_r] if thin is None else (u_r < thin) | (rows_r == me)   # thin: today's graph, a random share of it
    deg = np.bincount(cols_r[vr], minlength=N).astype(np.float64); fdeg = np.bincount(rows_r[vr], minlength=F).astype(np.float64)
    own = me >= 0 and fdeg[me] > 0
    d = deg - 1 if own else deg
    w = np.where(d > 0, 1 / np.sqrt(np.maximum(d, 1)), 0)
    S1 = np.zeros(F)
    for j in hist:
        a, b = Vc.indptr[j], Vc.indptr[j + 1]; r = rows_c[a:b]; m = (vfc[a:b] < c) & okrow[r] if thin is None else (u_c[a:b] < thin) | (r == me)
        S1[r[m]] += w[j] / len(hist)
    if own:
        S1[me] = 0
    R = np.flatnonzero(S1)
    ln = Vr.indptr[R + 1] - Vr.indptr[R]
    idx = np.repeat(Vr.indptr[R] - np.r_[0, np.cumsum(ln)[:-1]], ln) + np.arange(ln.sum())
    m = vr[idx]
    fw = S1 * np.where(fdeg > 0, 1 / np.sqrt(np.maximum(fdeg, 1)), 0)
    sc = np.bincount(cols_r[idx][m], weights=fw[rows_r[idx][m]], minlength=N)
    return sc.astype(np.float32), (sc / np.maximum(deg, 1) ** 0.25).astype(np.float32)


def pops(c, onto):
    """window counts and decays at c on today's entry times (as run.py's pop60s), in Gm's candidate space."""
    b = np.searchsorted(tt, c); out = {}
    for wd in (7, 30, 60, 180, 365):
        a = np.searchsorted(tt, c - wd * DAY); out[f"pop{wd}"] = onto(np.bincount(tcol[a:b], minlength=N))
    for h in (30, 90):
        out[f"dec{h}"] = onto(np.bincount(tcol[:b], weights=np.exp2(-(c - tt[:b]) / (h * DAY)), minlength=N))
    return out


rows = []
months = sorted({ek.ms(pd.Timestamp(s, unit="ms", tz="UTC").to_period("M").start_time.tz_localize("UTC")) for _, s, _, _ in spec})
for m0 in months:
    pm = OUT + f"parts/fwd_{bk}_{m0}.parquet"
    if os.path.exists(pm):
        rows.append(pd.read_parquet(pm)); continue
    grp = [x for x in spec if ek.ms(pd.Timestamp(x[1], unit="ms", tz="UTC").to_period("M").start_time.tz_localize("UTC")) == m0]
    Gm = ek.as_of(W2, NOW, "album", edges=W2.edges[W2.edges.t < m0]); Gm.excluded = {Gm.ent_index[x] for x in mine if x in Gm.ent_index}
    cs = [ek.Case(f, [h for h in hist if h in Gm.ent_index], tg, Gm.fan_index.get(f, -1), s, "") for f, s, hist, tg in grp]
    cs = [c for c in cs if len(c.history) >= 3]
    idx = np.array([Gt.ent_index.get(x, -1) for x in Gm.ents]); okc = idx >= 0; Nm = len(Gm.ents)
    onto = lambda v: np.where(okc, np.asarray(v)[np.maximum(idx, 0)], 0).astype(np.float32)
    bandv = Gm.attrs["band"].values; solo = (bandv == "") | pd.Series(bandv).str.startswith("b?").values
    bc = pd.factorize(np.where(solo, np.arange(Nm).astype(str), bandv))[0]
    exc = np.zeros(Nm, bool); exc[list(Gm.excluded)] = True
    Rm = []; P0 = pops(m0, onto)
    tie = (np.log1p(Gm.pop) / (10 * np.log1p(Gm.pop.max() + 1))).astype(np.float32)
    for c0 in range(0, len(cs), 5):
        cc = cs[c0:c0 + 5]; Hm = Gm.hist([c.history for c in cc])
        S = {}
        ownv = own_fast(Gm, Hm)
        for i, c in enumerate(cc):
            hist = [Gt.ent_index[h] for h in c.history]; s = c.origin
            if THIN:
                frac = ((vf_r < s) & (A < s)[rows_r]).sum() / Vr.nnz
                r, rs = walk(NOW, hist, c.fan, thin=frac)
                S.setdefault("rp3@thin", []).append(onto(r)); S.setdefault("RP3*@thin", []).append(onto(rs)); S.setdefault("thinfrac", []).append(np.full(Nm, frac, np.float32))
                continue
            r, rs = walk(m0, hist, c.fan, None, False)
            S.setdefault("rp3@m0x", []).append(onto(r)); S.setdefault("RP3*@m0x", []).append(onto(rs))
            for tag, cut, hp in (("m0", m0, None), ("s30", s - 30 * DAY, None), ("s", s, None), ("today", NOW, None), ("s_hp", s, m0), ("today_hp", NOW, m0)):
                r, rs = walk(cut, hist, c.fan, hp)
                S.setdefault(f"rp3@{tag}", []).append(onto(r)); S.setdefault(f"RP3*@{tag}", []).append(onto(rs))
            S.setdefault("own", []).append(ownv[i])
            cnt = ownv[i] - tie; hmask = np.zeros(Nm, bool); hmask[Hm[i].indices] = True
            for tag, cut in (("m0", m0), ("s", s)):
                P = P0 if tag == "m0" else pops(cut, onto)
                for k, v in P.items():
                    S.setdefault(f"{k}@{tag}", []).append(v)
                p60 = P["pop60"]
                bsum = np.bincount(bc, weights=p60)[bc]
                S.setdefault(f"bandpop60@{tag}", []).append((bsum + p60 / (p60.max() + 1)).astype(np.float32))
                key = np.where((cnt > 0.5) & ~hmask & ~exc, cnt * 1e7 + p60, -1.0)
                order = np.argsort(-key, kind="stable")
                for k in (10, 20, 50, 100):
                    top = order[:k]; top = top[key[top] > 0]
                    v = p60.astype(np.float64); v[top] = 1e9 + key[top]
                    S.setdefault(f"merge{k}@{tag}", []).append(v)
        if THIN:
            fr = S.pop("thinfrac"); Rm.append(ek.evaluate(Gm, cc, np.stack(S["rp3@thin"]), "rp3@thin", tie_seed=0).assign(m0=m0, frac=float(np.mean([x[0] for x in fr]))))
            Rm.append(ek.evaluate(Gm, cc, np.stack(S["RP3*@thin"]), "RP3*@thin", tie_seed=0).assign(m0=m0)); del S; gc.collect(); continue
        if c0 == 0:  # the masked walk is the as-of graph's walk
            ref = np.asarray(bl.rp3beta(Gm, Hm, [c.self_row for c in cc], 0.5, 0.0)); mine_ = np.stack(S["rp3@m0x"])
            assert np.allclose(ref, mine_, rtol=1e-4, atol=1e-7 * max(ref.max(), 1e-9)), f"m0 walk differs: {np.abs(ref - mine_).max()} of {ref.max()}"
            refs = np.asarray(bl.rp3beta(Gm, Hm, [c.self_row for c in cc], 0.5, 0.25)); assert np.allclose(refs, np.stack(S["RP3*@m0x"]), rtol=1e-4, atol=1e-7 * max(refs.max(), 1e-9)), "m0 RP3*"
            Ht = Gt.hist([c.history for c in cc]); reft = np.asarray(bl.rp3beta(Gt, Ht, [Gt.fan_index.get(c.fan, -1) for c in cc], 0.5, 0.0))
            assert np.allclose(np.stack([onto(x) for x in reft]), np.stack(S["rp3@today"]), rtol=1e-4, atol=1e-7 * max(reft.max(), 1e-9)), "today walk"
            del ref, refs, reft, Ht
        for name, v in S.items():
            Rm.append(ek.evaluate(Gm, cc, np.stack(v), name, tie_seed=0).assign(m0=m0))
        del S; gc.collect()
    Rm = pd.concat(Rm); Rm.to_parquet(pm); rows.append(Rm)
    log("fwd2", pd.Timestamp(m0, unit="ms").date(), "cases", len(cs), "Gm ents", Nm)
    del Gm; gc.collect()
pd.concat(rows).to_parquet(OUT + "fwd_locked.parquet")
log("done")
