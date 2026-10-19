"""Design-based value per call of crawl rules in the open population (prereg amendment 3: H11, H12).

The frozen-world replay credits list calls nothing by construction (critique-1, flaw 1). Here the rules choose among every
as-of buyer on the person's dated lists, and the value of what they fetch is estimated from two simple random samples of
100-item pages with known inclusion probabilities: world (round0-pages100, 1,000 of the export's 5,001 crawled fans) and
off-world (200 of the never-fetched list buyers). y_i(T) = the person's targets of origin T on fan i's page before T.

    SNAP=/work/data/snapshots/crawl-20261017T161037.db ml/bin/py research/r0/replay/designval.py [album|track]
"""
from __future__ import annotations
import csv, glob, hashlib, json, os, sys, time
from collections import defaultdict
from concurrent.futures import ProcessPoolExecutor
sys.path.insert(0, "/work"); sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np, pandas as pd
import lib.evalkit as ek
import sim

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
UNIT = sys.argv[1] if len(sys.argv) > 1 else "album"
BUDGETS = (500, 1000, 2000)
RULES = {"shipped": 2, "pages-first": 2, "lists150": 8}   # rule -> replay seeds (shipped and pages-first vary in ties only)
BANDS = [(0, 0, "0"), (1, 1, "1"), (2, 4, "2-4"), (5, 9, "5-9"), (10, 10**9, "10+")]
BOOT = 2000
CTX = {}


def band(s):
    return next(n for lo, hi, n in BANDS if lo <= s <= hi)


def setup():
    snap = os.environ["SNAP"]
    W = ek.load_world(snap)
    x = json.load(open(max(glob.glob("/work/data/exports/bandpass-export-*.json"), key=os.path.getmtime)))
    world = sorted(f["fanId"] for f in x["graph"]["fans"] if f["fanId"] != W.person)
    world_s = sorted(world, key=lambda i: hashlib.md5(f"round0:{i}".encode()).hexdigest())[:1000]   # seed_round0.py
    pool = {int(f) for k, v in x["storage"].items() if k.startswith("collectors:") for f in v.get("fanIds", [])} - set(world) - {W.person}
    off = [int(r["fan_id"]) for r in csv.DictReader(open(os.path.join(OUT, "offworld-design.csv")))]
    assert set(off) <= pool and len(set(world_s)) == 1000
    stratum = {f: "world" for f in world} | {f: "off" for f in pool}
    sampled = [(f, "world") for f in world_s] + [(f, "off") for f in off]
    pi = {"world": 1000 / len(world), "off": len(off) / len(pool)}
    # dated lists of the person's items, newest first (the person is not in them)
    le = W.edges[(W.edges.src == "list") & W.edges.key.isin(set(W.owned))].sort_values("t", ascending=False)
    lists = {k: list(zip(g.fan.astype(int), g.t.astype(np.int64))) for k, g in le.groupby("key", sort=False)}
    buyers = set(le.fan.astype(int))
    RW = sim.World({f: [] for f in buyers}, lists, lambda k: k, W.person, sorted(W.owned.items(), key=lambda z: -z[1]))
    cases = [c for _, c in ek.person_cases(W, UNIT, edges=W.edges[W.edges.src == "list"].head(1))]
    to = ek.unit_of(W, UNIT)
    pe = W.edges[(W.edges.src == "p100") & W.edges.fan.isin({f for f, _ in sampled})]
    Y = np.zeros((len(cases), len(sampled)))
    col = {f: j for j, (f, _) in enumerate(sampled)}
    for i, c in enumerate(cases):
        tg = set(c.targets)
        d = pe[pe.t < c.origin]
        cnt = defaultdict(set)
        for f, k in zip(d.fan, d.key):
            e = to(k)
            if e in tg:
                cnt[int(f)].add(e)
        for f, es in cnt.items():
            Y[i, col[f]] = len(es)
    # as-of overlap s_T for every buyer: lists of items had before T, memberships before T
    S = []
    for c in cases:
        had = {k for k, t in W.owned.items() if t < c.origin}
        m = le[le.key.isin(had) & (le.t < c.origin)]
        S.append(m.fan.astype(int).value_counts().to_dict())
    bandidx = defaultdict(list)
    for i in range(len(cases)):
        for j, (g, hh) in enumerate(sampled):
            bandidx[(i, hh, band(S[i].get(g, 0)))].append(j)
    bandidx = defaultdict(lambda: np.zeros(0, int), {k: np.array(v, int) for k, v in bandidx.items()})
    CTX.update(bandidx=bandidx)
    CTX.update(W=W, RW=RW, cases=cases, sampled=sampled, stratum=stratum, pi=pi, Y=Y, S=S, col=col, n_world=len(world), n_pool=len(pool))
    return snap


def job(args):
    rule, seed, i = args
    c = CTX["cases"][i]
    RW = CTX["RW"]
    seeds = [k for k, t in RW.owned if t < c.origin and k in RW.lists]
    log, cps = sim.replay(RW, rule, seeds, rng_seed=seed, budget=max(BUDGETS), as_of_ms=c.origin)
    pages = [r[2] for r in log if r[1] == "page"]
    return rule, seed, i, {b: (cps[b][0], pages[:cps[b][1]]) for b in BUDGETS}


MODES = ("prereg", "band", "world-band", "world-only")


def estimate(fetched, i, Wm, mode="prereg"):
    """V for one fetched set at origin i under every bootstrap draw (rows of Wm: multiplicities per sampled fan).
    Returns V per draw and the part of the point estimate that came from the band fallback.
    Modes (sensitivities, amendment 3 names only the first): prereg = the sampled fans inside the set, band fallback when
    none; band = every fetched fan at its stratum's sampled mean in its as-of band; world-band = world fans as prereg,
    off-world fans at the world stratum's band mean; world-only = off-world fans count zero (a lower bound)."""
    st, col, Y, S, sampled = CTX["stratum"], CTX["col"], CTX["Y"][i], CTX["S"][i], CTX["sampled"]
    V = np.zeros(Wm.shape[0]); fb0 = 0.0
    for h in ("world", "off"):
        F = [f for f in fetched if st.get(f) == h]
        if not F or (h == "off" and mode == "world-only"):
            continue
        js = np.array([col[f] for f in F if f in col], int)
        n = Wm[:, js].sum(1)
        num = Wm[:, js] @ Y[js]
        nb = defaultdict(int)
        for f in F:
            nb[band(S.get(f, 0))] += 1
        fbv = np.zeros(Wm.shape[0])
        hb = "world" if (h == "off" and mode == "world-band") else h
        for b, k in nb.items():
            jb = CTX["bandidx"][(i, hb, b)]
            if len(jb):
                den = Wm[:, jb].sum(1)
                fbv += k * np.divide(Wm[:, jb] @ Y[jb], den, out=np.zeros_like(den), where=den > 0)
        if mode == "band" or (h == "off" and mode == "world-band"):
            n = np.zeros_like(n)
        v = np.where(n > 0, len(F) * num / np.maximum(n, 1e-12), fbv)
        V += v
        if n[0] == 0:
            fb0 += v[0]
    return V, fb0


def main():
    t0 = time.time()
    snap = setup()
    cases, sampled, Y = CTX["cases"], CTX["sampled"], CTX["Y"]
    print(f"{UNIT}: {len(cases)} origins ({sum(c.tag == 'pre' for c in cases)} pre-ship), targets {[len(c.targets) for c in cases]}; "
          f"world {CTX['n_world']} (pi {CTX['pi']['world']:.3f}), off-world pool {CTX['n_pool']} (pi {CTX['pi']['off']:.5f}); {time.time()-t0:.0f}s", flush=True)
    import multiprocessing as mp, pickle
    pk = os.path.join(OUT, f"designval-{UNIT}-replays.pkl")
    if os.path.exists(pk):   # the replays do not depend on the unit's targets, only on the origins
        res = pickle.load(open(pk, "rb"))
    else:
        jobs = [(r, s, i) for r, n in RULES.items() for s in range(n) for i in range(len(cases))]
        with ProcessPoolExecutor(10, mp_context=mp.get_context("fork")) as ex:
            res = list(ex.map(job, jobs))
        pickle.dump(res, open(pk, "wb"))
    print(f"replays done {time.time()-t0:.0f}s", flush=True)
    st = CTX["stratum"]
    # per (rule, origin, budget): fetched sets per seed
    sets = defaultdict(list)
    meta = []
    for rule, seed, i, by in res:
        for b, (nl, F) in by.items():
            sets[(rule, i, b)].append(F)
            meta.append({"rule": rule, "seed": seed, "origin": i, "tag": cases[i].tag, "budget": b, "lists": nl, "pages": len(F),
                         "world": sum(st.get(f) == "world" for f in F), "off": sum(st.get(f) == "off" for f in F),
                         "pi0": sum(f not in st for f in F), "sampled": sum(f in CTX["col"] for f in F)})
    meta = pd.DataFrame(meta)
    meta.to_csv(os.path.join(OUT, f"designval-{UNIT}-sets.csv"), index=False)
    # bootstrap multiplicities: resample within stratum; draw 0 is the point estimate
    rng = np.random.default_rng(0)
    nw = sum(h == "world" for _, h in sampled)
    W_ = np.ones((BOOT + 1, len(sampled)))
    for k in range(1, BOOT + 1):
        a = np.bincount(rng.integers(0, nw, nw), minlength=nw)
        b = np.bincount(rng.integers(0, len(sampled) - nw, len(sampled) - nw), minlength=len(sampled) - nw)
        W_[k] = np.concatenate([a, b])
    # fallback-free fast path: precompute per set the index lists
    keys = sorted(sets)
    V = np.zeros((len(keys), BOOT + 1)); FB = np.zeros(len(keys))
    for n, key in enumerate(keys):
        rule, i, b = key
        for F in sets[key]:
            v, fb = estimate(F, i, W_)
            V[n] += v / len(sets[key])
            FB[n] += fb / len(sets[key])
    est = pd.DataFrame([{"rule": r, "origin": i, "tag": cases[i].tag, "budget": b, "V": V[n, 0], "fallback": FB[n]} for n, (r, i, b) in enumerate(keys)])
    est.to_csv(os.path.join(OUT, f"designval-{UNIT}.csv"), index=False)
    np.save(os.path.join(OUT, f"designval-{UNIT}-boot.npy"), V)
    json.dump([list(k) for k in keys], open(os.path.join(OUT, f"designval-{UNIT}-keys.json"), "w"))
    report(keys, V, FB, meta)
    sens = ["\nSensitivity of the paired differences to the estimator (pre-ship hits per 100 calls, interval over sampled pages)\n",
            "| estimator | difference | 500 | 1,000 | 2,000 |", "|---|---|---|---|---|"]
    pre = [i for i, c in enumerate(cases) if c.tag == "pre"]
    for mode in MODES:
        Vm = np.zeros((len(keys), BOOT + 1))
        for n, key in enumerate(keys):
            for F in sets[key]:
                Vm[n] += estimate(F, key[1], W_, mode)[0] / len(sets[key])
        idx = {k: n for n, k in enumerate(keys)}
        for a, z in (("lists150", "shipped"), ("lists150", "pages-first"), ("pages-first", "shipped")):
            cells = []
            for b in BUDGETS:
                dd = sum(Vm[idx[(a, i, b)]] - Vm[idx[(z, i, b)]] for i in pre) / b * 100
                cells.append(f"{dd[0]:+.1f} [{np.percentile(dd[1:], 2.5):+.1f}, {np.percentile(dd[1:], 97.5):+.1f}]")
            sens.append(f"| {mode} | {a} - {z} | " + " | ".join(cells) + " |")
        hp = {r: sum(Vm[idx[(r, i, 1000)], 0] for i in pre) / meta[(meta.rule == r) & (meta.budget == 1000) & (meta.tag == "pre")].groupby("origin").pages.mean().sum() for r in RULES}
        sens.append(f"| {mode} | hits per page at 1,000: " + ", ".join(f"{r} {v:.3f}" for r, v in hp.items()) + f"; lists150 / shipped {hp['lists150'] / hp['shipped']:.2f} | | | |")
    txt = "\n".join(sens)
    print(txt, flush=True)
    open(os.path.join(OUT, f"designval-{UNIT}.md"), "a").write(txt + "\n")
    dose()
    print(f"done {time.time()-t0:.0f}s")


def report(keys, V, FB, meta):
    cases = CTX["cases"]
    idx = {k: n for n, k in enumerate(keys)}
    pre = [i for i, c in enumerate(cases) if c.tag == "pre"]
    post = [i for i, c in enumerate(cases) if c.tag == "post"]
    ntg = {i: len(cases[i].targets) for i in range(len(cases))}
    lines = [f"\n## H11, {UNIT}: hits per call (target-page incidences per call, summed over origins), design-weighted\n",
             "| rule | budget | pre-ship hits per 100 calls [95%] | post-ship | pages (pre, mean) | hits per page (pre) | fallback share | pi=0 share of pages |", "|---|---|---|---|---|---|---|---|"]
    tot = lambda r, b, ii: sum(V[idx[(r, i, b)]] for i in ii)
    for r in RULES:
        for b in BUDGETS:
            v = tot(r, b, pre) / b * 100
            p = tot(r, b, post) / b * 100 if post else np.zeros(1)
            m = meta[(meta.rule == r) & (meta.budget == b) & (meta.tag == "pre")]
            fb = sum(FB[idx[(r, i, b)]] for i in pre) / max(1e-9, tot(r, b, pre)[0])
            lines.append(f"| {r} | {b} | {v[0]:.1f} [{np.percentile(v[1:], 2.5):.1f}, {np.percentile(v[1:], 97.5):.1f}] | {p[0]:.1f} [{np.percentile(p[1:], 2.5):.1f}, {np.percentile(p[1:], 97.5):.1f}] | "
                         f"{m.pages.mean():.0f} | {tot(r, b, pre)[0] / max(1, m.groupby('origin').pages.mean().sum()):.3f} | {fb:.0%} | {m.pi0.sum() / max(1, m.pages.sum()):.1%} |")
    lines += ["\nPaired differences, pre-ship hits per 100 calls (bootstrap over sampled pages within strata; second interval also resamples origins)\n",
              "| difference | budget | estimate | 95% (pages) | 95% (pages and origins) |", "|---|---|---|---|---|"]
    rng = np.random.default_rng(1)
    oi = np.array(pre)
    draws = oi[rng.integers(0, len(oi), (V.shape[1] - 1, len(oi)))]
    for a, z in (("lists150", "shipped"), ("lists150", "pages-first"), ("pages-first", "shipped")):
        for b in BUDGETS:
            d = (tot(a, b, pre) - tot(z, b, pre)) / b * 100
            per = np.array([V[idx[(a, i, b)]] - V[idx[(z, i, b)]] for i in range(len(cases))])  # origins x draws
            d2 = np.array([per[draws[k], k + 1].sum() for k in range(len(draws))]) / b * 100
            lines.append(f"| {a} - {z} | {b} | {d[0]:+.1f} | [{np.percentile(d[1:], 2.5):+.1f}, {np.percentile(d[1:], 97.5):+.1f}] | [{np.percentile(d2, 2.5):+.1f}, {np.percentile(d2, 97.5):+.1f}] |")
    lines += ["\nPer origin, hits per 100 calls at 1,000 calls (point)\n", "| origin | tag | targets | " + " | ".join(RULES) + " |", "|---|---|---|" + "---|" * len(RULES)]
    for i, c in enumerate(cases):
        lines.append(f"| {pd.Timestamp(c.origin, unit='ms').date()} | {c.tag} | {ntg[i]} | " + " | ".join(f"{V[idx[(r, i, 1000)], 0] / 10:.1f}" for r in RULES) + " |")
    txt = "\n".join(lines)
    print(txt, flush=True)
    open(os.path.join(OUT, f"designval-{UNIT}.md"), "w").write(txt + "\n")


def dose():
    """H12: per origin and as-of band, the population mean of y per page, design-weighted (per-stratum sample means
    combined with population counts), world and off-world apart; the pooled figure averages origins."""
    cases, sampled, Y, S, st = CTX["cases"], CTX["sampled"], CTX["Y"], CTX["S"], CTX["stratum"]
    rng = np.random.default_rng(2)
    hs = np.array([h for _, h in sampled])
    rows = []
    for i, c in enumerate(cases):
        cnt = defaultdict(int)
        for f, h in st.items():
            cnt[(h, band(S[i].get(f, 0)))] += 1
        bj = np.array([band(S[i].get(f, 0)) for f, _ in sampled])
        for _, _, b in BANDS:
            for h in ("world", "off"):
                js = np.flatnonzero((hs == h) & (bj == b))
                rows.append({"origin": i, "tag": c.tag, "band": b, "stratum": h, "N": cnt[(h, b)], "n": len(js), "ybar": Y[i, js].mean() if len(js) else np.nan, "js": js})
    d = pd.DataFrame(rows)
    # bootstrap: resample sampled fans within stratum
    nw = int((hs == "world").sum())
    def combined(sel):  # per (origin, band) design-weighted mean given resampled indices
        out = {}
        for (i, b), g in d.groupby(["origin", "band"]):
            num = den = 0.0
            for r in g.itertuples():
                js = sel[r.stratum](r.js)
                if r.N and len(js):
                    num += r.N * Y[i, js].mean(); den += r.N
                elif r.N:
                    num = np.nan   # a populated cell with no sample: the band's mean is undefined at this origin
            out[(i, b)] = num / den if den else np.nan
        return out
    ident = {"world": lambda js: js, "off": lambda js: js}
    point = combined(ident)
    boots = []
    for k in range(300):
        mult = np.concatenate([np.bincount(rng.integers(0, nw, nw), minlength=nw), np.bincount(rng.integers(0, len(hs) - nw, len(hs) - nw), minlength=len(hs) - nw)])
        rs = lambda js: np.repeat(js, mult[js])
        boots.append(combined({"world": rs, "off": rs}))
    pre = [i for i, c in enumerate(cases) if c.tag == "pre"]
    lines = [f"\n## H12, {UNIT}: as-of overlap band vs the person's targets per page (per 100 pages), origin-stratified, design-weighted\n",
             "| origin | " + " | ".join(f"{b} (world n / off n)" for _, _, b in BANDS) + " |", "|---|" + "---|" * len(BANDS)]
    for i, c in enumerate(cases):
        cells = []
        for _, _, b in BANDS:
            g = d[(d.origin == i) & (d.band == b)].set_index("stratum")
            cells.append(f"{point[(i, b)] * 100:.1f} ({g.n['world']}/{g.n['off']})")
        lines.append(f"| {pd.Timestamp(c.origin, unit='ms').date()} {c.tag} | " + " | ".join(cells) + " |")
    lines += ["\nWorld and off-world apart (per 100 pages, mean over pre-ship origins where the cell has a sample)\n", "| band | world | off-world |", "|---|---|---|"]
    for _, _, b in BANDS:
        cell = []
        for h in ("world", "off"):
            g = d[(d.band == b) & (d.stratum == h) & d.tag.eq("pre") & (d.n > 0)]
            cell.append(f"{g.ybar.mean() * 100:.1f} ({len(g)} origins, {g.n.sum()} fan-origins)" if len(g) else "none")
        lines.append(f"| {b} | {cell[0]} | {cell[1]} |")
    def pooled(est, b):
        v = [est[(i, b)] for i in pre if np.isfinite(est[(i, b)])]
        return np.mean(v) if v else np.nan
    def band5(est, i):  # 5+ = population-weighted 5-9 and 10+
        num = den = 0.0
        for b in ("5-9", "10+"):
            g = d[(d.origin == i) & (d.band == b)]
            N = g.N.sum()
            if N and np.isfinite(est[(i, b)]):
                num += N * est[(i, b)]; den += N
        return num / den if den else np.nan
    def ratios(est):
        b1 = np.nanmean([est[(i, "1")] for i in pre]); b24 = np.nanmean([est[(i, "2-4")] for i in pre]); b5 = np.nanmean([band5(est, i) for i in pre])
        return b1, b24, b5, b5 / b1 if b1 else np.inf, b24 / b5 if b5 else np.nan
    p = ratios(point)
    bs = np.array([ratios(e) for e in boots])
    lines += ["\nPooled over pre-ship origins (each origin weighs the same), per 100 pages, and the prereg ratios\n", "| quantity | estimate | 95% |", "|---|---|---|"]
    for j, name in enumerate(("band 1", "band 2-4", "band 5+", "5+ / 1 (kill < 2)", "2-4 / 5+ (kill < 0.5)")):
        sc = 100 if j < 3 else 1
        lo, hi = np.nanpercentile(bs[:, j], [2.5, 97.5])
        lines.append(f"| {name} | {p[j] * sc:.2f} | [{lo * sc:.2f}, {hi * sc:.2f}] |")
    txt = "\n".join(lines)
    print(txt, flush=True)
    open(os.path.join(OUT, f"designval-{UNIT}.md"), "a").write(txt + "\n")
    d.drop(columns="js").to_csv(os.path.join(OUT, f"designval-{UNIT}-dose.csv"), index=False)


if __name__ == "__main__":
    main()
