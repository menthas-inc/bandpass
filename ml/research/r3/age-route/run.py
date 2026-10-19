"""r3-age-route harness: parents, cold components and the slice ranks every analysis needs, on the round-3 pin. 0 calls.

    ml/bin/py --heavy research/r3/age-route/run.py rh|rhc [frac seed]     -> out/<mode>.parquet, out/<mode>_pool.parquet
    ml/bin/py --heavy research/r3/age-route/run.py rh 1 0 LIM noease train   -> out/rh_train_test.parquet, out/rh_train_pool.*
    ml/bin/py research/r3/age-route/run.py tc                              -> out/tc_<T>.parquet, out/tc_<T>_pool.parquet

Protocols as r2/synthesis/rescore.py (RH: a seeded random 20%, at least 2, of each case fan's page albums hidden and their
edges removed everywhere, T = now; RHC: whole 72 h carts hidden; TC: carts starting in [T, T + 30 d), strict as-of
graph). Case fans: the uniform holdout (5,000 csv, pi 0.0345) train and val buckets, R0 and ooe val. Never locked.
frac < 1 (RH, elasticity): only that share of the non-case graph fans is kept (seeded); val cases only.

Per target and ranker: its rank among all candidates and within its own slice for B in 14/30/60/90 (young_B: first
dated edge in G at most B days before T; catalog_B: the rest). Ties broken by one fixed random order per graph, the same
for every ranker. Scores <= 0 are unranked. The pool file holds, per case, the union of every ranker's top 200 young_90
candidates with every ranker's score and the age, for the learned cold mix.
"""
import csv, dataclasses, gc, hashlib, os, pickle, sys, time
for _v in ("OMP_NUM_THREADS", "OPENBLAS_NUM_THREADS", "MKL_NUM_THREADS"):
    os.environ.setdefault(_v, "4")   # the VM runs at load ~190: fewer BLAS threads per container contend less
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r2/pop-ship"); sys.path.insert(0, "/work/research/r2/pop-ship/r2b")
import numpy as np, pandas as pd, scipy.sparse as sp
from lib import evalkit as ek, baselines as bl
from lib.port012 import Port012
import pops, carts

D = "/work/research/r3/age-route/out/"
DAY = ek.DAY
BS = (14, 30, 60, 90)
TC_T = [ek.ms(t) for t in ("2025-11-01", "2026-01-01", "2026-03-01", "2026-05-01", "2026-07-01", "2026-09-01")]
LAMS = (300.0, 1000.0, 3000.0, 10000.0)
POOL_TOP = 200
t0 = time.time(); log = lambda *a: print(f"[{time.time() - t0:6.0f}s]", *a, flush=True)


def strata(W):
    S = carts.strata(W, W.name, ("R0", "ooe"))
    for r in csv.DictReader(open("/work/data/holdout/holdout-2026-10-18-5000.csv")):
        f = int(r["fan_id"])
        if f in W.pages100 and f != W.person:
            S.setdefault(f, []).append(("uniform", float(r["pi"])))
    return S


def dense_gram(A, block=2000):
    """A' A as a dense float32 array, built in column blocks: the sparse product of the top 30,000 albums is near dense
    and does not fit 16 GB as a sparse matrix (the first RH run was OOM-killed there)."""
    A = A.tocsc().astype(np.float32); At = A.T.tocsr()
    K = np.empty((A.shape[1], A.shape[1]), np.float32)
    for j in range(0, A.shape[1], block):
        K[:, j:j + block] = (At @ A[:, j:j + block]).toarray()
    return K


class EASEcore:
    """EASE^R (Steck 2019) on the top-`n` entities by degree, primal, one eigh for every lambda; case rows dropped from
    the Gram matrix. The RH graph (34,000 fans) is too large for lib's dual form."""
    def __init__(self, G, drop_rows=(), n=15000):   # 30,000 was OOM-killed twice on the shared VM
        import torch
        keep = np.ones(G.X.shape[0], bool); keep[list(drop_rows)] = False
        Xk = G.X[keep].tocsc()
        deg = np.asarray(Xk.sum(0)).ravel()
        self.core = np.sort(np.argsort(-deg, kind="stable")[:n]); self.core = self.core[deg[self.core] >= 2]
        Xc = Xk[:, self.core].astype(np.float32)
        K = torch.from_numpy(dense_gram(Xc))
        s, V = torch.linalg.eigh(K); del K
        self.s, self.V, self.n = s.numpy().clip(min=0), V.numpy(), len(G.ents)
        # diag(P) per lambda, from V^2 in row blocks (a full V^2 is another 3.6 GB)
        D2 = np.stack([1 / (self.s + l) for l in LAMS], 1).astype(np.float32)
        dP = np.concatenate([(self.V[i:i + 2000] ** 2) @ D2 for i in range(0, len(self.V), 2000)])
        self.dP = {l: dP[:, k] for k, l in enumerate(LAMS)}

    def scores(self, H, lam):
        d = (1 / (self.s + lam)).astype(np.float32)
        x = H[:, self.core].toarray().astype(np.float32)
        xP = ((x @ self.V) * d) @ self.V.T
        dP = self.dP[lam]
        s = x - xP / dP                                   # x B with B = I - P diag(1/diag P)
        s = s - s.min(1, keepdims=True) + 1e-6
        out = np.zeros((H.shape[0], self.n), np.float32); out[:, self.core] = s
        return out


class EASEdual:
    """r2 synthesis's EASE (deg-2 core, dual, case rows dropped): the TC graphs (6,700 to 8,200 fans)."""
    def __init__(self, G, drop_rows=(), min_deg=2):
        import torch
        keep = np.ones(G.X.shape[0], bool); keep[list(drop_rows)] = False
        Xk = G.X[keep]
        self.core = np.flatnonzero(np.asarray(Xk.sum(0)).ravel() >= min_deg)
        Xc = Xk[:, self.core].tocsr(); Xc = Xc[np.asarray(Xc.sum(1)).ravel() > 0].astype(np.float32)
        lam, Q = torch.linalg.eigh(torch.from_numpy(dense_gram(Xc.T)))
        self.s, self.Q, self.Xc, self.n, self.den = lam.numpy().clip(min=0), Q.numpy(), Xc, len(G.ents), {}

    def scores(self, H, lam):
        d = (1 / (lam + self.s)).astype(np.float32)
        if lam not in self.den:
            XT = self.Xc.T.tocsr()
            self.den[lam] = 1 - np.concatenate([((XT[i:i + 2048] @ self.Q) ** 2) @ d for i in range(0, XT.shape[0], 2048)])
        x = H[:, self.core].toarray().astype(np.float32)
        xV = (self.Xc @ x.T).T @ self.Q
        num = x - np.asarray(self.Xc.T @ ((xV * d) @ self.Q.T).T).T
        s = x - num / self.den[lam]; s = s - s.min(1, keepdims=True) + 1e-6
        out = np.zeros((H.shape[0], self.n), np.float32); out[:, self.core] = s
        return out


def onehot(codes, n_ent):
    """entities x groups (0/1) for string group codes; '' and fallbacks are no group."""
    ok = np.array([bool(c) for c in codes])
    u, inv = np.unique(np.asarray(codes)[ok], return_inverse=True)
    return sp.csr_matrix((np.ones(ok.sum(), np.float32), (np.flatnonzero(ok), inv)), shape=(n_ent, len(u)))


def group_rp3(Xg, Hg, selves, alpha=0.5):
    """RP3 (beta 0) at group level: the case's group history -> its fans (never itself) -> their groups."""
    Xg = Xg.tocsr(); Xg.data[:] = 1
    deg = np.asarray(Xg.sum(0)).ravel(); fdeg = np.asarray(Xg.sum(1)).ravel()
    Pui = (sp.diags(np.where(fdeg > 0, 1 / np.maximum(fdeg, 1) ** alpha, 0)) @ Xg).tocsr()
    Hn = bl._rownorm(Hg).tocsr(); XT = Xg.T.tocsr()
    out = np.zeros(Hg.shape, np.float32)
    for own in (True, False):
        rows = np.flatnonzero((np.asarray(selves) >= 0) == own)
        if not len(rows):
            continue
        dd = deg - 1 if own else deg
        w = np.where(dd > 0, 1 / np.maximum(dd, 1) ** alpha, 0)
        S1 = (Hn[rows] @ sp.diags(w) @ XT).toarray()
        if own:
            S1[np.arange(len(rows)), np.asarray(selves)[rows]] = 0
        out[rows] = (Pui.T @ S1.T).T
    return out


def score_all(W, G, cs, tag, ease_cls, pool_path=None):
    N = len(G.ents)
    H = G.hist([c.history for c in cs]); selves = [c.self_row for c in cs]
    Tm = G.Tm.tocoo()
    first = np.full(N, np.inf); np.minimum.at(first, Tm.col, Tm.data)
    age = (G.T - first) / DAY
    young = {B: age <= B for B in BS}
    u = np.random.default_rng(0).random(N)
    win = lambda w: np.bincount(Tm.col[Tm.data >= G.T - w * DAY], minlength=N).astype(np.float32)
    pw = {w: win(w) for w in (7, 14, 30, 60, 90)}
    tie = (pw[30] + 1e-3 * G.pop.astype(np.float32)) / (1e4 * (pw[30].max() + 1e-3 * G.pop.max() + 1))   # < 1e-4: only breaks ties
    P60m = np.asarray(pops.scores("pop60m", W, G, H[:1], selves[:1])[0], np.float32)
    P2 = np.asarray(pops.scores("pop2", W, G, H[:1], selves[:1])[0], np.float32)
    Bm = onehot([b if b and not b.startswith("b?") else "" for b in G.attrs.band.values], N)
    Lm = onehot([l if l.startswith("l") and l != "lNone" else "" for l in G.attrs.label.values], N)
    Xb, Xl = G.X @ Bm, G.X @ Lm
    E = ease_cls(G, drop_rows=[s for s in selves if s >= 0]) if ease_cls else None   # None: the elasticity runs (3 GB)
    log(tag, "ease core", len(E.core) if E else 0, "fans", len(G.fans), "ents", N)
    m012 = Port012(W, G, W.follows, served=True, split="bucket"); m012.fit(0.01, 120); m012.wish = []; m012.social_ent = np.zeros_like(m012.social_ent)
    log(tag, "012 w", dict(zip(m012.names, np.round(m012.w, 2))))
    tgt = []   # per case: target entity indices in G (-1 not in G)
    rows, pool_rows = [], []
    CH = 10
    TM = {}
    def tick(name, t):
        TM[name] = TM.get(name, 0) + time.time() - t
        return time.time()
    for k in range(0, len(cs), CH):
        tt = time.time()
        ck, Hk, sk = cs[k:k + CH], H[k:k + CH], selves[k:k + CH]; n = len(ck)
        bc = lambda v: np.broadcast_to(v, (n, N))
        hb, hl = (Hk @ Bm), (Hk @ Lm)
        own_b = np.asarray((hb @ Bm.T).todense(), np.float32); own_l = np.asarray((hl @ Lm.T).todense(), np.float32)
        tt = tick("own", tt)
        cob = np.asarray((sp.csr_matrix(group_rp3(Xb, hb, sk)) @ Bm.T).todense(), np.float32)
        col = np.asarray((sp.csr_matrix(group_rp3(Xl, hl, sk)) @ Lm.T).todense(), np.float32)
        tt = tick("co", tt)
        sc = {"pop60m": bc(P60m), "pop2": bc(P2), "popall": bc(G.pop.astype(np.float32))}
        for w, v in pw.items():
            sc[f"pop{w}d"] = bc(v + tie)
        sc |= {"ownband": own_b + tie, "ownlabel": own_l + tie, "coband": cob * 1e3 + tie, "colabel": col * 1e3 + tie,
               "rp3": np.asarray(bl.rp3beta(G, Hk, sk, 0.5, 0.0)), "RP3*": np.asarray(bl.rp3beta(G, Hk, sk, 0.5, 0.25)),
               "rp3b5": np.asarray(bl.rp3beta(G, Hk, sk, 0.5, 0.5))}
        tt = tick("rp3+pop", tt)
        for lam in (() if E is None else LAMS if ease_cls is EASEcore else (1000.0, 3000.0)):   # TC: r2's two lambdas (time)
            sc[f"ease{int(lam)}"] = E.scores(Hk, lam)
        tt = tick("ease", tt)
        sc["012"] = m012.scores(ck)
        fol = np.zeros((n, N), np.float32)
        gb = G.attrs.band.values; gl = G.attrs.label.values
        for i, c in enumerate(ck):
            fb = {b for b, at in FOL.get(c.fan, []) if at < G.T}
            if fb:
                fol[i] = np.isin(gb, [f"b{b}" for b in fb]) | np.isin(gl, [f"l{b}" for b in fb])
                fol[i] += tie
        sc["followed"] = fol
        tt = tick("012", tt)
        for i, c in enumerate(ck):
            mask = np.zeros(N, bool); mask[Hk[i].indices] = True
            if G.excluded:
                mask[list(G.excluded)] = True
            tj = np.array([G.ent_index.get(t, -1) for t in c.targets])
            ing = tj >= 0
            yt = {B: np.where(ing, young[B][np.maximum(tj, 0)], False) for B in BS}
            pool = set()
            for name, S in sc.items():
                s = np.where(mask, -np.inf, S[i]).astype(np.float64)
                s[~np.isfinite(s)] = -np.inf
                ranks = np.full((len(tj), 1 + len(BS)), np.inf)
                pos = np.flatnonzero(s > 0); sp_, up = s[pos], u[pos]; yp = {B: young[B][pos] for B in BS}
                for q, j in enumerate(tj):
                    if j < 0 or not (s[j] > 0):
                        continue
                    g = (sp_ > s[j]) | ((sp_ == s[j]) & (up > u[j]))
                    ra = int(np.count_nonzero(g)); ranks[q, 0] = ra
                    for b, B in enumerate(BS):
                        ry = int(np.count_nonzero(g & yp[B]))
                        ranks[q, 1 + b] = ry if yt[B][q] else ra - ry
                rows.append((name, i + k, ranks))
                sy = np.where(young[90] & (s > 0), s, -np.inf)
                top = np.argpartition(-sy, POOL_TOP)[:POOL_TOP]
                pool.update(top[np.isfinite(sy[top])].tolist())
            pool |= set(tj[ing & yt[90]].tolist())   # the young targets themselves, so the mix can be scored on them
            pl = np.array(sorted(pool), np.int64)
            if len(pl):
                feats = {name: np.where(mask[pl], -1, S[i][pl]).astype(np.float32) for name, S in sc.items()}
                pool_rows.append(pd.DataFrame({"fan": c.fan, "origin": c.origin, "ent": pl, "age": age[pl].astype(np.float32), "label": np.isin(pl, tj), **feats}))
            tgt.append(tj)
        tt = tick("rank+pool", tt)
        if pool_path and pool_rows and (len(pool_rows) >= 200 or k + n >= len(cs)):   # flush: the pools do not fit 3 GB whole
            pd.concat(pool_rows, ignore_index=True).assign(T=G.T).to_parquet(f"{pool_path}.part{k:05d}.parquet")
            pool_rows = []
        if (k // CH) % 20 == 0:
            log(tag, "cases", k + n, "of", len(cs), {a: round(b) for a, b in TM.items()})
    # long table: one row per (ranker, case, target)
    out = []
    for name, ci, ranks in rows:
        c = cs[ci]; tj = tgt[ci]
        a = np.where(tj >= 0, age[np.maximum(tj, 0)], np.nan)
        df = pd.DataFrame(ranks, columns=["r_all"] + [f"r_{B}" for B in BS])
        df.insert(0, "age", a); df.insert(0, "target", c.targets); df.insert(0, "origin", c.origin); df.insert(0, "fan", c.fan); df.insert(0, "ranker", name)
        out.append(df)
    R = pd.concat(out, ignore_index=True); R["T"] = G.T
    return R, None


def follows():
    """probe fans' followed bands and labels (following_bands, newest 100), fan -> [(band id string, ms followed)]."""
    import json
    out = {}
    p = D + "probe_follows.json"
    if not os.path.exists(p):
        return out
    for r in json.load(open(p)):
        if r["date_followed"]:
            out.setdefault(int(r["fan"]), []).append((str(r["band_id"]), ek.ms(r["date_followed"])))
    return out


FOL = follows()
BKT = sys.argv[6] if __name__ == "__main__" and len(sys.argv) > 6 else "val"   # argv 6 "train": RH train-fan cases, to fit coldmix under RH (critique 1, test 3)
TAG = "" if BKT == "val" else "_" + BKT


def world():
    return pickle.load(open(D + "W.pkl", "rb"))


if __name__ == "__main__":
    what = sys.argv[1]
    frac = float(sys.argv[2]) if len(sys.argv) > 2 else 1.0
    seed = int(sys.argv[3]) if len(sys.argv) > 3 else 0
    LIM = int(sys.argv[4]) if len(sys.argv) > 4 else None   # a speed test on the first LIM cases (written as *_test)
    W = world(); log("world", len(W.edges))
    ST = strata(W)
    ok = lambda f, v: any(s == "uniform" for s, _ in v) and ek.bucket(f) in ("train", "val") or ek.bucket(f) == "val"
    fans = {f for f, v in ST.items() if ok(f, v)}
    if what in ("rh", "rhc"):
        # RH and RHC report only (selection is on train under TC): val cases only, so the 25/50/100% runs share one design
        fans = {f for f in fans if ek.bucket(f) == BKT}
    if what == "tc":   # strata_full: every case fan (mkstrata.py writes the same)
        pd.DataFrame([(f, s, pi, ek.bucket(f)) for f, v in ST.items() for s, pi in v if f in fans], columns=["fan", "stratum", "pi", "bucket"]).to_parquet(D + "strata_full.parquet")
    to = ek.unit_of(W, "album"); mine = {to(k) for k in W.owned}
    log("case fans", len(fans), {b: sum(ek.bucket(f) == b for f in fans) for b in ("train", "val")})
    if what in ("rh", "rhc"):
        mode = what
        E0 = W.edges.assign(ent=W.edges.key.map(to))
        P = E0[(E0.src == "p100") & E0.fan.isin(fans)]
        held, spec = set(), []
        CC = carts.fan_carts(W, fans) if mode == "rhc" else {}
        for f, g in P.groupby("fan"):
            ents = sorted(set(g.ent) - mine)
            k = max(2, int(round(0.2 * len(ents))))
            if len(ents) - k < 3:
                continue
            rng = np.random.default_rng(int(hashlib.md5(f"synthesis-r2:{mode}:{f}".encode()).hexdigest()[:8], 16))
            if mode == "rh":
                hid = sorted(rng.choice(ents, k, replace=False).tolist())
            else:
                cs_ = [sorted({to(x) for x in keys} - mine) for _, keys in CC.get(int(f), [])]
                hid = set()
                for j in rng.permutation(len(cs_)):
                    if len(hid) >= k:
                        break
                    hid |= set(cs_[j])
                hid = sorted(hid)
                if len(ents) - len(hid) < 3 or len(hid) < 2:
                    continue
            spec.append((int(f), sorted(set(g.ent) - set(hid)), hid)); held |= {(int(f), e) for e in hid}
        drop = pd.MultiIndex.from_arrays([E0.fan.astype(int).values, E0.ent.values]).isin(list(held))
        e2 = W.edges[~drop]
        if frac < 1:   # elasticity: keep a seeded share of the non-case fans
            others = np.array(sorted(set(e2.fan.unique()) - fans))
            keepf = set(np.random.default_rng(seed).choice(others, int(round(frac * len(others))), replace=False).tolist()) | fans
            e2 = e2[e2.fan.isin(keepf)]
        W2 = dataclasses.replace(W, edges=e2.reset_index(drop=True))
        del E0, P; gc.collect()
        NOW = int(W.edges.t.max()) + 1
        G = ek.as_of(W2, NOW, "album")
        G.excluded = {G.ent_index[e] for e in mine if e in G.ent_index}
        cs = [ek.Case(f, h, t, G.fan_index.get(f, -1), NOW, ek.bucket(f)) for f, h, t in spec if sum(e in G.ent_index for e in h) >= 3]
        cs = cs[:LIM or 10**9]
        log(mode, frac, seed, ": dropped", int(drop.sum()), "cases", len(cs), "targets", sum(len(c.targets) for c in cs), "fans", len(G.fans), "nnz", G.X.nnz)
        noease = len(sys.argv) > 5 and sys.argv[5] == "noease"   # RHC: EASE's Gram was OOM-killed twice on the shared VM
        R, PL = score_all(W2, G, cs, mode, EASEcore if frac == 1 and not noease else None, D + f"{mode}{TAG}_pool" if frac == 1 and (not LIM or TAG) else None)
        sfx = ("" if frac == 1 else f"_f{frac:g}_s{seed}") + TAG + ("_test" if LIM else "")
        R.assign(fans_g=len(G.fans), nnz=G.X.nnz, ents=len(G.ents)).to_parquet(D + f"{mode}{sfx}.parquet")
    if what == "tc":
        C = carts.fan_carts(W, fans)
        pick = [int(x) for x in sys.argv[5].split(",")] if len(sys.argv) > 5 else range(len(TC_T))
        for T in [TC_T[i] for i in pick]:
            p = D + f"tc_{T}.parquet"
            if os.path.exists(p):
                continue
            G = ek.as_of(W, T, "album", strict=True)
            G.excluded = {G.ent_index[e] for e in mine if e in G.ent_index}
            cs = carts.cases_at(W, G, fans, C, to, mine)[:LIM or 10**9]
            if LIM:
                p = D + f"tc_{T}_test.parquet"
            for c in cs:
                c.tag = ek.bucket(c.fan)
            log("tc", pd.Timestamp(T, unit="ms").date(), "carts", len(cs), "fans", len(G.fans))
            if cs:
                R, PL = score_all(W, G, cs, f"tc {pd.Timestamp(T, unit='ms').date()}", EASEdual, None if LIM else D + f"tc_{T}_pool")
                R.to_parquet(p)
            del G; gc.collect()
    log("done")
