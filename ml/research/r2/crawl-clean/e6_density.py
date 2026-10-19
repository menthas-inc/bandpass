"""E6 (H25-clean): the density reward on the frozen clean universe of known-pi 100-item pages. 0 calls.

    ml/bin/py research/r2/crawl-clean/e6_density.py
"""
import os, sys, hashlib
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from clean import *
from world import OUT
import scipy.sparse as sp
import multiprocessing as mp
from concurrent.futures import ProcessPoolExecutor

BUDGETS = (250, 500, 1000)
RULES = {"census0": 3, "l150order": 3, "uniform": 3, "shipped-held": 3, "runpy": 3, "density-greedy": 3}
X = ctx(); W = X["W"]
named = open(os.path.join(OUT, "e3-named.txt")).read().strip()
fr = pd.read_csv(os.path.join(OUT, "e3-fan.csv")).groupby("ranker").r100.mean()
RK = list(dict.fromkeys([named, "popall", fr[[n for n in fr.index if n.startswith("rp3")]].idxmax()]))
to = ek.unit_of(W, "album")
pe_all = W.edges[W.edges.src == "p100"]
FULLDEG = pe_all.assign(e=pe_all.key.map(to)).groupby("e").fan.nunique()
md5u = lambda s: int(hashlib.md5(s.encode()).hexdigest(), 16) / 2 ** 128
CASES = [("cart", i, c) for i, c in enumerate(X["cart"])] + [("quarter", i, c) for i, c in enumerate(X["quarter"])]


def kcore_albums(Xm, k):
    Xm = Xm.tocsr().copy(); Xm.data[:] = 1
    r = np.ones(Xm.shape[0], bool); c = np.ones(Xm.shape[1], bool)
    while True:
        Xs = Xm[r][:, c]
        dr = np.asarray(Xs.sum(1)).ravel(); dc = np.asarray(Xs.sum(0)).ravel()
        rr, cc = np.flatnonzero(r), np.flatnonzero(c)
        nr, nc = dr >= k, dc >= k
        if nr.all() and nc.all():
            return int(c.sum())
        r[rr[~nr]] = False; c[cc[~nc]] = False
        if not r.any() or not c.any():
            return 0


def density(G, c):
    Xm = G.X.tocsr()
    owned = {to(k) for k, t in W.owned.items() if t < c.origin}
    om = np.array([e in owned for e in G.ents], bool)
    s = np.asarray(Xm[:, om].sum(1)).ravel()
    Xn = Xm[:, np.flatnonzero(~om)]
    dn = np.asarray(Xn.sum(0)).ravel()
    core2 = np.flatnonzero(dn >= 2)
    ents_n = [G.ents[j] for j in np.flatnonzero(~om)]
    return {"alb2": int((dn >= 2).sum()), "alb5": int((dn >= 5).sum()), "core2": kcore_albums(Xn, 2), "core3": kcore_albums(Xn, 3),
            "core5": kcore_albums(Xn, 5), "epn": Xn.nnz / max(1, Xm.shape[0] + Xn.shape[1]), "deg1": float((dn == 1).mean()) if len(dn) else 0.0,
            "cyc4": float((s * (s - 1) / 2).sum()), "core2_fulldeg": float(FULLDEG.reindex([ents_n[j] for j in core2]).mean()) if len(core2) else 0.0}


def features(c, fans, s):
    had = {k for k, t in W.owned.items() if t < c.origin}
    m = X["le"][X["le"].key.isin(had) & (X["le"].t < c.origin)].sort_values("t", ascending=False)
    m = m.assign(pos=m.groupby("key").cumcount(), ln=m.groupby("key").fan.transform("size"))
    g = m[m.fan.isin(set(fans))].groupby("fan").agg(best=("pos", "min"), newest=("t", "max"), ln=("ln", "mean"))
    fol = {f for f, t in W.follows.items() if 0 < t < c.origin}
    F = {}
    for f in fans:
        r = g.loc[f] if f in g.index else None
        F[f] = np.array([1.0, np.log1p(s.get(f, 0)), np.log1p(r.best if r is not None else 1e4),
                         np.log1p(max(0, c.origin - (r.newest if r is not None else 0)) / 86_400_000), np.log1p(r.ln if r is not None else 0), float(f in fol)])
    mem = {k: list(gg.fan.astype(int)) for k, gg in m[m.fan.isin(set(fans))].groupby("key", sort=False)}
    return F, mem


def order(rule, salt, c, fans, s, F, mem, page_alb):
    hh = lambda f: md5u(f"{rule}:{salt}:{f}")
    if rule == "uniform":
        return sorted(fans, key=hh)
    if rule == "l150order":
        return sorted(fans, key=lambda f: (-s[f], hh(f)))
    band = lambda v: 0 if v >= 20 else 1 if v >= 10 else 2 if v >= 5 else 3
    cen = sorted((f for f in fans if s[f] >= 5), key=lambda f: (band(s[f]), hh(f)))
    low = sorted((f for f in fans if s[f] < 5), key=hh)
    if rule == "census0":
        return cen + low
    if rule == "runpy":
        out = []
        while cen or low:
            out.append(low.pop(0) if low and ((len(out) + 1) % 5 == 0 or not cen) else cen.pop(0))
        return out
    if rule == "shipped-held":
        tie = lambda f: hh(f)
        chosen = []
        seen = set()
        owned_new = [k for k, t in sorted(W.owned.items(), key=lambda z: -z[1]) if t < c.origin]
        for k in owned_new:
            room = 15
            for f in sorted(mem.get(k, ()), key=lambda f: (-s[f], tie(f))):
                if room <= 0:
                    break
                if f not in seen:
                    seen.add(f); chosen.append(f); room -= 1
        units = sorted(chosen, key=lambda f: (-s[f], tie(f)))
        pool = sorted((f for f in fans if f not in seen), key=lambda f: md5u(f"scatter:{f}"))
        out = []
        for j, f in enumerate(units):
            out.append(f)
            if j % 4 == 3 and pool:
                out.append(pool.pop(0))
        return out + pool
    if rule == "density-greedy":
        rest = sorted(fans, key=lambda f: (-s[f], hh(f)))
        out, seen_alb, Xs, ys = [], set(), [], []
        while rest:
            f = rest.pop(0)
            its = page_alb.get(f, set())
            ys.append(len(its & seen_alb)); Xs.append(F[f]); seen_alb |= its; out.append(f)
            if len(out) % 50 == 0 and rest:
                A = np.array(Xs); beta = np.linalg.solve(A.T @ A + np.eye(A.shape[1]), A.T @ np.array(ys, float))
                rest.sort(key=lambda g: (-(F[g] @ beta), hh(g)))
        return out
    raise ValueError(rule)


def job(a):
    kind, ci, c = a
    s = s_T(c.origin)
    fans = admissible_fans(c.origin, X["S"], s)
    F, mem = features(c, fans, s)
    q = X["pe"][X["pe"].fan.isin(set(fans)) & (X["pe"].t < c.origin)]
    page_alb = {f: set(g.key.map(to)) for f, g in q.groupby("fan")}
    rows = []
    for rule, n in RULES.items():
        for salt in range(n):
            o = order(rule, salt, c, fans, s, F, mem, page_alb)
            assert len(o) == len(set(o)) and set(o) <= set(fans), rule
            for b in BUDGETS:
                G = graph_at(c.origin, o[:b])
                dn = density(G, c) if G.ents else {}
                for nm, rr in score(G, [c], RK).items():
                    rows.append(dict(kind=kind, ci=ci, origin=c.origin, tag=c.tag, rule=rule, salt=salt, budget=b, universe=len(fans), pages=min(b, len(o)),
                                     ranker=nm, hits=int((rr["rank"].astype(float) < 100).sum()), targets=len(rr), ceil=float(rr.in_universe.mean()), **dn))
    print(kind, ci, len(fans), flush=True)
    return rows


if __name__ == "__main__":
    print("rankers", RK, flush=True)
    rows = []
    with ProcessPoolExecutor(4, mp_context=mp.get_context("fork")) as ex:
        for r in ex.map(job, CASES):
            rows += r
    pd.DataFrame(rows).to_csv(os.path.join(OUT, "e6-density.csv"), index=False)
