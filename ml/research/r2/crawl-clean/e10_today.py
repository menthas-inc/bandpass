"""E10 (prereg amendment 1): the additive replay from today's state, budgets 2,000 to 14,000. 0 calls.
Value per 100 calls: recall-weighted target incidences of the uniform val case fans at the monthly T (primary), the
person's cart hits (diagnostic). Post-stratified on (in the r1 pool or not) x as-of band, means from the Q samples.

    ml/bin/py research/r2/crawl-clean/e10_today.py      -> out/e10.md, out/e10-rows.csv
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from today import *

BUDGETS = (2000, 4000, 8000, 14000)
BANDS = ((1, 1), (2, 4), (5, 9), (10, 19), (20, 10 ** 9))
bandof = lambda v: next(j for j, (lo, hi) in enumerate(BANDS) if lo <= v <= hi)
CEN = ((20, 10 ** 9), (10, 19), (5, 9))
cband = lambda v: next((j for j, (lo, hi) in enumerate(CEN) if lo <= v <= hi), None)
BOOT = 2000
RULES = ("v2", "v2r20", "shipped-held", "uni2", "uni1")


def order(rule, s, Q, mem, seeds, n):
    h = lambda f: md5u(f"census-random:{f}")
    if rule in ("v2", "v2r20"):
        cen = sorted((f for f in Q if cband(s[f]) is not None), key=lambda f: (cband(s[f]), h(f)))
        if rule == "v2":
            return cen[:n]
        low = sorted((f for f in Q if 1 <= s[f] <= 4), key=lambda f: md5u(f"census-random:bern0:{f}"))
        out, ci, pj = [], 0, 0
        while len(out) < n and (ci < len(cen) or pj < len(low)):
            if pj < len(low) and ((len(out) + 1) % 20 == 0 or ci >= len(cen)):
                out.append(low[pj]); pj += 1
            else:
                out.append(cen[ci]); ci += 1
        return out
    if rule == "uni2":
        return sorted((f for f in Q if s[f] >= 2), key=lambda f: md5u(f"uni:{f}"))[:n]
    if rule == "uni1":
        return sorted(Q, key=lambda f: md5u(f"uni:{f}"))[:n]
    if rule == "shipped-held":     # e1_replay.shipped_held from today's state
        done, out = set(), []
        scatter = sorted(Q, key=lambda f: md5u(f"scatter:{f}"))
        while len(out) < n:
            chosen = {}
            for key in seeds:
                room = 15
                for f in sorted((f for f in mem.get(key, ()) if f in Q and f not in done), key=lambda f: (-s[f], md5u(f"0:{f}"))):
                    if room <= 0:
                        break
                    if f not in chosen:
                        chosen[f] = key; room -= 1
            units = sorted(chosen, key=lambda f: (-s[f], md5u(f"0:{f}")))
            pool = [f for f in scatter if f not in chosen and f not in done]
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
                take = pool[: n - len(out)]; out += take; done |= set(take)
        return out[:n]
    raise ValueError(rule)


def origin(T, targets_of, label):
    """Counts per (rule, budget, cell-band) and y per sample unit at one origin."""
    X = ctx(); W, le = X["W"], X["le"]
    s = s_T(T).to_dict()
    S0 = (X["paged"] - X["UNI"] - X["N5"]) | X["bgq"] | X["drop"] | set(X["stratum"])
    Q = {f for f in s if f not in S0}
    had = [k for k, t in sorted(W.owned.items(), key=lambda z: -z[1]) if t < T]
    m = le[le.key.isin(set(had)) & (le.t < T)]
    mem = {k: list(g.fan.astype(int)) for k, g in m.groupby("key", sort=False)}
    seeds = [k for k in had if k in mem]
    pool = X["pool"]
    cb = lambda f: (int(f in pool), bandof(s[f]))
    counts = {}
    for rule in RULES:
        P = order(rule, s, Q, mem, seeds, max(BUDGETS))
        for b in BUDGETS:
            counts[(rule, b)] = Counter(cb(f) for f in P[:b])
            counts[(rule, b, "n")] = len(P[:b])
    units = sorted(f for f in X["armpool"] if f in Q)
    tw = targets_of(T)                                   # entity -> weight
    pc = X["E"][(X["E"].src == "p100") & X["E"].fan.isin(set(units)) & (X["E"].t < T)]
    pc = pc.assign(ent=pc.key.map(X["to"])).drop_duplicates(["fan", "ent"])
    y = pc.assign(w=pc.ent.map(tw).fillna(0)).groupby("fan").w.sum()
    yv = np.array([y.get(f, 0.0) for f in units])
    ucb = [cb(f) for f in units]
    N = Counter(cb(f) for f in Q)
    log(label, pd.Timestamp(T, unit="ms").date(), "Q", len(Q), "units", len(units), "sum y", round(float(yv.sum()), 2))
    return dict(T=T, counts=counts, units=units, y=yv, ucb=ucb, N=N)


def fan_targets(T):
    X = ctx(); pc = X["pc"]; mine = X["mine"]
    tw = Counter()
    for f, g in pc.groupby("fan"):
        if X["stratum"][f] != "uniform":
            continue
        hist = set(g.ent[g.t < T])
        tg = set(g.ent[(g.t >= T) & (g.t < T + H30)]) - hist - mine
        if len(hist) >= 3 and tg:
            for e in tg:
                tw[e] += 1 / len(tg)
    return tw


def person_targets_fn(carts):
    by = {c.origin: c for c in carts}
    return lambda T: {e: 1.0 for e in by[T].targets}


def values(O, Wb):
    """V[draw, rule, budget] per origin; Wb: unit -> draw weights (same draw across origins, units keyed by fan)."""
    out = {}
    for o in O:
        ucb = o["ucb"]; keys = sorted(set(ucb) | set(o["N"]))
        wmat = np.stack([Wb(f) for f in o["units"]], 1) if o["units"] else np.zeros((BOOT + 1, 0))
        means, lev = {}, {}
        for k in keys:
            js = [j for j, c in enumerate(ucb) if c == k]
            if js:
                den = wmat[:, js].sum(1)
                means[k] = np.divide(wmat[:, js] @ o["y"][js], den, out=np.zeros_like(den), where=den > 0)
        for b in set(k[1] for k in keys):          # pooled band mean (N-weighted over cells) as the fallback
            num = sum(o["N"][k] * means[k] for k in means if k[1] == b); den = sum(o["N"][k] for k in means if k[1] == b)
            lev[b] = num / den if den else np.zeros(BOOT + 1)
        fb = 0.0; tot = 0.0
        for rule in RULES:
            for bud in BUDGETS:
                c = o["counts"][(rule, bud)]
                V = np.zeros(BOOT + 1)
                for k, n in c.items():
                    m = means.get(k)
                    if m is None:
                        m = lev.get(k[1], np.zeros(BOOT + 1)); fb += n * m[0]
                    V += n * m; tot += n * m[0]
                out[(o["T"], rule, bud)] = V / max(o["counts"][(rule, bud, "n")], 1) * 100
        o["fallback_share"] = fb / tot if tot else 0.0
    return out


def main():
    X = ctx(); W = X["W"]
    carts = [c for _, c in ek.person_cases(W, "album", origins=ek.cart_origins(W), edges=W.edges[W.edges.src == "list"].head(1)) if c.tag == "pre"]
    pk = os.path.join(OUT, "e10-origins.pkl")
    if os.path.exists(pk):
        OF, OP = pickle.load(open(pk, "rb"))
    else:
        OF = [origin(T, fan_targets, "fan") for T in TS]
        OP = [origin(c.origin, person_targets_fn(carts), "cart") for c in carts]
        pickle.dump((OF, OP), open(pk, "wb"))
    rng = np.random.default_rng(0)
    allunits = sorted(set().union(*[o["units"] for o in OF + OP]))
    # design bootstrap: units resampled within (pool cell, sample) groups once per draw, shared across origins
    grp = {f: (int(f in X["pool"]), "N5" if f in X["N5"] else "UNI") for f in allunits}
    Wd = {}
    for g in set(grp.values()):
        fs = [f for f in allunits if grp[f] == g]
        M = np.ones((BOOT + 1, len(fs)))
        for k in range(1, BOOT + 1):
            M[k] = np.bincount(rng.integers(0, len(fs), len(fs)), minlength=len(fs))
        for j, f in enumerate(fs):
            Wd[f] = M[:, j]
    L = ["# E10: additive replay from today's state (prereg amendment 1)", "",
         "Start state: every non-sample paged fan plus bg-round0's queue. Per 100 calls; 95% intervals over design units and origins.", ""]
    rows = []
    for label, O in (("fans (uniform val, recall-weighted target incidences, 12 monthly T)", OF), ("person (diagnostic, exposure-confounded; cart hits, 16 pre-ship carts)", OP)):
        V = values(O, lambda f: Wd[f])
        Ts = [o["T"] for o in O]
        pick = rng.integers(0, len(Ts), (BOOT, len(Ts)))
        def stat(rule, bud, base=None):
            A = np.stack([V[(T, rule, bud)] - (V[(T, base, bud)] if base else 0) for T in Ts], 1)   # draws x origins
            pt = A[0].mean(); bs = np.array([A[k + 1, pick[k]].mean() for k in range(BOOT)])
            return pt, np.quantile(bs, .025), np.quantile(bs, .975)
        L += [f"## {label}", "", f"fallback share (pooled band mean): {np.mean([o['fallback_share'] for o in O]):.1%}; Q size {np.mean([sum(o['N'].values()) for o in O]):.0f}; sample units {np.mean([len(o['units']) for o in O]):.0f}", "",
              "| rule | " + " | ".join(str(b) for b in BUDGETS) + " |", "|---|" + "---|" * len(BUDGETS)]
        for rule in RULES:
            L.append(f"| {rule} | " + " | ".join("%.3f [%.3f, %.3f]" % stat(rule, b) for b in BUDGETS) + " |")
        L += ["", "| difference | " + " | ".join(str(b) for b in BUDGETS) + " |", "|---|" + "---|" * len(BUDGETS)]
        for a, b_ in (("v2", "shipped-held"), ("v2", "uni2"), ("v2", "uni1"), ("v2r20", "v2")):
            L.append(f"| {a} - {b_} | " + " | ".join("%+.3f [%+.3f, %+.3f]" % stat(a, b, b_) for b in BUDGETS) + " |")
            for b in BUDGETS:
                rows.append((label.split()[0], a, b_, b, *stat(a, b, b_)))
        comp = Counter()
        for o in O:
            for b in BUDGETS:
                for k, n in o["counts"][("v2", b)].items():
                    comp[(b, k[1])] += n / len(O)
        L += ["", "v2's picks by as-of band (mean per origin): " + "; ".join(f"{b}: " + ", ".join(f"{['1', '2-4', '5-9', '10-19', '20+'][j]} {comp[(b, j)]:.0f}" for j in range(5) if comp[(b, j)]) for b in BUDGETS), ""]
    pd.DataFrame(rows, columns=["who", "a", "b", "budget", "point", "lo", "hi"]).to_csv(os.path.join(OUT, "e10-rows.csv"), index=False)
    open(os.path.join(OUT, "e10.md"), "w").write("\n".join(L) + "\n"); print("\n".join(L))


if __name__ == "__main__":
    main()
