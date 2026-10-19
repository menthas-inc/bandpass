"""Prereg addendum 3 (after critique-1): the person's carts (P1), the train-bucket and T4 replications (P2), 012 at three
cutoffs (P3). Frozen configs only, plus the grids the transfer check (P4) needs. 0 calls.

    ml/bin/py research/r1/structure/r2.py STRICT=1 <out> person_cart band
    ml/bin/py research/r1/structure/r2.py T=2026-07-01 STRICT=1 BUCKETS=train,val TAG=T1 <out> fan band
    ml/bin/py research/r1/structure/r2.py T=2026-07-01 STRICT=1 TAG=T1 <out> port album
"""
import os, sys
sys.path.insert(0, "/work")
src = open("/work/research/r1/structure/run.py").read()
exec(src.split("def grid(")[0])  # loader, rp3_two, recent_X, blend, constants (as controls.py does)
exec("def covariates(" + src.split("def covariates(")[1].split("for unit in units:")[0])
TAG = os.environ.get("TAG", "")
BUCKETS = tuple(os.environ.get("BUCKETS", "val").split(","))
RP, TW = (0.75, 0.0), (0.75, 0.0)


def pop2(G, H, selves, w, g):
    pall = np.asarray(bl.popularity(G, H, selves, None))[0]
    m = np.median(pall[pall > 0]) if (pall > 0).any() else 1
    pw = np.asarray(bl.popularity(G, H, selves, w))[0]
    return np.broadcast_to((np.log1p(pw) + g * np.log1p(pall / m)).astype(np.float32), (H.shape[0], len(G.ents)))


def band_grid(G, cases, full):
    """full: every pop, pop2 and rp3 config (transfer); else the frozen ones only."""
    H = G.hist([c.history for c in cases])
    selves = [c.self_row for c in cases]
    rows = []
    ev = lambda name, S: rows.append(ek.evaluate(G, cases, S, name))
    for w in (WINDOWS if full else [730]):
        ev(f"pop|w={w}", bl.popularity(G, H, selves, w))
    for w, g in (BLEND if full else [(30, 2)]):
        ev(f"pop2|w={w},g={g}", pop2(G, H, selves, w, g))
    for a, b in (RP3 if full else [RP]):
        S = bl.rp3beta(G, H, selves, a, b)
        ev(f"rp3|a={a},b={b}", S)
        if (a, b) == (0.5, 0.0):
            ev("blend|w=30,g=2", blend(np.asarray(bl.popularity(G, H, selves, 30)), S)(2))
        del S
    Xs = ek.shuffle_X(G, 0)
    ev(f"shuf-rp3|a={TW[0]},b={TW[1]}", bl.rp3beta(G, H, selves, *TW, X=Xs))
    del Xs
    for w, a in ((365, 0.75), (120, 0.5)):
        ev(f"rrp3|w={w},a={a}", rp3_two(G, H, selves, a, G.X, recent_X(G, w)))
    ev("ctl|random", ek.random_scores(G, H, selves))
    return rows


def pool_auc(G, cases, S_port, S_other, names):
    """Order, not reach: each target the port scores, ranked within the port's scored pool by each ranker (ties half)."""
    H = G.hist([c.history for c in cases])
    out = []
    for i, c in enumerate(cases):
        pool = np.flatnonzero(S_port[i] > 0)
        bad = set(H[i].indices) | set(G.excluded)
        pool = np.array([j for j in pool if j not in bad])
        if len(pool) < 2:
            continue
        ps = set(pool.tolist())
        for t in c.targets:
            j = G.ent_index.get(t)
            if j is None or j not in ps:
                continue
            rec = [c.fan, c.origin, t]
            for S in (S_port, S_other):
                v = S[i, pool]; x = S[i, j]
                rec.append(((v < x).sum() + 0.5 * ((v == x).sum() - 1)) / (len(pool) - 1))
            out.append(rec)
    return pd.DataFrame(out, columns=["fan", "origin", "target"] + [f"pool_auc_{n}" for n in names])


def cbpop(G, H, selves, k, v):
    """S10: popularity among the case's own co-buyers (fans sharing >= k history entities; the case's row excluded)."""
    O = (H @ G.X.T).toarray()
    for i, r in enumerate(selves):
        if r >= 0:
            O[i, r] = 0
    M = sp.csr_matrix((O >= k).astype(np.float32))
    allc = (M @ G.X).toarray().astype(np.float32)
    if v == "all":
        return allc
    rec = (M @ recent_X(G, 30)).toarray()
    m = np.array([np.median(r[r > 0]) if (r > 0).any() else 1 for r in allc])[:, None]
    return (np.log1p(rec) + 2 * np.log1p(allc / m)).astype(np.float32)


CB = [(k, v) for k in (1, 3, 9) for v in ("all", "two")]


def cb_rows(G, cases):
    H = G.hist([c.history for c in cases]); selves = [c.self_row for c in cases]
    return [ek.evaluate(G, cases, cbpop(G, H, selves, k, v), f"cbpop|k={k},v={v}") for k, v in CB]


for unit in units:
    if task == "fan_cb":
        p = f"{out}/cb_{unit}_{TAG}.parquet"
        if os.path.exists(p):
            continue
        G = ek.as_of(W, T, unit, strict=STRICT)
        cases = ek.fan_cases(W, G, buckets=BUCKETS)
        pd.concat(cb_rows(G, cases)).assign(unit=unit, task="fan").to_parquet(p)
        log(unit, TAG, "cbpop done", len(cases))
    if task == "person_cart_cb":
        p = f"{out}/cb_person_cart_{unit}.parquet"
        rows = []
        for Gp, c in ek.person_cases(W, unit, origins=ek.cart_origins(W), strict=STRICT, post_ship=False):
            rows += cb_rows(Gp, [c])
        pd.concat(rows).assign(unit=unit, task="person_cart").to_parquet(p)
        log(unit, "person cart cbpop done")
    if task == "person_cart_port":
        from lib.port012 import Port012
        p = f"{out}/port_person_cart_{unit}.parquet"
        rows = []
        for Gp, c in ek.person_cases(W, unit, origins=ek.cart_origins(W), strict=STRICT, post_ship=False):
            H = Gp.hist([c.history])
            rows.append(ek.evaluate(Gp, [c], Port012(W, Gp, W.follows).fit(0.01, 120).scores([c]), "012|l2=0.01,steps=120"))
            for w, g in ((30, 0.5), (60, 2)):
                rows.append(ek.evaluate(Gp, [c], pop2(Gp, H, [-1], w, g), f"pop2|w={w},g={g}"))
            log(unit, "port cart", pd.Timestamp(c.origin, unit="ms"), "targets", len(c.targets))
        pd.concat(rows).assign(unit=unit, task="person_cart").to_parquet(p)
    if task == "person_cart":
        SINCE = os.environ.get("SINCE", "2024-01-01")
        p = f"{out}/person_cart_{unit}{'' if SINCE == '2024-01-01' else '_' + SINCE[:4]}.parquet"
        if os.path.exists(p):
            continue
        org = ek.cart_origins(W, since=SINCE)
        rows = []
        for Gp, c in ek.person_cases(W, unit, origins=org, strict=STRICT, post_ship=False):
            rows += band_grid(Gp, [c], True)
            log(unit, "cart", pd.Timestamp(c.origin, unit="ms"), "targets", len(c.targets))
        pd.concat(rows).assign(unit=unit, task="person_cart").to_parquet(p)
        log(unit, "carts done", len(org), "origins")
    if task == "fan":
        p = f"{out}/fan_{unit}_{TAG}.parquet"
        if os.path.exists(p):
            continue
        G = ek.as_of(W, T, unit, strict=STRICT)
        cases = ek.fan_cases(W, G, buckets=BUCKETS)
        log(unit, TAG, "cases", len(cases), "by bucket", pd.Series([c.tag for c in cases]).value_counts().to_dict())
        covariates(G, cases).assign(bucket=[c.tag for c in cases]).to_parquet(f"{out}/cov_{unit}_{TAG}.parquet")
        pd.concat(band_grid(G, cases, False)).assign(unit=unit, task="fan").to_parquet(p)
        log(unit, TAG, "done")
    if task == "port":
        p = f"{out}/port_{unit}_{TAG}.parquet"
        if os.path.exists(p):
            continue
        from lib.port012 import Port012
        G = ek.as_of(W, T, unit, strict=STRICT)
        cases = ek.fan_cases(W, G)
        H = G.hist([c.history for c in cases]); selves = [c.self_row for c in cases]
        log(unit, TAG, "port cases", len(cases))
        S_p = Port012(W, G, W.follows).fit(0.01, 120).scores(cases, {})
        S_2 = np.array(pop2(G, H, selves, 30, 0.5))
        S_a = np.array(pop2(G, H, selves, 60, 2))  # the AUC-selected pop2
        cut = S_a.copy()  # pop2 (AUC config) cut to its own top 1,000 candidates
        for i, c in enumerate(cases):
            s = cut[i].copy(); s[H[i].indices] = -np.inf; s[list(G.excluded)] = -np.inf
            keep = np.argsort(-s)[:1000]; m = np.zeros(len(s), bool); m[keep] = True
            cut[i, ~m] = 0
        rows = [ek.evaluate(G, cases, S_p, "012|l2=0.01,steps=120"), ek.evaluate(G, cases, S_2, "pop2|w=30,g=0.5"),
                ek.evaluate(G, cases, S_a, "pop2|w=60,g=2"), ek.evaluate(G, cases, cut, "pop2cut1000|w=60,g=2")]
        pd.concat(rows).assign(unit=unit, task="fan").to_parquet(p)
        pool_auc(G, cases, S_p, S_a, ["012", "pop2"]).to_parquet(f"{out}/poolauc_{unit}_{TAG}.parquet")
        log(unit, TAG, "port done")
