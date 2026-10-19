"""E1 (H26) and the v2 curve: page-crawl rules replayed on the open population U, valued by the person's targets on the
fetched pages (hits per 100 calls), with a post-stratified design estimator over the known-pi samples (world.py).

    ml/bin/py research/r2/crawl-clean/e1_replay.py [check]
"""
from __future__ import annotations
import hashlib, os, pickle, random, sys, time
from collections import defaultdict
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r0/replay"); sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np, pandas as pd
import lib.evalkit as ek
import sim
from world import load, OUT

BUDGETS = (500, 1000, 2000)
BANDS = ((1, 1), (2, 4), (5, 9), (10, 19), (20, 10 ** 9))
CENSUS = ((20, 10 ** 9), (10, 19), (5, 9))
BOOT = 2000
md5u = lambda s: int(hashlib.md5(s.encode()).hexdigest(), 16) / 2 ** 128
bandof = lambda s: next(j for j, (lo, hi) in enumerate(BANDS) if lo <= s <= hi)
X = {}


def census_order(s, salt, bands=CENSUS, done=()):
    band = lambda v: next((j for j, (lo, hi) in enumerate(bands) if lo <= v <= hi), None)
    pre = "" if salt == 0 else f"{salt}:"
    c = [f for f, v in s.items() if band(v) is not None and f not in done]
    return sorted(c, key=lambda f: (band(s[f]), md5u(f"{pre}census-random:{f}")))


def bern_pool(s, p=0.01, rnd=0, lo=1, hi=4):
    return sorted((f for f, v in s.items() if lo <= v <= hi and md5u(f"census-random:bern{rnd}:{f}") < p), key=lambda f: md5u(f"census-random:bern{rnd}:{f}"))


def mix(census, pool, n, every):
    """run.py's plan_order: every `every`-th slot from the random pool, census otherwise; either fills when the other ends."""
    census, pool, out = list(census), list(pool), []
    while len(out) < n and (census or pool):
        if pool and every and ((len(out) + 1) % every == 0 or not census):
            out.append(pool.pop(0))
        elif census:
            out.append(census.pop(0))
        else:
            break
    return out


def shipped_held(i, salt, n):
    """sim.shipped_frontier with every list already read: per list (newest seed first) the top 15 unfetched members by
    s_T, union in s_T order, one exploration fan in fixed scatter order after every 4; rebuilt when used up."""
    s, mem, seeds = X["s"][i], X["mem"][i], X["seeds"][i]
    tie = lambda f: sim.h(f"{salt}:{f}")
    done, out = set(), []
    while len(out) < n:
        chosen = {}
        for key in seeds:
            room = sim.PER_ITEM
            for f in sorted((f for f in mem.get(key, ()) if f not in done), key=lambda f: (-s[f], tie(f))):
                if room <= 0:
                    break
                if f not in chosen:
                    chosen[f] = key; room -= 1
        units = sorted(chosen, key=lambda f: (-s[f], tie(f)))
        pool = sorted((f for f in s if f not in chosen and f not in done), key=lambda f: sim.h(f"scatter:{f}"))
        if not units and not pool:
            break
        k = 0
        for j, f in enumerate(units):
            out.append(f); done.add(f)
            if j % 4 == 3 and k < len(pool):
                out.append(pool[k]); done.add(pool[k]); k += 1
            if len(out) >= n:
                break
        if not units:
            take = pool[: n - len(out)]
            out += take; done |= set(take)
    return out[:n]


def rule_pages(rule, i, salt, n=max(BUDGETS)):
    s = X["s"][i]
    if rule == "census0":
        return census_order(s, salt)[:n]
    if rule == "runpy":
        return mix(census_order(s, salt), bern_pool(s), n, 5)
    if rule == "runpy20":
        return mix(census_order(s, salt), bern_pool(s), n, 20)
    if rule == "census-int":   # v2's integer bands: s descending, hash inside an integer, census s >= 5
        return census_order(s, salt, tuple((v, v) for v in range(max(s.values()), 4, -1)))[:n]
    if rule == "v2":           # integer bands, 1 slot in 20 from the Bernoulli sample below 5
        return mix(census_order(s, salt, tuple((v, v) for v in range(max(s.values()), 4, -1))), bern_pool(s), n, 20)
    if rule == "v2-plan":      # the policy file's own plan_order, fed as-of overlap (the contract's curve)
        import importlib.util
        spec = importlib.util.spec_from_file_location("v2run", os.path.join(os.path.dirname(os.path.abspath(__file__)), "policy", "run.py"))
        m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
        if salt:
            m.census_hash = lambda f, _s=salt: md5u(f"{_s}:census-random:{f}")
        return [r[0] for r in m.plan_order(s, set(), n, 0)[0]]
    if rule == "l150order":
        pre = f"{salt}:"
        return sorted((f for f, v in s.items() if v >= 2), key=lambda f: (-s[f], md5u(pre + str(f))))[:n]
    if rule == "shipped-held":
        return shipped_held(i, salt, n)
    raise ValueError(rule)


def sim_job(a):
    rule, seed, i = a
    log, cps = sim.replay(X["RW"], rule, X["seeds"][i], rng_seed=seed, budget=max(BUDGETS), as_of_ms=X["cases"][i].origin)
    pages = [r[2] for r in log if r[1] == "page"]
    return rule, seed, i, {b: pages[:cps[b][1]] for b in BUDGETS}, {b: cps[b][0] for b in BUDGETS}


def my_job(a):
    rule, salt, i = a
    P = rule_pages(rule, i, salt)
    return rule, salt, i, {b: P[:b] for b in BUDGETS}, {b: 0 for b in BUDGETS}


def setup():
    C = load()
    W, le, cell, sampled = C["W"], C["le"], C["cell"], C["sampled"]
    lists = {k: list(zip(g.fan.astype(int), g.t.astype(np.int64))) for k, g in le.groupby("key", sort=False)}
    U = sorted(C["U"])
    RW = sim.World({f: [] for f in U}, lists, lambda k: k, W.person, sorted(W.owned.items(), key=lambda z: -z[1]))
    q = [c for _, c in ek.person_cases(W, "album", edges=W.edges[W.edges.src == "list"].head(1))]
    k = [c for _, c in ek.person_cases(W, "album", origins=ek.cart_origins(W), edges=W.edges[W.edges.src == "list"].head(1))]
    cases = q + k
    kind = ["quarter"] * len(q) + ["cart"] * len(k)
    to = ek.unit_of(W, "album")
    S = sorted(f for f in sampled if f in cell)               # sampled units of U
    col = {f: j for j, f in enumerate(S)}
    pe = W.edges[(W.edges.src == "p100") & W.edges.fan.isin(set(S))]
    pe = pe.assign(e=pe.key.map(to))
    s_list, mem_list, seeds_list = [], [], []
    owned = sorted(W.owned.items(), key=lambda z: -z[1])
    Y = np.zeros((len(cases), len(S)))
    for i, c in enumerate(cases):
        had = {kk for kk, t in W.owned.items() if t < c.origin}
        m = le[le.key.isin(had) & (le.t < c.origin)]
        s_list.append(m.fan.astype(int).value_counts().to_dict())
        mem_list.append({kk: list(g.fan.astype(int)) for kk, g in m.groupby("key", sort=False)})
        seeds_list.append([kk for kk, t in owned if t < c.origin and kk in lists])
        d = pe[(pe.t < c.origin) & pe.e.isin(set(c.targets))]
        for f, n in d.groupby("fan").e.nunique().items():
            Y[i, col[int(f)]] = n
    cells = sorted(set(cell.values()))
    N = {}   # (i, cell, band) -> population count
    for i in range(len(cases)):
        cnt = defaultdict(int)
        for f, v in s_list[i].items():
            cnt[(cell[f], bandof(v))] += 1
        N[i] = cnt
    X.update(W=W, RW=RW, cases=cases, kind=kind, S=S, col=col, Y=Y, s=s_list, mem=mem_list, seeds=seeds_list, cell=cell, cells=cells, N=N,
             Scell=np.array([cell[f] for f in S]))


def boot_weights(seed=0):
    rng = np.random.default_rng(seed)
    Sc = X["Scell"]
    Wm = np.ones((BOOT + 1, len(Sc)))
    for c in set(Sc):
        js = np.flatnonzero(Sc == c)
        for k in range(1, BOOT + 1):
            Wm[k, js] = np.bincount(rng.integers(0, len(js), len(js)), minlength=len(js))
    return Wm


def estimate(F, i, Wm, mode="prereg"):
    """V (target-page incidences of the fetched set F at origin i) per bootstrap draw; and the point's share by level
    (0 sampled-in-set, 1 cell-band mean, 2 pooled off-world band mean)."""
    s, cell, col, Y = X["s"][i], X["cell"], X["col"], X["Y"][i]
    grp = defaultdict(list)
    for f in F:
        grp[(cell[f], bandof(s[f]))].append(f)
    V = np.zeros(Wm.shape[0]); lev = np.zeros(3)
    Sc = X["Scell"]
    cache = X.setdefault("_cb", {}).setdefault((i, id(Wm)), {})   # cell-band and pooled means per origin, computed once
    if "sb" not in cache:
        cache["sb"] = np.array([bandof(s.get(f, 0)) if s.get(f, 0) > 0 else -1 for f in X["S"]])
    sb = cache["sb"]
    def cellband_mean(c, b):
        if (c, b) in cache:
            return cache[(c, b)]
        js = np.flatnonzero((Sc == c) & (sb == b))
        if not len(js):
            cache[(c, b)] = None
            return None
        den = Wm[:, js].sum(1)
        cache[(c, b)] = np.divide(Wm[:, js] @ Y[js], den, out=np.zeros_like(den), where=den > 0)
        return cache[(c, b)]
    pooled = cache.setdefault("pooled", {})
    def pooled_mean(b):
        if b not in pooled:
            num = np.zeros(Wm.shape[0]); den = 0.0
            for c in X["cells"]:
                if c == "world":
                    continue
                m = cellband_mean(c, b)
                if m is not None and X["N"][i][(c, b)]:
                    num += X["N"][i][(c, b)] * m; den += X["N"][i][(c, b)]
            pooled[b] = num / den if den else np.zeros(Wm.shape[0])
        return pooled[b]
    for (c, b), fs in grp.items():
        n = len(fs)
        if mode == "zero-none" and c.endswith(":none"):
            continue
        js = np.array([col[f] for f in fs if f in col], int)
        m = None
        if mode == "prereg" and len(js):
            den = Wm[:, js].sum(1)
            m0 = np.divide(Wm[:, js] @ Y[js], den, out=np.full_like(den, np.nan), where=den > 0)
            fb = cellband_mean(c, b)
            m = np.where(np.isnan(m0), fb if fb is not None else pooled_mean(b), m0); L = 0
        if m is None:
            m = cellband_mean(c, b); L = 1
            if m is None:
                m = pooled_mean(b); L = 2
        V += n * m; lev[L] += n * m[0]
    return V, lev


def main():
    t0 = time.time()
    setup()
    cases = X["cases"]
    print(f"{len(cases)} origins, U {len(X['cell'])}, sampled {len(X['S'])}, setup {time.time() - t0:.0f}s", flush=True)
    pk = os.path.join(OUT, "e1-replays.pkl")
    res = pickle.load(open(pk, "rb")) if os.path.exists(pk) else []
    have = {(r[0], r[1], r[2]) for r in res}
    import multiprocessing as mp
    from concurrent.futures import ProcessPoolExecutor
    MY = ("runpy", "census0", "runpy20", "l150order", "shipped-held", "census-int", "v2", "v2-plan")
    jobs_my = [(r, s, i) for r in MY for s in range(4) for i in range(len(cases)) if (r, s, i) not in have]
    # shortcut: lists150 and the second shipped seed at quarterly origins only (sim.replay is ~2 min a job on a shared CPU);
    # carts get shipped seed 0. Upgrade when the machine is free.
    jobs_sim = [(r, s, i) for r, n in (("shipped", 2), ("lists150", 4)) for s in range(n) for i in range(len(cases))
                if (r, s, i) not in have and (X["kind"][i] == "quarter" or (r, s) == ("shipped", 0))]
    with ProcessPoolExecutor(int(os.environ.get("PROCS", "6")), mp_context=mp.get_context("fork")) as ex:
        for r in ex.map(my_job, jobs_my):
            res.append(r)
        print(f"my rules done {time.time() - t0:.0f}s", flush=True)
        pickle.dump(res, open(pk, "wb"))
        for n, r in enumerate(ex.map(sim_job, jobs_sim)):
            res.append(r)
            pickle.dump(res, open(pk, "wb"))
            if n % 5 == 0:
                print("sim", n, len(jobs_sim), f"{time.time() - t0:.0f}s", flush=True)
    pickle.dump(res, open(pk, "wb"))
    Wm = boot_weights()
    rows, boots = [], {}
    for mode in ("prereg", "cell", "zero-none"):
        acc = defaultdict(list)
        for rule, seed, i, by, nl in res:
            for b in BUDGETS:
                V, lev = estimate(by[b], i, Wm, mode)
                acc[(rule, i, b)].append((V, lev, len(by[b]), nl[b]))
        for (rule, i, b), L in acc.items():
            V = np.mean([v for v, *_ in L], 0); lev = np.mean([l for _, l, *_ in L], 0)
            boots[(mode, rule, i, b)] = V
            rows.append(dict(mode=mode, rule=rule, i=i, kind=X["kind"][i], tag=cases[i].tag, origin=cases[i].origin, budget=b, V=V[0],
                             lev0=lev[0], lev1=lev[1], lev2=lev[2], pages=np.mean([p for *_, p, _ in L]), lists=np.mean([q for *_, q in L])))
    d = pd.DataFrame(rows)
    d.to_csv(os.path.join(OUT, "e1-rows.csv"), index=False)
    pickle.dump(boots, open(os.path.join(OUT, "e1-boots.pkl"), "wb"))
    print(f"done {time.time() - t0:.0f}s")


def check():
    # mix: one slot in five from the pool, census fills when the pool ends; census bands in order with hash inside
    o = mix(list(range(100)), [-1, -2], 12, 5)
    assert o[4] == -1 and o[9] == -2 and len(o) == 12 and o[:4] == [0, 1, 2, 3]
    s = {f: (25 - f % 25) for f in range(500)}
    c = census_order(s, 0)
    b = [next(j for j, (lo, hi) in enumerate(CENSUS) if lo <= s[f] <= hi) for f in c]
    assert b == sorted(b) and all(s[f] >= 5 for f in c)
    ci = census_order(s, 0, tuple((v, v) for v in range(25, 4, -1)))
    assert [s[f] for f in ci] == sorted((s[f] for f in ci), reverse=True)
    assert all(1 <= s[f] <= 4 for f in bern_pool(s, p=0.5))
    print("check ok")


if __name__ == "__main__":
    check()
    if "check" not in sys.argv:
        main()
