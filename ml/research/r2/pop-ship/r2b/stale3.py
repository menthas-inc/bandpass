"""H7 (prereg addendum 3): page staleness from real fetch times and the shipped windows, and the 3-day active-fan rule.
pop60m only, 0 calls.   ml/bin/py research/r2/pop-ship/r2b/stale3.py holdout|person   -> out/h7_<which>.parquet"""
import dataclasses, json, pickle, sys, time
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r2/pop-ship"); sys.path.insert(0, "/work/research/r2/pop-ship/r2b")
import numpy as np, pandas as pd
from lib import evalkit as ek
from lib.bpdata import load_export
import pops, carts
which = sys.argv[1]
D = "/work/research/r2/pop-ship/out/"
t0 = time.time(); log = lambda *a: print(f"[{time.time() - t0:6.0f}s]", *a, flush=True)
W = pickle.load(open("/work/research/r2/pop-ship/world.pkl", "rb"))
x = load_export()
fx = x.fans.dropna(subset=["fetched_at"])
now = fx.fetched_at.max()
REAL = dict(zip(fx.fan_id.astype(int), (now - fx.fetched_at) / ek.DAY))
CLOSE = set(x.fans.fan_id[x.fans.shared.fillna(0) >= 3].astype(int))
log("real ages: fans", len(REAL), "median", round(float(np.median(list(REAL.values()))), 2), "close", len(CLOSE))
fans = np.array(sorted(set(W.edges.fan[W.edges.src != "list"])))
Pm = pops.page_edges(W)


def ages(rule, T):
    rnd = np.random.default_rng(T % 2**32)
    u = rnd.uniform(0, 1, len(fans))
    close = np.isin(fans, list(CLOSE))
    if rule == "fresh":
        a = np.zeros(len(fans))
    elif rule == "real":
        a = np.array([REAL.get(int(f), np.nan) for f in fans])
        a = np.where(np.isnan(a), u * 30, a)
    else:
        a = np.where(close, u * 7, u * 30)
        if rule == "rule3":
            act = set(Pm.fan[(Pm.t < T) & (Pm.m1 > T - 60 * ek.DAY)])
            a = np.where(np.isin(fans, list(act)), u * 3, a)
    return pd.Series(a * ek.DAY, index=fans)


def stale_world(rule, T):
    if rule == "fresh":
        return W
    e = W.edges
    keep = (e.src == "list") | (e.t < T - e.fan.map(ages(rule, T)).fillna(0).values)
    return dataclasses.replace(W, edges=e[keep].reset_index(drop=True))


RULES = ("fresh", "real", "shipped", "rule3")
rows, calls = [], []
to = ek.unit_of(W, "album"); mine = {to(k) for k in W.owned}
if which == "holdout":
    ST = carts.strata(W, "/work/data/snapshots/crawl-20261017T222218.db", ("R0",))
    qf = {f for f in ST if ek.bucket(f) == "val"}
    C = carts.fan_carts(W, qf)
    for T in carts.MONTHS:
        act = len(set(Pm.fan[(Pm.t < T) & (Pm.m1 > T - 60 * ek.DAY)]) & set(REAL))  # the extension's own 5,000
        calls.append({"T": T, "active": act, "close": len(CLOSE), "fans": len(REAL)})
        for rule in RULES:
            W2 = stale_world(rule, T)
            G = ek.as_of(W2, T, "album", strict=True)
            G.excluded = {G.ent_index[e] for e in mine if e in G.ent_index}
            cs = carts.cases_at(W, G, qf, C, to, mine)
            if not cs:
                continue
            H = G.hist([c.history for c in cs])
            rows.append(ek.evaluate(G, cs, pops.scores("pop60m", W2, G, H, [c.self_row for c in cs]), rule).assign(T=T))
        log(pd.Timestamp(T, unit="ms").date(), "active", act)
else:
    for T in ek.cart_origins(W, "2021-01-01"):
        if T >= ek.SHIP:
            continue
        for rule in RULES:
            W2 = stale_world(rule, T)
            for G, c in ek.person_cases(W2, "album", origins=[T], strict=True, post_ship=False):
                H = G.hist([c.history])
                wi = [G.ent_index[to(k)] for k, at in W.wished.items() if 0 < at < T and to(k) in G.ent_index]
                s = np.array(pops.scores("pop60m", W2, G, H, [-1])); s[:, wi] = 0
                rows.append(ek.evaluate(G, [c], s, rule))
        log(pd.Timestamp(T, unit="ms").date())
pd.concat(rows).to_parquet(D + f"h7_{which}.parquet")
if calls:
    json.dump(calls, open(D + "h7_calls.json", "w"))
log("done")
