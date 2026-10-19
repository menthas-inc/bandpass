"""r1-structure grid: round 0's baselines plus the attack families (prereg.md), on one cutoff and admissibility.

    ml/bin/py research/r1/structure/run.py T=2026-07-01 STRICT=1 <out_dir> fan|person [units...]
    PORT=1 adds the 012 port (album and label). Resumable per part.

Writes <out>/<task>_<unit>.parquet (evalkit rows), and for the fan task <out>/cov_<unit>.parquet (per case: s, niche,
history size) and <out>/tdeg_<unit>.parquet (per target: in-sample degree).
"""
import json, os, sqlite3, sys, time
sys.path.insert(0, "/work")
import numpy as np, pandas as pd, scipy.sparse as sp
from lib import evalkit as ek, baselines as bl

SNAP = "data/snapshots/crawl-20261017T184704.db"
for a in [a for a in sys.argv[1:] if "=" in a]:  # bin/py does not pass the host's environment: KEY=VAL arguments
    k, v = a.split("=", 1); os.environ[k] = v; sys.argv.remove(a)
out, task = sys.argv[1], sys.argv[2]
units = sys.argv[3:] or list(ek.UNITS)
os.makedirs(out, exist_ok=True)
T = ek.ms(os.environ.get("T", "2026-07-01"))
STRICT = os.environ.get("STRICT") == "1"
PORT = os.environ.get("PORT") == "1"
WINDOWS = [30, 60, 90, 120, 180, 270, 365, 540, 730, 1095, 1825, None]
RP3 = [(a, b) for a in (0.5, 0.75, 1.0) for b in (0.0, 0.25, 0.5, 0.75)]
LAMS = [0.3, 1, 3, 10, 30, 100, 300, 1000, 3000, 1e4, 3e4, 1e5]
P012 = [(l2, st) for l2 in (0.001, 0.01, 0.1, 1.0) for st in (60, 120, 240)]
BLEND = [(w, g) for w in (30, 60, 120, 365) for g in (0.5, 1, 2)]
RRP3 = [(w, a) for w in (30, 60, 120, 365) for a in (0.5, 0.75, 1.0)]
WRP3 = [(w, a) for w in (60, 120, 365, 730) for a in (0.5, 0.75, 1.0)]
CORES = (2, 3, 5)
DAY = ek.DAY
t0 = time.time()
log = lambda *a: print(f"[{time.time() - t0:7.0f}s]", *a, flush=True)
W = ek.load_world(SNAP)
log("world", len(W.edges), "pages100", len(W.pages100), "strict", STRICT, "T", pd.Timestamp(T, unit="ms").date())

# global popularity sources (person only): Bandcamp's current also_collected_count per key, and the out-of-ego sample
con = sqlite3.connect(f"file:{SNAP}?mode=ro", uri=True)
acc = {}
for (b,) in con.execute("select body from responses where endpoint='collection_items' and outcome='ok'"):
    for it in json.loads(b).get("items", []):
        k = f"{it['tralbum_type']}{it['tralbum_id']}"
        acc[k] = max(acc.get(k, 0), int(it.get("also_collected_count") or 0))
replay = {int(x[0]) for x in con.execute("select json_extract(r.params,'$.fan_id') from responses r join jobs j on j.response_id = r.id "
                                         "where j.requester = 'r0-replay' and r.outcome = 'ok' and r.endpoint = 'collection_items'")}


def rp3_two(G, H, selves, a, X1, X2):
    """history -> its buyers in X1 (the case's own row never a step) -> what they have in X2. beta 0."""
    selves = np.asarray(selves)
    deg = np.asarray(X1.sum(0)).ravel()
    inv = np.where(deg > 0, 1 / np.maximum(deg, 1) ** a, 0)
    Hn = bl._rownorm(H).tocsr()
    S1 = (Hn @ sp.diags(inv) @ X1.T.tocsr()).toarray()
    own = np.flatnonzero(selves >= 0)
    if len(own):
        # exact degree for the case's own entities: deg - 1 where the case's row has the entity in X1
        C = Hn[own].multiply(X1[selves[own]]).tocsr()
        inv1 = np.where(deg > 1, 1 / np.maximum(deg - 1, 1) ** a, 0) - inv
        S1[own] += (C @ sp.diags(inv1) @ X1.T.tocsr()).toarray()
        S1[own, selves[own]] = 0
    fdeg = np.asarray(X2.sum(1)).ravel()
    P2 = (sp.diags(np.where(fdeg > 0, 1 / np.maximum(fdeg, 1) ** a, 0)) @ X2).tocsr()
    return np.asarray(P2.T @ S1.T).T.astype(np.float32)


def recent_X(G, w):
    Tm = G.Tm.tocoo()
    m = Tm.data >= G.T - w * DAY
    return sp.csr_matrix((np.ones(m.sum()), (Tm.row[m], Tm.col[m])), shape=G.X.shape)


def blend(pop, r):
    pos = np.where(r > 0, r, np.nan)
    m = np.nanmedian(pos, 1, keepdims=True)
    m = np.where(np.isfinite(m) & (m > 0), m, 1)
    return lambda g: (np.log1p(pop) + g * np.log1p(r / m)).astype(np.float32)


def grid(G, cases, drop_rows, unit, person=False):
    H = G.hist([c.history for c in cases])
    selves = [c.self_row for c in cases]
    rows = {}
    ev = lambda name, S: rows.__setitem__(name, ek.evaluate(G, cases, S, name))
    pops = {}
    for w in WINDOWS:
        pops[w] = bl.popularity(G, H, selves, w)
        ev(f"pop|w={w}", pops[w])
    cores = {k: G.pop < k for k in CORES}
    for a, b in RP3:  # one score matrix at a time (memory is shared with other agents' containers)
        S = bl.rp3beta(G, H, selves, a, b)
        ev(f"rp3|a={a},b={b}", S)
        if (a, b) == (0.5, 0.0):
            base = S
        for k, off in cores.items():
            S2 = S.copy(); S2[:, off] = 0
            ev(f"core{k}-rp3|a={a},b={b}", S2)
        del S, S2
    try:
        ease = bl.EASE(G, drop_rows)
        for lam in LAMS:
            ev(f"ease|l={lam:g}", ease.scores(H, lam))
        del ease
    except MemoryError:
        log("EASE out of memory", unit)
    if PORT and unit in ("album", "label") and not person:
        from lib.port012 import Port012
        m = Port012(W, G, W.follows)
        pools = {}
        for l2, st in P012:
            ev(f"012|l2={l2:g},steps={st}", m.fit(l2, st).scores(cases, pools))
    ev("ctl|random", ek.random_scores(G, H, selves))
    ev("ctl|own", bl.own_items(G, H, selves))
    Xs = ek.shuffle_X(G, 0)
    for a, b in RP3:
        ev(f"shuf-rp3|a={a},b={b}", bl.rp3beta(G, H, selves, a, b, X=Xs))
    del Xs
    # the attack
    for w, g in BLEND:
        ev(f"blend|w={w},g={g}", blend(np.asarray(pops[w]), base)(g))
    for w, a in RRP3:
        ev(f"rrp3|w={w},a={a}", rp3_two(G, H, selves, a, G.X, recent_X(G, w)))
    for w, a in WRP3:
        Xr = recent_X(G, w)
        ev(f"wrp3|w={w},a={a}", rp3_two(G, H, selves, a, Xr, Xr))
    for k in CORES:
        off = G.pop < k
        for w in WINDOWS:
            S = np.array(pops[w]); S[:, off] = 0
            ev(f"core{k}-pop|w={w}", S)
    if person:
        to = ek.unit_of(W, unit)
        ga = np.zeros(len(G.ents), np.float32)
        for k, v in acc.items():
            j = G.ent_index.get(to(k))
            if j is not None:
                ga[j] = max(ga[j], v)
        ev("gpop|acc", np.broadcast_to(ga, (H.shape[0], len(G.ents))))
        e = W.edges
        oe = e[(e.src == "p100") & (e.t < G.T) & e.fan.isin(replay - set(G.fans))]
        go = np.zeros(len(G.ents), np.float32)
        for (f, ent) in {(f, to(k)) for f, k in zip(oe.fan.values, oe.key.values)}:
            j = G.ent_index.get(ent)
            if j is not None:
                go[j] += 1
        log(unit, "gpop|out: out-of-ego fans", len(set(oe.fan)), "entities touched", int((go > 0).sum()))
        ev("gpop|out", np.broadcast_to(go, (H.shape[0], len(G.ents))))
    return rows


def covariates(G, cases):
    e = W.edges
    had = {k for k, at in W.owned.items() if at < G.T}
    s = e[(e.src == "list") & (e.t < G.T) & e.key.isin(had)].fan.value_counts()
    lp = np.log1p(G.pop)
    return pd.DataFrame([(c.fan, int(s.get(c.fan, 0)), float(np.median(lp[[G.ent_index[h] for h in c.history]])), len(c.history)) for c in cases],
                        columns=["fan", "s", "niche", "nhist"])


for unit in units:
    if task == "fan" and not os.path.exists(f"{out}/fan_{unit}.parquet"):
        G = ek.as_of(W, T, unit, strict=STRICT)
        cases = ek.fan_cases(W, G)
        log(unit, "fan task: graph", G.X.shape, "val cases", len(cases), "targets", sum(len(c.targets) for c in cases))
        covariates(G, cases).to_parquet(f"{out}/cov_{unit}.parquet")
        pd.DataFrame([(c.fan, t, float(G.pop[G.ent_index[t]]) if t in G.ent_index else 0.0) for c in cases for t in c.targets],
                     columns=["fan", "target", "deg"]).to_parquet(f"{out}/tdeg_{unit}.parquet")
        rows = grid(G, cases, [c.self_row for c in cases], unit)
        pd.concat(rows.values()).assign(unit=unit, task="fan").to_parquet(f"{out}/fan_{unit}.parquet")
        log(unit, "fan task done")
    if task == "person" and not os.path.exists(f"{out}/person_{unit}.parquet"):
        prow = []
        for Gp, c in ek.person_cases(W, unit, strict=STRICT):
            log(unit, "origin", pd.Timestamp(c.origin, unit="ms").date(), c.tag, "graph", Gp.X.shape, "targets", len(c.targets))
            prow += list(grid(Gp, [c], [], unit, person=True).values())
        pd.concat(prow).assign(unit=unit, task="person").to_parquet(f"{out}/person_{unit}.parquet")
        log(unit, "person done")
