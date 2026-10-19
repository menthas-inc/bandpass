"""Amendment 1 (prereg.md, 2026-10-18): the census tail measured from today's paged set, on the fan holdout first.
Snapshot crawl-20261018T010212 (exploration, after synthesis-r1 and holdout drained). 0 calls.

    ml/bin/py research/r2/crawl-clean/today.py setup        # the sets, cached in out/today.pkl
    ml/bin/py research/r2/crawl-clean/today.py e8 [procs]   # E8 + E9 on fans (R@100 per arm) -> out/e8-fan.csv
    ml/bin/py research/r2/crawl-clean/today.py e8p          # the same arms for the person (diagnostic) -> out/e8-person.csv
    ml/bin/py research/r2/crawl-clean/today.py check        # self-check of the fast popularity ranks
"""
from __future__ import annotations
import csv, hashlib, json, os, pickle, sqlite3, sys, time
from collections import Counter
sys.path.insert(0, "/work"); sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np, pandas as pd, scipy.sparse as sp
import lib.evalkit as ek
import lib.baselines as bl

SNAP = "/work/data/snapshots/crawl-20261018T010212.db"
PIN = "/work/data/snapshots/crawl-20261017T222218.db"
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, "out")
TS = [ek.ms(t) for t in pd.date_range("2025-10-01", "2026-09-01", freq="MS", tz="UTC")]
H30 = 30 * ek.DAY
CONAMED = ["pop|w=30", "pop|w=60", "pop|w=120", "pop2|w=30,g=0.5"]
BESIDE = ["popall", "rp3|a=0.5,b=0.0"]
DRAWS, RP3_DRAWS = 5, 3
md5u = lambda s: int(hashlib.md5(s.encode()).hexdigest(), 16) / 2 ** 128
t0 = time.time(); log = lambda *a: print(f"[{time.time() - t0:6.0f}s]", *a, flush=True)


def setup():
    C = pickle.load(open(os.path.join(OUT, "world-crawl-20261018T010212.db.pkl"), "rb"))
    W, le = C["W"], C["le"]
    db = sqlite3.connect(f"file:{SNAP}?mode=ro", uri=True)
    req, bgq = {}, set()
    for r, p, st in db.execute("select requester, params, state from jobs where endpoint='collection_items'"):
        q = json.loads(p)
        if "older_than_token" in q:
            continue
        if st == "done":
            req.setdefault(r, set()).add(int(q["fan_id"]))
        elif r == "bg-round0":
            bgq.add(int(q["fan_id"]))
    # the r1 pool (make_plan.py step 4 on the pin): current shared >= 5, never jobbed, no first page
    from lib import bpdata
    x = bpdata.load_export(); me = x.fan_id
    mine = {int(k[1:]) for k in list(x.owned.key) + list(x.wished)}
    pdb = sqlite3.connect(f"file:{PIN}?mode=ro", uri=True)
    first = {int(json.loads(p)["fan_id"]) for (p,) in pdb.execute("select params from responses where endpoint='collection_items'") if "older_than_token" not in json.loads(p)}
    jobbed = {int(json.loads(p)["fan_id"]) for (p,) in pdb.execute("select params from jobs where endpoint='collection_items'")}
    shared, seen = Counter(), set()
    for p, b in pdb.execute("select params, body from responses where endpoint='collectors' and outcome='ok'"):
        q = json.loads(p)
        if q["tralbum_id"] in mine:
            for t in (json.loads(b).get("thumbs") or json.loads(b).get("results") or []):
                f = t.get("fan_id")
                if f and f != me and (f, q["tralbum_type"], q["tralbum_id"]) not in seen:
                    seen.add((f, q["tralbum_type"], q["tralbum_id"])); shared[int(f)] += 1
    pool = {f for f, s in shared.items() if s >= 5 and f not in jobbed and f not in first}
    paged = set(W.edges.fan[W.edges.src != "list"].astype(int).unique())
    hold = list(csv.DictReader(open("/work/data/holdout/holdout-2026-10-18.csv")))
    uni_all = {int(r["fan_id"]) for r in hold}
    UNI = {int(r["fan_id"]) for r in hold if r["already_fetched"] == "0"} & paged
    N5 = {int(r["id"]) for r in csv.DictReader(open("/work/research/r1/synthesis/design-r1.csv")) if r["part"] == "next-5plus"} & paged
    ooe = {int(r["fan_id"]): float(r["pi"]) for r in csv.DictReader(open("/work/research/r0/replay/out/ego-out-design.csv"))}
    R0 = req.get("round0-pages100", set())
    stratum = {}
    for s, fs in (("uniform", uni_all), ("R0", R0), ("ooe", set(ooe))):   # a fan in two strata counts in the first
        for f in fs:
            if f in W.pages100 and ek.bucket(f) == "val":
                stratum.setdefault(f, s)
    cases_f = set(stratum)
    drop = UNI & bgq                    # sampled but also in bg-round0's queue: in neither base nor arm (keeps UNI uniform over Q)
    base = paged - UNI - N5 - cases_f - set(ooe)
    armpool = (UNI | N5) - cases_f - drop - bgq
    D = dict(W=W, le=le, pool=pool, paged=paged, UNI=UNI, N5=N5, ooe=ooe, R0=R0, stratum=stratum, base=base, armpool=armpool, bgq=bgq,
             drop=drop, req={k: len(v) for k, v in req.items()}, mine_keys=set(W.owned))
    pickle.dump(D, open(os.path.join(OUT, "today.pkl"), "wb"), protocol=5)
    log("paged", len(paged), "UNI", len(UNI), "N5", len(N5), "pool", len(pool), "bgq", len(bgq), "UNI&bgq", len(drop), "cases fans", Counter(stratum.values()),
        "base", len(base), "armpool", len(armpool), "req", D["req"])


D = {}


def ctx():
    if not D:
        D.update(pickle.load(open(os.path.join(OUT, "today.pkl"), "rb")))
        W, le = D["W"], D["le"]
        D["to"] = ek.unit_of(W, "album")
        D["mine"] = {D["to"](k) for k in W.owned}
        e = W.edges
        D["pc"] = e[(e.src == "p100") & e.fan.isin(set(D["stratum"]))].assign(ent=lambda d: d.key.map(D["to"]))
        rows = D["base"] | D["armpool"]
        D["E"] = e[e.fan.isin(rows)]
    return D


def s_T(T):
    X = ctx(); W, le = X["W"], X["le"]
    had = {k for k, t in W.owned.items() if t < T}
    return le[le.key.isin(had) & (le.t < T)].fan.astype(int).value_counts()


def sub(G, fans):
    """G restricted to the rows of fans (same entity columns; pop recomputed)."""
    rows = np.array(sorted(G.fan_index[f] for f in fans if f in G.fan_index), int)
    X, Tm = G.X[rows], G.Tm[rows]
    return ek.Graph(G.T, G.unit, G.ents, G.ent_index, [G.fans[r] for r in rows], {G.fans[r]: i for i, r in enumerate(rows)}, X, Tm,
                    np.asarray(X.sum(0)).ravel(), G.attrs, G.excluded)


def arms(T, s, base_fans):
    """The arm fan lists at T by as-of s_T (prereg amendment 1)."""
    X = ctx()
    ap = X["armpool"]
    ONE = sorted(f for f in ap & X["UNI"] if s.get(f, 0) == 1)
    LOW = sorted(f for f in ap & X["UNI"] if 2 <= s.get(f, 0) <= 4)
    TAIL = sorted(f for f in ap if 5 <= s.get(f, 0) <= 9)
    B0 = sorted(f for f in base_fans if s.get(f, 0) >= 1)
    half = [f for f in B0 if md5u(f"c2-half:{f}") < 0.5]
    quarter = [f for f in B0 if md5u(f"c2-half:{f}") < 0.25]
    m = min(len(ONE), len(LOW), len(TAIL))
    pick = lambda L, d: sorted(L, key=lambda f: md5u(f"c2-arm{d}:{f}"))[:m]
    sets = {"B0": B0, "B0h": half, "B0q": quarter, "B0+TAILall": B0 + TAIL}
    for d in range(DRAWS):
        for nm, L in (("TAIL", TAIL), ("LOW", LOW), ("ONE", ONE)):
            sets[f"B0+{nm}#{d}"] = B0 + pick(L, d)
            sets[f"B0q+{nm}#{d}"] = quarter + pick(L, d)
    sizes = dict(m=m, ONE=len(ONE), LOW=len(LOW), TAIL=len(TAIL), B0=len(B0), B0h=len(half), B0q=len(quarter))
    return sets, sizes


def pop_scores(G, name):
    kind, _, par = name.partition("|")
    p = dict(kv.split("=") for kv in par.split(",")) if par else {}
    H1 = sp.csr_matrix((1, len(G.ents)))
    if kind == "popall":
        return np.asarray(bl.popularity(G, H1, [-1], None))[0]
    if kind == "pop":
        return np.asarray(bl.popularity(G, H1, [-1], float(p["w"])))[0]
    pall = np.asarray(bl.popularity(G, H1, [-1], None))[0]
    m = np.median(pall[pall > 0]) if (pall > 0).any() else 1
    pw = np.asarray(bl.popularity(G, H1, [-1], float(p["w"])))[0]
    return (np.log1p(pw) + float(p["g"]) * np.log1p(pall / m)).astype(np.float64)


def fast_pop_r100(s, excluded, cases):
    """evalkit.evaluate's rank for a case-independent score (ties by entity index), vectorised:
    rank(j) = position of j among non-excluded entities in (-s, index) order, minus the history entities ahead of it.
    cases: list of (hist index array, target index array (-1 = not in graph)). Returns per case the hit share at 100."""
    s = np.asarray(s, np.float64).copy()
    if len(excluded):
        s[list(excluded)] = -np.inf
    order = np.lexsort((np.arange(len(s)), -s))
    pos = np.empty(len(s), np.int64); pos[order] = np.arange(len(s))
    out = []
    for h, tg in cases:
        hp = np.sort(pos[h[np.isfinite(s[h])]]) if len(h) else np.zeros(0, np.int64)
        hits = 0
        for j in tg:
            if j < 0 or not np.isfinite(s[j]) or s[j] <= 0:
                continue
            r = pos[j] - np.searchsorted(hp, pos[j])
            hits += r < 100
        out.append(hits / len(tg))
    return np.array(out)


def rp3_r100(G, cases_H, selves, idx_cases, chunk=100):
    """R@100 per case for RP3 (a=0.5, b=0) through evalkit.evaluate's rule (ties by index: top-100 by (-s, index))."""
    out = []
    for k in range(0, cases_H.shape[0], chunk):
        S = np.asarray(bl.rp3beta(G, cases_H[k:k + chunk], selves[k:k + chunk], 0.5, 0.0), np.float64)
        for i in range(S.shape[0]):
            h, tg = idx_cases[k + i]
            s = S[i]
            s[h] = -np.inf
            if G.excluded:
                s[list(G.excluded)] = -np.inf
            hits = 0
            for j in tg:
                if j < 0 or not np.isfinite(s[j]) or s[j] <= 0:
                    continue
                r = int((s > s[j]).sum() + ((s == s[j]) & (np.arange(len(s)) < j)).sum())
                hits += r < 100
            out.append(hits / len(tg))
    return np.array(out)


def fan_cases_at(T, G):
    X = ctx(); pc = X["pc"]; mine = X["mine"]
    cases = []
    for f, g in pc.groupby("fan"):
        hist = sorted(set(g.ent[g.t < T]))
        tg = sorted(set(g.ent[(g.t >= T) & (g.t < T + H30)]) - set(hist) - mine)
        if len(hist) >= 3 and tg:
            cases.append((int(f), hist, tg))
    idx = [(np.array([G.ent_index[e] for e in h if e in G.ent_index], int), np.array([G.ent_index.get(e, -1) for e in tg], int)) for _, h, tg in cases]
    return cases, idx


def e8_T(T):
    X = ctx()
    s = s_T(T)
    sets, sizes = arms(T, s, X["base"])
    allf = sorted(set().union(*map(set, sets.values())))
    G = ek.as_of(X["W"], T, "album", X["E"][X["E"].fan.isin(set(allf))])
    G.excluded = {G.ent_index[e] for e in X["mine"] if e in G.ent_index}
    cases, idx = fan_cases_at(T, G)
    H = G.hist([h for _, h, _ in cases]); selves = np.full(len(cases), -1)
    rows = []
    for nm, fans in sets.items():
        g = sub(G, fans)
        ceil = [float(np.mean([(j >= 0 and g.pop[j] > 0) for j in tg])) for _, tg in idx]
        for rk in CONAMED + ["popall"]:
            r = fast_pop_r100(pop_scores(g, rk), G.excluded, idx)
            rows += [(T, nm, rk, f, X["stratum"][f], v, c, len(g.fans)) for (f, _, _), v, c in zip(cases, r, ceil)]
        if "#" not in nm or int(nm.split("#")[1]) < RP3_DRAWS:
            r = rp3_r100(g, H, selves, idx)
            rows += [(T, nm, "rp3|a=0.5,b=0.0", f, X["stratum"][f], v, c, len(g.fans)) for (f, _, _), v, c in zip(cases, r, ceil)]
    log(pd.Timestamp(T, unit="ms").date(), "ents", len(G.ents), "fans", len(G.fans), "cases", Counter(X["stratum"][f] for f, _, _ in cases), sizes)
    return rows, dict(T=T, **sizes, cases=len(cases))


def e8(procs=3):
    import multiprocessing as mp
    from concurrent.futures import ProcessPoolExecutor
    ctx()
    rows, sz = [], []
    done = set()
    part = os.path.join(OUT, "e8-fan-parts"); os.makedirs(part, exist_ok=True)
    todo = [T for T in TS if not os.path.exists(os.path.join(part, f"{T}.pkl"))]
    with ProcessPoolExecutor(procs, mp_context=mp.get_context("fork")) as ex:
        for T, (r, z) in zip(todo, ex.map(e8_T, todo)):
            pickle.dump((r, z), open(os.path.join(part, f"{T}.pkl"), "wb"))
    for T in TS:
        r, z = pickle.load(open(os.path.join(part, f"{T}.pkl"), "rb")); rows += r; sz.append(z)
    pd.DataFrame(rows, columns=["T", "set", "ranker", "fan", "stratum", "r", "ceil", "n_fans"]).to_csv(os.path.join(OUT, "e8-fan.csv"), index=False)
    pd.DataFrame(sz).to_csv(os.path.join(OUT, "e8-sizes.csv"), index=False)
    log("done")


def e8p():
    """The person, 16 pre-ship carts (diagnostic, exposure-confounded): base admitted at as-of s_T >= 9, arms as for fans."""
    X = ctx(); W = X["W"]
    carts = [c for _, c in ek.person_cases(W, "album", origins=ek.cart_origins(W), edges=W.edges[W.edges.src == "list"].head(1)) if c.tag == "pre"]
    rows, sz = [], []
    for ci, c in enumerate(carts):
        s = s_T(c.origin)
        sets, sizes = arms(c.origin, s, {f for f in X["base"] if s.get(f, 0) >= 9})
        allf = sorted(set().union(*map(set, sets.values())))
        G = ek.as_of(W, c.origin, "album", X["E"][X["E"].fan.isin(set(allf))])
        idx = [(np.array([G.ent_index[e] for e in c.history if e in G.ent_index], int), np.array([G.ent_index.get(e, -1) for e in c.targets], int))]
        H = G.hist([c.history])
        for nm, fans in sets.items():
            g = sub(G, fans)
            ceil = float(np.mean([(j >= 0 and g.pop[j] > 0) for j in idx[0][1]]))
            for rk in CONAMED + ["popall"]:
                rows.append((ci, c.origin, nm, rk, float(fast_pop_r100(pop_scores(g, rk), set(), idx)[0]), ceil, len(c.targets)))
            if "#" not in nm or int(nm.split("#")[1]) < RP3_DRAWS:
                rows.append((ci, c.origin, nm, "rp3|a=0.5,b=0.0", float(rp3_r100(g, H, np.array([-1]), idx)[0]), ceil, len(c.targets)))
        sz.append(dict(ci=ci, T=c.origin, **sizes)); log("cart", ci, sizes)
    pd.DataFrame(rows, columns=["ci", "T", "set", "ranker", "r", "ceil", "targets"]).to_csv(os.path.join(OUT, "e8-person.csv"), index=False)
    pd.DataFrame(sz).to_csv(os.path.join(OUT, "e8-person-sizes.csv"), index=False)


_P2 = {}


def page2_keys():
    """e7_limits.page2_keys on this snapshot: fan -> keys on its second (token) page."""
    if not _P2:
        db = sqlite3.connect(f"file:{SNAP}?mode=ro", uri=True)
        ids = {int(r["id"]) for r in csv.DictReader(open("/work/research/r1/synthesis/design-r1.csv")) if r["part"] == "world-page2"}
        q = ("select r.params, r.body from jobs j join responses r on r.id = j.response_id where j.requester = 'synthesis-r1' "
             "and r.endpoint = 'collection_items' and r.outcome = 'ok'")
        for p, b in db.execute(q):
            p = json.loads(p)
            if "older_than_token" in p and int(p["fan_id"]) in ids:
                _P2.setdefault(int(p["fan_id"]), set()).update(f"{it['tralbum_type']}{it['tralbum_id']}" for it in json.loads(b).get("items") or [])
    return _P2


def e11_T(T):
    """Amendment 1b: B0 with and without the world-page2 fans' second pages (non-case fans), same cases."""
    X = ctx()
    s = s_T(T)
    B0 = {f for f in X["base"] if s.get(f, 0) >= 1}
    p2 = {int(r["id"]) for r in csv.DictReader(open("/work/research/r1/synthesis/design-r1.csv")) if r["part"] == "world-page2"} & B0
    E = X["E"][X["E"].fan.isin(B0)]
    P2 = page2_keys()
    pe = E[(E.src == "p100") & E.fan.isin(p2)]
    deep = pd.Series([k in P2.get(int(f), ()) for f, k in zip(pe.fan, pe.key)], index=pe.index)   # items on the token page
    calls = len(p2 & set(P2))
    E1 = E.drop(index=pe.index[deep.values])
    rows = []
    for nm, e in (("pages12", E), ("page1", E1)):
        G = ek.as_of(X["W"], T, "album", e)
        G.excluded = {G.ent_index[x] for x in X["mine"] if x in G.ent_index}
        cases, idx = fan_cases_at(T, G)
        H = G.hist([h for _, h, _ in cases]); selves = np.full(len(cases), -1)
        for rk in CONAMED + ["popall"]:
            r = fast_pop_r100(pop_scores(G, rk), G.excluded, idx)
            rows += [(T, nm, rk, f, X["stratum"][f], v, calls) for (f, _, _), v in zip(cases, r)]
        r = rp3_r100(G, H, selves, idx)
        rows += [(T, nm, "rp3|a=0.5,b=0.0", f, X["stratum"][f], v, calls) for (f, _, _), v in zip(cases, r)]
    log("e11", pd.Timestamp(T, unit="ms").date(), "second-page calls", calls, "deep edges", int(deep.sum()))
    return rows


def e11(procs=3):
    import multiprocessing as mp
    from concurrent.futures import ProcessPoolExecutor
    ctx(); P2 = page2_keys(); log("page-2 fans", len(P2), "items", sum(map(len, P2.values())))
    with ProcessPoolExecutor(procs, mp_context=mp.get_context("fork")) as ex:
        rows = [r for rr in ex.map(e11_T, TS) for r in rr]
    d = pd.DataFrame(rows, columns=["T", "set", "ranker", "fan", "stratum", "r", "calls"])
    d.to_csv(os.path.join(OUT, "e11-fan.csv"), index=False)
    rng = np.random.default_rng(0)
    L = ["# E11: second pages on the fan holdout (amendment 1b); R@100 points per 1,000 extra calls, fan-cluster bootstrap", ""]
    for st in ("uniform", "R0", "all"):
        q = d if st == "all" else d[d.stratum == st]
        P = q.pivot_table(index=["T", "fan", "ranker"], columns="set", values="r").dropna().reset_index()
        P["calls"] = P["T"].map(d.groupby("T").calls.first())
        P["rate"] = (P.pages12 - P.page1) / P.calls * 100 * 1000
        L.append(f"## stratum {st}")
        for rk, g in P.groupby("ranker"):
            codes, u = pd.factorize(g.fan.values); S = np.bincount(codes, g.rate.values); C = np.bincount(codes)
            b = rng.integers(0, len(u), (4000, len(u))); bs = S[b].sum(1) / C[b].sum(1)
            L.append(f"- {rk}: {S.sum() / C.sum():+.2f} [{np.quantile(bs, .025):+.2f}, {np.quantile(bs, .975):+.2f}] per 1,000 calls; level pages 1+2 {g.pages12.mean() * 100:.2f}, page 1 {g.page1.mean() * 100:.2f} ({len(g)} fan-cases)")
    L.append(f"second-page calls per T: {sorted(d.groupby('T').calls.first().tolist())}")
    open(os.path.join(OUT, "e11.md"), "w").write("\n".join(L) + "\n"); print("\n".join(L))


def check():
    """fast_pop_r100 agrees with evalkit.evaluate on a toy graph (ties, history, exclusions)."""
    rng = np.random.default_rng(0)
    n = 300
    s = rng.integers(0, 6, n).astype(float)
    excl = set(rng.choice(n, 10, replace=False).tolist())
    cs = [(rng.choice(n, 8, replace=False), rng.choice(n, 3, replace=False)) for _ in range(50)]
    fast = fast_pop_r100(s, excl, cs)
    ents = [f"e{j}" for j in range(n)]
    G = ek.Graph(0, "album", ents, {e: j for j, e in enumerate(ents)}, [], {}, sp.csr_matrix((0, n)), sp.csr_matrix((0, n)), s, None, excl)
    cases = [ek.Case(i, [ents[j] for j in h], [ents[j] for j in tg if j not in set(h)] or [ents[tg[0]]]) for i, (h, tg) in enumerate(cs)]
    cs2 = [(h, np.array([j for j in tg if j not in set(h)] or [tg[0]])) for h, tg in cs]
    # evalkit's history masking happens inside evaluate; use top-100 in a 300-entity toy by shrinking: R@k with k = 100
    rr = ek.evaluate(G, cases, np.broadcast_to(s, (len(cases), n)), "t")
    ref = rr.assign(h=rr["rank"].astype(float) < 100).groupby("fan").h.mean().values
    assert np.allclose(fast_pop_r100(s, excl, cs2), ref), (fast_pop_r100(s, excl, cs2)[:5], ref[:5])
    print("check ok")


if __name__ == "__main__":
    cmd = sys.argv[1]
    if cmd == "setup":
        setup()
    elif cmd == "e8":
        e8(int(sys.argv[2]) if len(sys.argv) > 2 else 3)
    elif cmd == "e8p":
        e8p()
    elif cmd == "e11":
        e11(int(sys.argv[2]) if len(sys.argv) > 2 else 3)
    elif cmd == "check":
        check()
