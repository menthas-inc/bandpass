"""Test B (prereg.md): the non-feed list NF on the person's carts, design-weighted.

    ml/bin/py research/r2/beyond-feed/nf.py <exploration snapshot>

Graph, cases and pop|w=60 from the pin; band_details and the follow list from the exploration snapshot. Strata:
S0 owned-today census (pi 1), S1 band-top300 (pi 1), S2 band-uniform (pi from design-r1.csv). Writes rows_B.parquet
(ranker, origin, target, rank) and prints the per-cart design diagnostics.
"""
import hashlib, sys, time
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r1/supply"); sys.path.insert(0, "/work/research/r2/beyond-feed")
import numpy as np, pandas as pd, scipy.sparse as sp
from lib import evalkit as ek, baselines as bl
import supply as SU
from age import world, followed, PIN, D

SNAP = sys.argv[1]
TAG = sys.argv[2] if len(sys.argv) > 2 else "B"
SU.PIN = PIN
t0 = time.time()
log = lambda *a: print(f"[{time.time() - t0:6.0f}s]", *a, flush=True)
h = lambda x: hashlib.md5(f"nf:{x}".encode()).hexdigest()


def weighted_merge(nf, nfw, pop, mask):
    """Interleave by cumulative weight, NF first: entity -> estimated position (weighted count of entries above it)."""
    pos, seen = {}, set(mask)
    i = j = 0; cl = cp = 0.0
    while (i < len(nf) or j < len(pop)) and min(cl, cp) < 400:
        take_nf = i < len(nf) and (cl <= cp or j >= len(pop))
        if take_nf:
            e, w = nf[i], nfw[i]; i += 1
            if e in seen: continue
            seen.add(e); pos[e] = cl + cp; cl += w
        else:
            e = pop[j]; j += 1
            if e in seen: continue
            seen.add(e); pos[e] = cl + cp; cp += 1
    return pos


def _check():
    p = weighted_merge(["x", "y"], [1, 1], ["a", "x", "b"], [])
    assert p == {"x": 0, "a": 1, "y": 2, "b": 3}, p
    p = weighted_merge(["x", "y"], [10, 1], ["a", "b", "c"], [])
    assert p["x"] == 0 and p["a"] == 10 and p["y"] > 10, p


if __name__ == "__main__":
    _check()
    W = world(); pb, pl = SU.person_meta(W); fol = followed(W, SNAP)
    disc = SU.discographies(SNAP)
    S = SU.Supply(W, disc, pb, pl)
    des = pd.read_csv("/work/research/r1/synthesis/design-r1.csv")
    pi = {}
    for o in set(pb.values()) | set(pl.values()):
        if o in disc: pi[o] = 1.0
    s0 = set(pi)
    # S3: followed today (the truncated pin list synthesis-r1 excluded) and never owned; r1-supply probed them, pi 1
    for o in followed(W, PIN):
        if o in disc and o not in pi:
            pi[o] = 1.0; s0.add(o)
    for r in des[des.part.isin(["band-top300", "band-uniform"])].itertuples():
        if int(r.id) in disc and int(r.id) not in pi:
            pi[int(r.id)] = float(r.pi)
    stratum = {o: "S0" if o in s0 else ("S1" if p == 1.0 else "S2") for o, p in pi.items()}
    miss = des[des.part.isin(["band-top300", "band-uniform"]) & ~des.id.isin(list(disc))]
    log("follows", len(fol), "owners with discographies: S0", len(s0), "S1", sum(v == "S1" for v in stratum.values()),
        "S2", sum(v == "S2" for v in stratum.values()), "| design bands without an answer", len(miss))
    A = pd.read_parquet(D + "rows_A.parquet")
    A = A[(A.tie == "idx") & (A.ranker == "pop|w=60")][["origin", "target", "avail", "agecls", "feed_deliv", "cold"]]
    rows, diag = [], []
    owner_key = {o: (f"b{o}", f"l{o}") for o in pi}
    ORG = ek.cart_origins(W, "2022-01-01", 72)
    one = lambda i: [x for x in ek.person_cases(W, "album", origins=ORG[i:i + 2], post_ship=False) if x[1].origin == ORG[i]]
    for G, c in (x for i in range(len(ORG)) for x in one(i)):  # one as-of graph at a time (memory)
        T = c.origin
        _, ob, olab = S.owned_before(T)
        fb = {b for b, t in fol.items() if t < T}
        # owner popularity at T: distinct as-of fans with any entity of that band or label
        bcol = {o: [] for o in pi}
        by_b = {}
        for j, (b, l) in enumerate(zip(G.attrs.band.values, G.attrs.label.values)):
            by_b.setdefault(b, []).append(j)
            if l != b: by_b.setdefault(l, []).append(j)
        cols, own_idx, rr = [], [], []
        olist = list(pi)
        for k, o in enumerate(olist):
            js = sorted(set(by_b.get(f"b{o}", []) + by_b.get(f"l{o}", [])))
            cols += js; rr += [k] * len(js)
        M = sp.csr_matrix((np.ones(len(cols)), (cols, rr)), shape=(len(G.ents), len(olist)))
        popo = np.asarray(((G.X @ M) > 0).sum(0)).ravel()
        opop = dict(zip(olist, popo))
        elig = [o for o in olist if o not in ob and o not in olab and o not in fb and opop[o] >= 2]
        elig.sort(key=lambda o: (-opop[o], h(o)))
        hist = set(c.history)
        rel = {}
        for o in elig:
            seen_e, lst = set(), []
            for key, t, d, lb in sorted(disc[o][1], key=lambda r: -r[2]):
                e = S.to_a(key) if t == "t" else key
                if d < T - 14 * ek.DAY and e not in hist and e not in seen_e:
                    seen_e.add(e); lst.append(e)
            rel[o] = lst
        lex = [(e, o) for o in elig for e in rel[o]]
        rr_ = []
        for k in range(max((len(v) for v in rel.values()), default=0)):
            rr_ += [(rel[o][k], o) for o in elig if k < len(rel[o])]
        Hg = G.hist([c.history])
        P = bl.popularity(G, Hg, [-1], 60)[0]
        pop = [G.ents[j] for j in SU.order(np.asarray(P, np.float32).ravel())]
        mask = [G.ents[j] for j in Hg[0].indices]
        for name, lst in (("NF-rr", rr_), ("NF-lex", lex)):
            # first occurrence of an entity wins (a release listed by two owners)
            seen_e, nf, w, src = set(), [], [], []
            for e, o in lst:
                if e not in seen_e:
                    seen_e.add(e); nf.append(e); w.append(1 / pi[o]); src.append(o)
            st_of = {e: stratum[o] for e, o in zip(nf, src)}
            mpos = weighted_merge(nf, w, pop, mask)
            npos = {}
            cum = 0.0
            for e, ww in zip(nf, w):
                if e not in hist: npos.setdefault(e, cum); cum += ww
            for t in c.targets:
                rows.append((f"{name}-mix", c.fan, T, t, mpos.get(t), st_of.get(t, "")))
                rows.append((name, c.fan, T, t, npos.get(t), st_of.get(t, "")))
            s2_above = sum(ww for e, ww, o in zip(nf, w, src) if stratum[o] == "S2" and mpos.get(e, 1e9) < 100)
            n_nf_top = sum(1 for e in nf if mpos.get(e, 1e9) < 100)
            diag.append((str(pd.Timestamp(T, unit="ms").date()), name, len(elig), len(nf), n_nf_top, s2_above,
                         sum(1 for e, o in lst[:50] if stratum[o] == "S0"), len({o for e, o in lst[:50]})))
        # B3 ceiling: targets in NF_T (any eligible owner, eligible release), and not in G; weight 1/pi of the owner
        inNF = {}
        for o in elig:
            for e in rel[o]:
                inNF.setdefault(e, 1 / pi[o])
        for t in c.targets:
            rows.append(("ceil-NF", c.fan, T, t, 0 if t in inNF else None, ""))
            rows.append(("ceil-NF-notG", c.fan, T, t, 0 if (t in inNF and t not in G.ent_index) else None, ""))
        log(diag[-2][0], "eligible owners", len(elig), "| rr top-50 owners", diag[-2][-1], "S0 among top-50 rr", diag[-2][-2], "| S2 weight above 100 (rr, lex)", round(diag[-2][5], 1), round(diag[-1][5], 1))
    R = pd.DataFrame(rows, columns=["ranker", "fan", "origin", "target", "rank", "nf_stratum"])
    R = R.merge(A, on=["origin", "target"], how="left")
    R.to_parquet(D + f"rows_{TAG}.parquet")
    pd.DataFrame(diag, columns=["cart", "list", "eligible_owners", "list_len", "nf_in_top100", "s2_weight_top100", "s0_in_first50", "owners_in_first50"]).to_csv(D + f"diag_{TAG}.csv", index=False)
    log("done", len(R))
