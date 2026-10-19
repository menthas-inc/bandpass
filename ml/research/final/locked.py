"""The final report: the locked bucket, opened once against manifest.md (sha256 in manifest.sha256). 0 calls.

    BANDPASS_OPEN_LOCKED=final ml/bin/py research/final/locked.py rh|rhc|tc|rhc5k     -> out/<mode>.parquet, out/<mode>_kind.parquet
    EASE_ONLY=1 ... (ml/bin/py --heavy)                                                 -> out/<mode>_ease.parquet

Built on fix-012's harness (score.py: world, strata, RH/RHC cases, fit012; r4.py: masks and BLEND) and embed's frozen
fusion cell (rrf012.py: RRF k 10 w 0.5 over masked ranks, fold-in iALS d 256). rhc5k: RHC on the top 5,000 graph rows by
memberships of the person's items, 012f trained on those fans only (embed's rrf012.py N=5000 construction)."""
import os
for v in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "MKL_NUM_THREADS"):
    os.environ.setdefault(v, "3")
SMOKE = bool(os.environ.get("SMOKE"))   # shortcut: 30 val cases to catch bugs before the one locked run, not a result
assert SMOKE or os.environ.get("BANDPASS_OPEN_LOCKED") == "final", "the locked bucket opens once, in the final report"
import dataclasses, gc, pickle, sys, time
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r3/fix-012"); sys.path.insert(0, "/work/research/r3/embed")
sys.path.insert(0, "/work/research/r2/pop-ship"); sys.path.insert(0, "/work/research/r2/pop-ship/r2b")
import numpy as np, pandas as pd, scipy.sparse as sp
from lib import evalkit as ek, baselines as bl
import score as SC, carts, pops

O = "/work/research/final/out/"; os.makedirs(O, exist_ok=True)
EASE_ONLY = bool(os.environ.get("EASE_ONLY"))
D_, A0, LAM, EP = 256, 0.01, 0.01, 16
t0 = time.time(); log = lambda *a: print(f"[{time.time() - t0:6.0f}s]", *a, flush=True)


def ranks(s):
    o = np.argsort(-s, 1, kind="stable").astype(np.int32); r = np.empty_like(o)
    np.put_along_axis(r, o, np.arange(s.shape[1], dtype=np.int32)[None], 1)
    return r


def rrf(a, b, mask, w=0.5, k=10, b_any=False):
    """embed's masked-rank RRF: 1/(k + rank_a) + w/(k + rank_b) over unmasked entries; a (and b) count where positive,
    b_any: b counts wherever finite (fold-in iALS scores can be negative; -inf off the core)."""
    va, vb = ~mask & (a > 0), ~mask & (np.isfinite(b) if b_any else b > 0)
    ra = ranks(np.where(va, a, -np.inf)); rb = ranks(np.where(vb, b, -np.inf))
    return (np.where(va, 1 / (k + ra), 0) + np.where(vb, w / (k + rb), 0)).astype(np.float32)


def restrict(W, G, cs, n):
    """The extension's Normal size: the top n rows by memberships of the person's items (ties by fan id)."""
    exm = np.zeros(G.X.shape[1], np.float32); exm[list(G.excluded)] = 1
    ov = np.asarray(G.X @ exm).ravel()
    keep = np.zeros(G.X.shape[0], bool); keep[np.lexsort((np.array(G.fans), -ov))[:n]] = True
    X = (sp.diags(keep.astype(np.float32)) @ G.X).tocsr(); X.eliminate_zeros()
    G = dataclasses.replace(G, X=X, pop=np.asarray(X.sum(0)).ravel())
    sel = {G.fans[i] for i in np.flatnonzero(keep)}
    cs = [dataclasses.replace(c, self_row=c.self_row if c.self_row >= 0 and keep[c.self_row] else -1) for c in cs]
    W = dataclasses.replace(W, edges=W.edges[W.edges.fan.isin(sel)])
    log("restricted to", int(keep.sum()), "rows, edges", X.nnz, "case fans in the graph", sum(c.self_row >= 0 for c in cs))
    return W, G, cs


def ease_rows(G, cs, lams):
    from easec import EASEc
    rows = []
    for lam in lams:
        E = EASEc(G, lam, drop_rows=[c.self_row for c in cs if c.self_row >= 0])
        H = G.hist([c.history for c in cs])
        for k in range(0, len(cs), 50):
            rows.append(ek.evaluate(G, cs[k:k + 50], E.scores(H[k:k + 50]), f"ease{int(lam)}"))
        del E; gc.collect(); log("ease", lam, "done")
    return pd.concat(rows)


def run(W, G, cs, design, tag, T=None):
    """Every frozen ranker of the manifest but EASE, on cases cs of graph G. W is only read before scoring."""
    import torch, models as M
    H = G.hist([c.history for c in cs]); selves = [c.self_row for c in cs]; N = len(G.ents)
    P60 = np.asarray(pops.scores("pop60m", W, G, H[:1], selves[:1])[0], np.float32)
    m = SC.fit012(W, G, design); m.train_rows = None
    log(tag, "012f w", dict(zip(m.names, np.round(m.w, 3))), "graph fans", len(G.fans), "ents", N, "cases", len(cs))
    ci, _ = M.core_items(G.X, 10)
    U, V = M.ials(G.X[:, ci].tocsr().astype(np.float32), d=D_, alpha0=A0, lam=LAM, epochs=EP); del U
    log(tag, "iALS trained on", len(ci), "core albums")
    pop = np.maximum(G.pop, 1).astype(np.float32); ex = np.array(sorted(G.excluded), np.int64)
    rows, kinds, pools = [], [], {}
    for k in range(0, len(cs), 25):
        ck, Hk, sk = cs[k:k + 25], H[k:k + 25].tocsr(), selves[k:k + 25]
        n = len(ck); pools.clear()
        ev = lambda name, s: rows.append(ek.evaluate(G, ck, s, name))
        hb = [set(m.band[Hk[i].indices].tolist()) - {0} for i in range(n)]
        known = np.stack([np.isin(m.band, list(b)) & (m.band > 0) for b in hb])
        for i, c in enumerate(ck):
            for t in c.targets:
                j = G.ent_index.get(t)
                kinds.append((c.fan, c.origin, t, "out" if j is None else ("known" if known[i, j] else "new")))
        msk = lambda s: np.where(known, 0, s).astype(np.float32)
        mask = Hk.toarray() > 0; mask[:, ex] = True
        ev("pop60m", np.broadcast_to(P60, (n, N)))
        s0 = np.asarray(m.scores(ck, pools), np.float32); ev("012f", s0); ev("012f|m", msk(s0))
        r0 = np.asarray(bl.rp3beta(G, Hk, sk, 0.5, 0.0), np.float32)
        rp = {b: (r0 / pop ** b if b else r0).astype(np.float32) for b in (0.0, 0.1, 0.2, 0.25)}; del r0
        for b, v in rp.items():
            ev(f"rp3b{b}", v)
        ev("rp3b0.1|m", msk(rp[0.1])); ev("rp3b0.2|m", msk(rp[0.2]))
        r = np.log1p(1e4 * rp[0.2] / np.maximum(rp[0.2].max(1, keepdims=True), 1e-30))   # fix-012 BLEND, exactly
        cnt = np.stack([np.bincount(m.band[Hk[i].indices], minlength=m.nb)[m.band] * (m.band > 0) for i in range(n)]).astype(np.float32)
        nb = np.log1p(cnt); bl_ = r + nb; bl_[(r <= 0) & (nb <= 0)] = 0; ev("blend", bl_); del r, nb, cnt, bl_
        ev("rrf012rp3", rrf(s0, rp[0.25], mask))
        si = (M._cg_side(Hk[:, ci].tocsr(), V, torch.zeros(n, D_), A0, LAM, 1.0, steps=16) @ V.T).numpy()
        fi = np.full((n, N), -np.inf, np.float32); fi[:, ci] = si; del si
        ev("rrf012ials", rrf(s0, fi, mask, b_any=True)); del fi, s0, rp, known, mask; gc.collect()
        if k % 500 == 0:
            log(tag, "cases", k + n, "of", len(cs))
    R = pd.concat(rows); K = pd.DataFrame(kinds, columns=["fan", "origin", "target", "kind"])
    if T is not None:
        R["T"] = T; K["T"] = T
    return R, K


def selfcheck():
    a = np.array([[3, 2, 0, 1.0]], np.float32); b = np.array([[0, 1, 2, -np.inf]], np.float32)
    s = rrf(a, b, np.array([[False, False, False, True]]))
    assert np.isclose(s[0, 0], 1 / 10) and np.isclose(s[0, 1], 1 / 11 + 0.5 / 11) and np.isclose(s[0, 2], 0.5 / 10) and s[0, 3] == 0
    s = rrf(a, b, np.array([[False, False, False, True]]), b_any=True)
    assert np.isclose(s[0, 0], 1 / 10 + 0.5 / 12) and s[0, 3] == 0


selfcheck()
if __name__ == "__main__":
    mode = sys.argv[1]; sfx = "_ease" if EASE_ONLY else ""
    W = pickle.load(open(SC.WPKL, "rb")); ST, design = SC.strata(W)
    fans = {f for f in ST if ek.bucket(f) == ("val" if SMOKE else "locked")}
    if SMOKE:
        O = O + "smoke_"; SC.TC_T = SC.TC_T[-1:]
    pd.DataFrame([(f, s, pi) for f in fans for s, pi in ST[f]], columns=["fan", "stratum", "pi"]).to_parquet(O + "strata.parquet")
    to = ek.unit_of(W, "album"); mine = {to(k) for k in W.owned}
    log(mode, "locked fans", len(fans), {s: sum(any(x[0] == s for x in ST[f]) for f in fans) for s in ("uniform", "R0", "ooe")})
    if mode in ("rh", "rhc", "rhc5k"):
        spec, drop = SC.rh_cases(W, fans, "rh" if mode == "rh" else "rhc", to, mine)
        W2 = dataclasses.replace(W, edges=W.edges[~drop].reset_index(drop=True)); NOW = int(W.edges.t.max()) + 1
        del W, drop; gc.collect()
        G = ek.as_of(W2, NOW, "album"); G.excluded = {G.ent_index[e] for e in mine if e in G.ent_index}
        cs = [ek.Case(f, h, t, G.fan_index.get(f, -1), NOW, "") for f, h, t in spec if sum(e in G.ent_index for e in h) >= 3]
        if mode == "rhc5k":
            W2, G, cs = restrict(W2, G, cs, 5000)
        if SMOKE:
            cs = cs[:30]
        log(mode, "cases", len(cs), "targets", sum(len(c.targets) for c in cs))
        if EASE_ONLY:
            del W2; gc.collect()
            ease_rows(G, cs, (1000.0,) if mode == "rhc5k" else (300.0, 1000.0)).to_parquet(O + f"{mode}_ease.parquet")
        else:
            R, K = run(W2, G, cs, design, mode); R.to_parquet(O + f"{mode}.parquet"); K.to_parquet(O + f"{mode}_kind.parquet")
    else:
        C = carts.fan_carts(W, fans)
        for T in SC.TC_T:
            p = O + f"tc_{T}{sfx}.parquet"
            if os.path.exists(p):
                continue
            G = ek.as_of(W, T, "album", strict=True); G.excluded = {G.ent_index[e] for e in mine if e in G.ent_index}
            cs = carts.cases_at(W, G, fans, C, to, mine)[:30 if SMOKE else None]
            log("tc", pd.Timestamp(T, unit="ms").date(), "carts", len(cs))
            if not cs:
                continue
            if EASE_ONLY:
                ease_rows(G, cs, (300.0, 1000.0)).assign(T=T).to_parquet(p)
            else:
                R, K = run(W, G, cs, design, f"tc {pd.Timestamp(T, unit='ms').date()}", T)
                K.to_parquet(O + f"tc_{T}_kind.parquet"); R.to_parquet(p)
            del G; gc.collect()
    log("done")
