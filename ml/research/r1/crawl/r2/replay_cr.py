"""H24 and H25 (prereg amendment 4). 0 calls, pinned snapshot.

h24: census-random replayed on designval's open population (every as-of buyer of the person's dated lists), valued by
     designval's design estimator (prereg mode, hits per 100 calls), against shipped and lists150 from designval's own
     replays; thinned pop60 R@100 on the world-sample picks beside it.
h25: the density steer on a frozen universe: the export's 5,001 graph fans with their 20-item pages, lists dated and read
     as of each origin. Rules shipped, uniform, lists150 (sim.replay), census-random and density-greedy (here). Density
     curves and the person's R@100 (pop60, RP3) per rule, origin and budget.

    docker run ... -e SNAP=... bandpass-ml python research/r1/crawl/r2/replay_cr.py h24|h25
"""
from __future__ import annotations
import hashlib, os, pickle, random, sys
from collections import defaultdict
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r0/replay"); sys.path.insert(0, "/work/research/r1/crawl")
import numpy as np, pandas as pd, scipy.sparse as sp
import lib.evalkit as ek
import lib.baselines as bl
import sim

OUT = "/work/research/r1/crawl/out"
BUDGETS = (250, 500, 1000, 2000)
uh = lambda salt, f: int(hashlib.md5(f"{salt}:{f}".encode()).hexdigest(), 16) / 2 ** 128


def my_replay(RW, policy, seeds, rng_seed, budget, as_of_ms, page_items=None, p_random=0.2, every=5):
    """census-random or density-greedy: lists150's list phase (the same 150 random seed lists), then pages.
    census-random: slots 1..every-1 the census (s >= 5, s desc, hash ties), slot `every` a Bernoulli(p_random) draw below
    5 in hash order. density-greedy: the same slots, census replaced by a ridge reward of densifying edges refit every 50
    pages (needs page_items: fan -> albums), the random slot uniform over all remaining fans."""
    todo = [s for s in seeds if s in RW.lists]
    todo = random.Random(f"l150:{rng_seed}").sample(todo, min(150, len(todo)))
    shared, best, newest = defaultdict(int), {}, {}
    calls, n_lists, n_pages, cps, lists_done, pages = 0, 0, 0, {}, [], []

    def mark():
        for b in BUDGETS:
            if b not in cps and calls >= b:
                cps[b] = (len(lists_done), len(pages))
    for key in todo:
        if calls + RW.list_cost(key) > budget:
            break
        calls += RW.list_cost(key)
        for pos, (f, mod) in enumerate(RW.lists[key]):
            if mod is not None and mod >= as_of_ms or f not in RW.pages:
                continue
            shared[f] += 1
            best[f] = min(best.get(f, 10 ** 9), pos)
            newest[f] = max(newest.get(f, 0), mod or 0)
        lists_done.append(key)
        mark()
    cand = set(shared)
    salt = f"{policy}:{rng_seed}"
    census = sorted((f for f in cand if shared[f] >= 5), key=lambda f: (-shared[f], uh(salt, f)))
    low = sorted((f for f in cand if shared[f] < 5 and uh("bern" + salt, f) < p_random), key=lambda f: uh(salt, f))
    if policy == "density-greedy":
        allc = sorted(cand, key=lambda f: uh(salt, f))
        feat = lambda f: (1.0, np.log1p(shared[f]), np.log1p(best[f]), np.log1p(max(0, as_of_ms - newest[f]) / 86_400_000))
        Fm = {f: np.array(feat(f)) for f in cand}
        seen_alb, Xs, ys = set(), [], []
        order = sorted(cand, key=lambda f: (-shared[f], uh(salt, f)))
        beta = None
    done = set()
    i = 0
    while calls < budget:
        i += 1
        f = None
        if policy == "census-random":
            src = low if (i % every == 0 and low) or not census else census
            if not src:
                break
            f = src.pop(0)
        else:
            if i % every == 0:
                while allc and allc[0] in done:
                    allc.pop(0)
                f = allc.pop(0) if allc else None
            if f is None:
                while order and order[0] in done:
                    order.pop(0)
                f = order.pop(0) if order else None
            if f is None:
                break
            its = page_items.get(f, ())
            ys.append(sum(a in seen_alb for a in its)); Xs.append(Fm[f]); seen_alb |= set(its)
            if len(ys) % 50 == 0:
                A = np.array(Xs); beta = np.linalg.solve(A.T @ A + 1.0 * np.eye(A.shape[1]), A.T @ np.array(ys, float))
                order = sorted((g for g in cand if g not in done), key=lambda g: (-(Fm[g] @ beta), uh(salt, g)))
        if f in done:
            continue
        done.add(f); pages.append(f); calls += 1
        mark()
    for b in BUDGETS:
        cps.setdefault(b, (len(lists_done), len(pages)))
    return lists_done, pages, cps


# ----------------------------------------------------------------- H24: open population, design estimator
def h24():
    import designval as dv
    dv.UNIT = "album"   # designval reads its unit from argv
    dv.setup()
    C = dv.CTX
    W, RW, cases = C["W"], C["RW"], C["cases"]
    res = pickle.load(open("/work/research/r0/replay/out/designval-album-replays.pkl", "rb"))
    sets = defaultdict(list)   # (rule, i, b) -> [(lists, pages)]
    for rule, seed, i, by in res:
        if rule in ("shipped", "lists150"):
            seeds = [k for k, t in RW.owned if t < cases[i].origin and k in RW.lists]
            for b, (nl, F) in by.items():
                todo = seeds if rule == "shipped" else random.Random(f"l150:{seed}").sample(seeds, min(150, len(seeds)))
                sets[(rule, i, b)].append((todo[:nl], F))   # sim.replay pops lists from the front of todo
    for seed in range(8):
        for i, c in enumerate(cases):
            seeds = [k for k, t in RW.owned if t < c.origin and k in RW.lists]
            L, P, cps = my_replay(RW, "census-random", seeds, seed, 2000, c.origin)
            for b in (500, 1000, 2000):
                nl, n = cps[b]
                sets[("census-random", i, b)].append((L[:nl], P[:n]))
        print("seed", seed, flush=True)
    rng = np.random.default_rng(0)
    sampled = C["sampled"]; nw = sum(h == "world" for _, h in sampled); BOOT = 2000
    Wm = np.ones((BOOT + 1, len(sampled)))
    for k in range(1, BOOT + 1):
        a = np.bincount(rng.integers(0, nw, nw), minlength=nw)
        bb = np.bincount(rng.integers(0, len(sampled) - nw, len(sampled) - nw), minlength=len(sampled) - nw)
        Wm[k] = np.concatenate([a, bb])
    V = {}
    for key, lst in sets.items():
        V[key] = sum(dv.estimate(F, key[1], Wm)[0] for _, F in lst) / len(lst)
    # thinned pop60 R@100 on world-sample picks (H14a style), census-random and shipped/lists150
    from common import graph
    le = W.edges[(W.edges.src == "list") & W.edges.key.isin(set(W.owned))]
    pe = W.edges[W.edges.src == "p100"]
    S = dict(W=W, cases=cases, lists_e=le, pe_by_fan={f: g for f, g in pe.groupby("fan")})
    wsf = {f for f, h in sampled if h == "world"}
    rows = []
    for (rule, i, b), lst in sets.items():
        if cases[i].tag != "pre":
            continue
        r = []
        for L, F in lst[:2]:
            fans = [f for f in F if f in wsf]
            G = graph(S, i, fans, L)
            if not G.ents:
                r.append(0.0); continue
            H = G.hist([cases[i].history]); rr = ek.evaluate(G, [cases[i]], bl.popularity(G, H, [-1], 60), "pop60")
            r.append(float((rr["rank"].astype(float) < 100).mean()))
        rows.append((rule, i, b, V[(rule, i, b)][0], float(np.mean(r)), np.mean([len(F) for _, F in lst])))
    d = pd.DataFrame(rows, columns=["rule", "i", "budget", "V", "thin_r100", "pages"])
    d.to_csv(f"{OUT}/h24-rows.csv", index=False)
    pre = [i for i, c in enumerate(cases) if c.tag == "pre"]
    L = ["## H24: census-random replayed on the open population (designval estimator, pre-ship, album)\n",
         "| comparison | budget | hits per 100 calls, origin-level 95% | page-level 95% (designval) | thinned pop60 R@100, origin-level 95% |", "|---|---|---|---|---|"]
    from common import origin_boot, fmt
    for a, z in (("census-random", "shipped"), ("census-random", "lists150"), ("lists150", "shipped")):
        for b in (500, 1000, 2000):
            per = [(V[(a, i, b)][0] - V[(z, i, b)][0]) / b for i in pre]
            pg = sum(V[(a, i, b)] - V[(z, i, b)] for i in pre) / len(pre) / b * 100
            th = d[d.budget == b].pivot_table(index="i", columns="rule", values="thin_r100")
            L.append(f"| {a} - {z} | {b} | {fmt(*origin_boot(per))} | {pg[0]:+.2f} [{np.percentile(pg[1:], 2.5):+.2f}, {np.percentile(pg[1:], 97.5):+.2f}] | {fmt(*origin_boot((th[a] - th[z]).values))} |")
    lv = d.groupby(["rule", "budget"]).apply(lambda g: pd.Series({"hits_per_100": (g.V / g.budget).mean() * 100, "pages": g.pages.mean()})).round(2)
    txt = "\n".join(L) + "\n\nLevels (pre-ship mean):\n\n" + lv.to_markdown()
    print(txt); open(f"{OUT}/h24.md", "w").write(txt + "\n")


# ----------------------------------------------------------------- H25: density on the frozen export universe
def kcore_albums(X, k):
    X = X.tocsr().copy(); X.data[:] = 1
    r = np.ones(X.shape[0], bool); c = np.ones(X.shape[1], bool)
    while True:
        Xs = X[r][:, c]
        dr = np.asarray(Xs.sum(1)).ravel(); dc = np.asarray(Xs.sum(0)).ravel()
        rr, cc = np.flatnonzero(r), np.flatnonzero(c)
        nr, nc = dr >= k, dc >= k
        if nr.all() and nc.all():
            return int(c.sum())
        r[rr[~nr]] = False; c[cc[~nc]] = False
        if not r.any() or not c.any():
            return 0


def density(G, c, W, to):
    X = G.X.tocsr(); deg = np.asarray(X.sum(0)).ravel()
    owned = {to(k) for k, t in W.owned.items() if t < c.origin}
    om = np.array([e in owned for e in G.ents], bool)
    s = np.asarray(X[:, om].sum(1)).ravel()
    no = ~om
    Xn = X[:, np.flatnonzero(no)]; dn_ = np.asarray(Xn.sum(0)).ravel()
    extra = {"n_alb2": int((dn_ >= 2).sum()), "n_alb5": int((dn_ >= 5).sum()), "n_core2": kcore_albums(Xn, 2), "n_core3": kcore_albums(Xn, 3),
             "n_core5": kcore_albums(Xn, 5), "n_epn": Xn.nnz / max(1, X.shape[0] + Xn.shape[1])}
    return extra | {"alb2": int((deg >= 2).sum()), "alb3": int((deg >= 3).sum()), "alb5": int((deg >= 5).sum()),
            "core2": kcore_albums(X, 2), "core3": kcore_albums(X, 3), "core5": kcore_albums(X, 5),
            "epn": X.nnz / max(1, X.shape[0] + X.shape[1]), "deg1": float((deg[no] == 1).mean()) if no.any() else 0.0,
            "cyc4": float((s * (s - 1) / 2).sum()), "core2_popdeg": 0.0}


def h25():
    snap = os.environ.get("SNAP", "/work/data/snapshots/crawl-20261017T184704.db")
    W = ek.load_world(snap)
    from lib.bpdata import load_export
    x = load_export()
    gf = set(x.edges.fan_id.astype(int)) - {W.person}
    p20 = pd.DataFrame({"fan": x.edges.fan_id.astype(int).values, "key": x.edges.key.values,
                        "t": [ek._month_end(m) if m == m and m else 0 for m in x.edges.month], "src": "p20"})
    p20 = p20[p20.fan.isin(gf)]
    le = W.edges[(W.edges.src == "list") & W.edges.key.isin(set(W.owned))].sort_values("t", ascending=False)
    lists = {k: list(zip(g.fan.astype(int), g.t.astype(np.int64))) for k, g in le.groupby("key", sort=False)}
    to = ek.unit_of(W, "album")
    pages = {f: [(k, 0) for k in g.key] for f, g in p20.groupby("fan")}
    RWg = sim.World(pages, lists, lambda k: k, W.person, sorted(W.owned.items(), key=lambda z: -z[1]))
    cases = [c for _, c in ek.person_cases(W, "album", edges=W.edges[W.edges.src == "list"].head(1))]
    pre = [(i, c) for i, c in enumerate(cases) if c.tag == "pre"]
    full_deg = p20.assign(e=p20.key.map(to)).groupby("e").fan.nunique()
    ek_adm = ek.admissible
    # every graph fan with a 20-item page is a row: admissibility as non-strict with the 20-item pages as "crawled"
    W2 = ek.World(W.person, W.owned, W.wished, pd.concat([le, p20], ignore_index=True), W.meta, W.pages100, W.follows, W.name, W.min_shared)
    RULES = {"shipped": 2, "uniform": 2, "lists150": 3, "census-random": 3, "density-greedy": 3}
    if os.environ.get("RULES"):
        RULES = {r: RULES[r] for r in os.environ["RULES"].split(",")}

    def job(args):
        rule, seed, i = args
        c = cases[i]
        seeds = [k for k, t in RWg.owned if t < c.origin and k in RWg.lists]
        out = []
        if rule in ("census-random", "density-greedy"):
            q = p20[p20.t < c.origin]   # as of T: only page items the crawl could have seen
            pit = {f: set(g.key.map(to)) for f, g in q.groupby("fan")}
            L, P, cps = my_replay(RWg, rule, seeds, seed, max(BUDGETS), c.origin, page_items=pit)
            get = lambda b: (L[:cps[b][0]], P[:cps[b][1]])
        else:
            log, cps = sim.replay(RWg, rule, seeds, rng_seed=seed, budget=max(BUDGETS), as_of_ms=c.origin)
            Ls = [r[2] for r in log if r[1] == "list"]; Ps = [r[2] for r in log if r[1] == "page"]
            get = lambda b: (Ls[:cps[b][0]], Ps[:cps[b][1]])
        for b in BUDGETS:
            Lb, Pb = get(b)   # not L, P: get() closes over them (the first run sliced its own prefix)
            fans = set(Pb)
            e = pd.concat([p20[p20.fan.isin(fans)], le[le.key.isin(set(Lb)) & le.fan.isin(fans)]])
            G = ek.as_of(W2, c.origin, "album", e)
            if not G.ents:
                out.append((rule, seed, i, b, len(Lb), len(Pb), 0.0, 0.0, 0.0, {})); continue
            H = G.hist([c.history])
            r = {}
            for k, fn in (("pop60", lambda: bl.popularity(G, H, [-1], 60)), ("rp3", lambda: bl.rp3beta(G, H, [-1], 0.5, 0.0))):
                rr = ek.evaluate(G, [c], fn(), k); r[k] = float((rr["rank"].astype(float) < 100).mean()); ce = float(rr.in_universe.mean())
            dn = density(G, c, W, to)
            deg = np.asarray(G.X.sum(0)).ravel()
            core = [G.ents[j] for j in np.flatnonzero(deg >= 2)]
            dn["core2_popdeg"] = float(full_deg.reindex(core).mean()) if core else 0.0
            out.append((rule, seed, i, b, len(Lb), len(Pb), r["pop60"], r["rp3"], ce, dn))
        print(rule, seed, i, flush=True)
        return out

    import multiprocessing as mp
    from concurrent.futures import ProcessPoolExecutor
    jobs = [(r, s, i) for r, n in RULES.items() for s in range(n) for i, _ in pre]
    global _JOB; _JOB = job
    rows = []
    with ProcessPoolExecutor(int(os.environ.get("PROCS", "4")), mp_context=mp.get_context("fork")) as ex:
        for o in ex.map(_run, jobs):
            rows += o
    d = pd.DataFrame([dict(rule=a, seed=s, i=i, budget=b, lists=nl, pages=npg, pop60=p, rp3=q, ceil=ce, **dn) for a, s, i, b, nl, npg, p, q, ce, dn in rows])
    f = f"{OUT}/h25-rows.csv"
    if os.environ.get("RULES") and os.path.exists(f):   # rerun of some rules: keep the others' rows
        d = pd.concat([pd.read_csv(f).query("rule not in @RULES"), d])
    d.to_csv(f, index=False)


def _run(a):
    return _JOB(a)


def selfcheck():
    # k-core: a 2x2 biclique survives k=2, a pendant album and its fan do not
    X = sp.csr_matrix(np.array([[1, 1, 0], [1, 1, 0], [0, 0, 1]]))
    assert kcore_albums(X, 2) == 2 and kcore_albums(X, 3) == 0 and kcore_albums(X, 1) == 3
    # census-random: every 5th page from the low-overlap Bernoulli sample, census in shared order
    lists = {f"a{k}": [(f, 0) for f in range(40) if f % (k + 1) == 0 or f < 12] for k in range(8)}
    RW = sim.World({f: [] for f in range(40)}, lists, lambda k: k, -1, [])
    L, P, cps = my_replay(RW, "census-random", list(lists), 0, 30, 1, p_random=1.0)
    sh = {f: sum(any(g == f for g, _ in v) for v in lists.values()) for f in range(40)}
    assert all(sh[f] < 5 for f in P[4::5][:3]) and all(sh[f] >= 5 for j, f in enumerate(P[:15]) if j % 5 != 4), (P, sh)
    print("selfcheck ok")


if __name__ == "__main__":
    {"h24": h24, "h25": h25, "check": selfcheck}[sys.argv[1]]()
