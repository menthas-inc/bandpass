"""Prereg addendum 2 (A1, A2, A4, A5, and A3's RP3 grid), 0 calls.

    ml/bin/py research/r3/fix-012/r4.py rh|rhc|tc
      -> out/r4_<mode>.parquet      evaluate rows of the lists below (all targets; the analysis takes the subsets)
         out/r4kind_<mode>.parquet  per (fan, origin, target): known / new / out, the first edge age at T
         out/r4grid_<mode>.parquet  RP3 alpha x b (uniform cases only)

Lists (history-band albums = albums whose band is the band of an in-graph history album; |m = those scored 0):
  012f, 012f|m, rp3b{0.1,0.2,0.25}|m, rp3b0.2, blend (= blend_test.py), 012rr0 / 012rr (+|m): 012's features over RP3 b 0.2's
  top 3,000 (012f's weights as fitted / refit on RP3's top 400 per training case), ob / ob_new / ob_pop / ob_cnt: the
  history-band albums alone in four orders, two100 / two20: RP3|m top 80 + ob top 20 (16 + 4)."""
import os
for v in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "MKL_NUM_THREADS"):
    os.environ.setdefault(v, "3")  # the VM is oversubscribed (r3-age-route: 4 threads per container ran 5x faster)
import copy, dataclasses, gc, pickle, sys, time
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r3/fix-012")
sys.path.insert(0, "/work/research/r2/pop-ship"); sys.path.insert(0, "/work/research/r2/pop-ship/r2b")
import numpy as np, pandas as pd, scipy.sparse as sp
from lib import evalkit as ek, baselines as bl
import score as SC, carts

D = SC.D; B = 0.2; GRID_A = (0.25, 0.5, 0.75, 1.0)
t0 = time.time(); log = lambda *a: print(f"[{time.time() - t0:6.0f}s]", *a, flush=True)


def top(v, n):
    """Indices of the n largest positive entries, ties by index (evaluate's order)."""
    i = np.flatnonzero(v > 0)
    return i[np.lexsort((i, -v[i]))[:n]]


def pool_rows(m, f, hist, hw, E):
    """012's feature rows for an explicit pool E (Port012._rows without its own pool and cut)."""
    p3 = m._walk(f, hist, hw)
    h = np.asarray(hist, np.int64)
    ob = np.bincount(m.band[h], minlength=m.nb) * (np.arange(m.nb) > 0)
    nbm = np.bincount(m.band, weights=p3, minlength=m.nb) * (np.arange(m.nb) > 0)
    return m._rows_for(E, p3, h, ob, nbm, f)


def fit_rr(m, G, pop):
    """012rr: the same training cases as m, rows from RP3 b 0.2's top 400 (history out, as 012's own training pool)."""
    rows = []
    for k in range(0, len(m.cases), 50):
        ck = m.cases[k:k + 50]
        r_, c_, v_ = [], [], []
        for i, (f, h, hw, _, _) in enumerate(ck):
            r_ += [i] * len(h); c_ += list(h); v_ += list(hw) if hw is not None else [1.0] * len(h)
        H = sp.csr_matrix((v_, (r_, c_)), shape=(len(ck), len(G.ents)))
        R = np.asarray(bl.rp3beta(G, H, [c[0] for c in ck], 0.5, 0.0)) / pop ** B
        for i, (f, h, hw, tgt, wt) in enumerate(ck):
            v = R[i].copy(); v[list(h)] = 0
            E = top(v, 400)
            rows.append(((E, pool_rows(m, f, h, hw, E)), tgt, wt))
    m2 = copy.copy(m); m2.train_rows = rows; m2.fit(0.01, 120); m2.train_rows = None
    return m2


def rr_scores(m, G, ck, Hk, rp3):
    out = np.zeros((len(ck), len(G.ents)), np.float32)
    ex = list(G.excluded)
    for i, c in enumerate(ck):
        v = rp3[i].astype(np.float64).copy(); v[Hk[i].indices] = 0; v[ex] = 0
        E = top(v, 3000)
        if not len(E):
            continue
        s = ((pool_rows(m, c.self_row, Hk[i].indices, None, E) - m.mu) / m.sd) @ m.w
        out[i, E] = s - s.min() + 1e-6
    return out


def slots(first, second, n1, n2, Hk, ex):
    """Top n1 of `first` then top n2 of `second` (disjoint by construction), the rest of the n1 + n2 filled from first."""
    out = np.zeros_like(first)
    for i in range(len(first)):
        a = first[i].astype(np.float64).copy(); b = second[i].astype(np.float64).copy()
        a[Hk[i].indices] = 0; b[Hk[i].indices] = 0; a[ex] = 0; b[ex] = 0
        tb = top(b, n2); a[tb] = 0
        ta = top(a, n1 + n2 - len(tb))
        out[i, ta] = 3 + np.linspace(1, 0, len(ta), endpoint=False); out[i, tb] = 1 + np.linspace(1, 0, len(tb), endpoint=False)
    return out


def run(W, G, cs, design, tag, T=None):
    """All lists for cases cs on graph G; returns (rows, kind, grid)."""
    uni = SC_UNIFORM
    m = SC.fit012(W, G, design); log(tag, "012f w", np.round(m.w, 3).tolist(), "cases", len(m.cases))
    m.train_rows = None
    pop = np.maximum(G.pop, 1).astype(np.float32)
    mr = fit_rr(m, G, pop); log(tag, "012rr w", np.round(mr.w, 3).tolist())
    first = np.zeros(len(G.ents)); Tc = G.Tm.tocsc()
    nz = np.diff(Tc.indptr) > 0
    first[nz] = np.minimum.reduceat(Tc.data, Tc.indptr[:-1][nz])
    newrank = (pd.Series(first).rank(method="first").values / len(first) + 1).astype(np.float32)  # later first edge = higher
    ex = list(G.excluded); bandv = G.attrs["band"].values
    H = G.hist([c.history for c in cs])
    rows, kinds, grid = [], [], []
    rng = np.random.default_rng(0)
    CH = 25  # 20-odd full-catalogue score arrays per chunk: kept small for the 3 GB container
    for k in range(0, len(cs), CH):
        ck, Hk = cs[k:k + CH], H[k:k + CH]
        n = len(ck); sk = [c.self_row for c in ck]
        ev = lambda name, s: rows.append(ek.evaluate(G, ck, s, name))
        hb = [set(m.band[Hk[i].indices].tolist()) - {0} for i in range(n)]
        known = np.stack([np.isin(m.band, list(b)) & (m.band > 0) for b in hb])
        for i, c in enumerate(ck):
            for t in c.targets:
                j = G.ent_index.get(t)
                kd = "out" if j is None else ("known" if known[i, j] else "new")
                kinds.append((c.fan, c.origin, t, kd, np.nan if j is None else (G.T - first[j]) / ek.DAY, "" if j is None else bandv[j]))
        msk = lambda s: np.where(known, 0, s).astype(np.float32)
        s = m.scores(ck, {}); ev("012f", s); ev("012f|m", msk(s)); del s
        r0 = np.asarray(bl.rp3beta(G, Hk, sk, 0.5, 0.0), np.float32)
        for b in (0.1, 0.25):
            ev(f"rp3b{b}|m", msk(r0 / pop ** b))
        rp = (r0 / pop ** B).astype(np.float32); rpm = msk(rp)
        ev("rp3b0.2", rp); ev("rp3b0.2|m", rpm)
        r = np.log1p(1e4 * rp / np.maximum(rp.max(1, keepdims=True), 1e-30))  # blend_test.py's blend, exactly
        cnt = np.stack([np.bincount(m.band[Hk[i].indices], minlength=m.nb)[m.band] * (m.band > 0) for i in range(n)]).astype(np.float32)
        nb = np.log1p(cnt)
        bl_ = r + nb; bl_[(r <= 0) & (nb <= 0)] = 0; del r, nb
        ev("blend", bl_)
        for name, mm in (("012rr0", m), ("012rr", mr)):
            s = rr_scores(mm, G, ck, Hk, rp); ev(name, s); ev(name + "|m", msk(s)); del s
        ob = np.where(known, bl_, 0).astype(np.float32); del bl_
        ev("ob", ob)
        ev("ob_new", np.where(known, newrank[None, :], 0).astype(np.float32))
        ev("ob_pop", np.where(known, pop[None, :], 0).astype(np.float32))
        ev("ob_cnt", np.where(known, cnt + 1e-3 * rng.random(cnt.shape, dtype=np.float32), 0).astype(np.float32)); del cnt
        ev("two100", slots(rpm, ob, 80, 20, Hk, ex)); ev("two20", slots(rpm, ob, 16, 4, Hk, ex))
        del ob, rpm, rp, known
        ku = [i for i, c in enumerate(ck) if c.fan in uni]
        if ku:
            cu, Hu = [ck[i] for i in ku], Hk[ku]
            for a in GRID_A:
                ra = r0[ku] if a == 0.5 else np.asarray(bl.rp3beta(G, Hu, [sk[i] for i in ku], a, 0.0), np.float32)
                for b in SC.GRID:
                    grid.append(ek.evaluate(G, cu, (ra / pop ** b) if b else ra, f"rp3a{a}b{b}"))
                del ra
        del r0; gc.collect()
        if k % 500 == 0:
            log(tag, "cases", k + n, "of", len(cs))
    R = pd.concat(rows); Gr = pd.concat(grid) if grid else None
    K = pd.DataFrame(kinds, columns=["fan", "origin", "target", "kind", "age_d", "band"])
    if T is not None:
        R["T"] = T; K["T"] = T
        if Gr is not None:
            Gr["T"] = T
    return R, K, Gr


def selfcheck():
    v = np.array([0, 3, 1, 3, 0, 2.0])
    assert top(v, 2).tolist() == [1, 3] and top(v, 9).tolist() == [1, 3, 5, 2]
    Hk = sp.csr_matrix((1, 6)); a = np.array([[5, 4, 3, 2, 1, 0]], np.float32); b = np.array([[0, 0, 0, 0, 9, 8]], np.float32)
    s = slots(a, b, 3, 1, Hk, [])
    assert set(np.flatnonzero(s[0] > 2.5)) == {0, 1, 2} and set(np.flatnonzero((s[0] > 0) & (s[0] <= 2))) == {4}
    s = slots(a, b, 2, 3, Hk, [0])  # second list has only 2 albums: the fifth slot goes to the first list
    assert set(np.flatnonzero(s[0] > 0)) == {1, 2, 3, 4, 5}


selfcheck()
if __name__ == "__main__":
    mode = sys.argv[1]
    W = pickle.load(open(SC.WPKL, "rb")); ST, design = SC.strata(W)
    fans = {f for f, v in ST.items() if ek.bucket(f) == "val" or (ek.bucket(f) == "train" and any(s == "uniform" for s, _ in v))}
    SC_UNIFORM = {f for f, v in ST.items() if any(s == "uniform" for s, _ in v) and ek.bucket(f) in ("train", "val")}
    to = ek.unit_of(W, "album"); mine = {to(k) for k in W.owned}
    if mode in ("rh", "rhc"):
        spec, drop = SC.rh_cases(W, fans, mode, to, mine)
        W2 = dataclasses.replace(W, edges=W.edges[~drop].reset_index(drop=True)); NOW = int(W.edges.t.max()) + 1
        del W, drop; gc.collect()
        G = ek.as_of(W2, NOW, "album"); G.excluded = {G.ent_index[e] for e in mine if e in G.ent_index}
        cs = [ek.Case(f, h, t, G.fan_index.get(f, -1), NOW, "") for f, h, t in spec if sum(e in G.ent_index for e in h) >= 3]
        cs = [c for c in cs if c.fan in SC_UNIFORM]  # addendum 2 is on uniform fans (train confirms, val replicates)
        log(mode, "uniform cases", len(cs))
        pre = ""
        part = [a for a in sys.argv if a.startswith("part=")]
        if part:  # part=i/n: every n-th case from i, for parallel containers; r4_an.py reads the parts together
            i, n_ = map(int, part[0][5:].split("/")); cs = cs[i::n_]; mode = f"{mode}_p{i}"
        if "smoke" in sys.argv:  # shortcut: 40 cases to catch bugs, not a result
            cs, pre = cs[:: len(cs) // 40][:40], "smoke_"
        R, K, Gr = run(W2, G, cs, design, mode)
        R.to_parquet(D + f"{pre}r4_{mode}.parquet"); K.to_parquet(D + f"{pre}r4kind_{mode}.parquet"); Gr.to_parquet(D + f"{pre}r4grid_{mode}.parquet")
    else:
        C = carts.fan_carts(W, fans)
        only = [a for a in sys.argv if a.startswith("cut=")]  # cut=0,2,4: these cutoffs only, for parallel containers
        TS = [SC.TC_T[int(x)] for x in only[0][4:].split(",")] if only else SC.TC_T
        for T in TS:
            p = D + f"r4_tc_{T}.parquet"
            if os.path.exists(p):
                continue
            G = ek.as_of(W, T, "album", strict=True); G.excluded = {G.ent_index[e] for e in mine if e in G.ent_index}
            cs = [c for c in carts.cases_at(W, G, fans, C, to, mine) if c.fan in SC_UNIFORM]
            log("tc", pd.Timestamp(T, unit="ms").date(), "uniform carts", len(cs))
            R, K, Gr = run(W, G, cs, design, f"tc {pd.Timestamp(T, unit='ms').date()}", T)
            K.to_parquet(D + f"r4kind_tc_{T}.parquet"); Gr.to_parquet(D + f"r4grid_tc_{T}.parquet"); R.to_parquet(p)
            del G, R, K, Gr; gc.collect()
    log("done")
