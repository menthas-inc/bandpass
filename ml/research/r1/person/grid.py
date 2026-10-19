"""The person on cart-aligned origins: the baseline grid plus the personal repeat ranker, at every unit, on the discovery
and keep targets. One parquet of evaluate() rows per (unit, target, origin set).

    ml/bin/py research/r1/person/grid.py [since=2024-01-01] [gap_h=72] [snapshot]
"""
import os, sys, time
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r1/person")
import numpy as np, pandas as pd
from lib import evalkit as ek, baselines as bl
from carts import cart_origins

since = sys.argv[1] if len(sys.argv) > 1 else "2024-01-01"
gap = float(sys.argv[2]) if len(sys.argv) > 2 else 72
SNAP = sys.argv[3] if len(sys.argv) > 3 else "data/snapshots/crawl-20261017T184704.db"
EASE_ON = (sys.argv[4] if len(sys.argv) > 4 else "1") == "1"
OUT = f"research/r1/person/out/{os.environ.get('TAG', 'grid')}-{since[:4]}-g{int(gap)}"
os.makedirs(OUT, exist_ok=True)
t0 = time.time()
log = lambda *a: print(f"[{time.time() - t0:6.0f}s]", *a, flush=True)
W = ek.load_world(SNAP)
origins = cart_origins(W.owned, since, gap)
log("origins", len(origins))
HL = 365 * ek.DAY
# Fixed in advance (prereg): the round-0 fan-validation best baseline per unit and metric.
BEST = {"track": "pop|w=120", "album": "pop|w=60", "band": "rp3|a=0.5,b=0.25", "label": "rp3|a=0.5,b=0.25"}


def own_decay(W, G, T, unit, base):
    """P2/P4: summed exp(-age/365d) over the history keys sharing the candidate's entity (band, label units) or its band
    and its label (track, album units); 1e-3 x the best baseline scaled to [0, 1] breaks ties."""
    to = ek.unit_of(W, unit)
    band, label = W.meta["band"].to_dict(), W.meta["label"].to_dict()
    sb, sl, se = {}, {}, {}
    for k, at in W.owned.items():
        if at < T:
            w = np.exp(-(T - at) / HL)
            se[to(k)] = se.get(to(k), 0) + w
            sb[band.get(k)] = sb.get(band.get(k), 0) + w
            sl[label.get(k)] = sl.get(label.get(k), 0) + w
    if unit in ("band", "label"):
        s = np.array([se.get(e, 0.0) for e in G.ents])
    else:
        s = G.attrs["band"].map(sb).fillna(0).values + G.attrs["label"].map(sl).fillna(0).values
    b = np.asarray(base, dtype=np.float64).ravel()
    b = (b - b.min()) / (b.max() - b.min() + 1e-12)
    return (s + 1e-3 * b + 1e-9)[None, :].astype(np.float32)


def rankers(G, c, unit):
    H = G.hist([c.history]); sv = [-1]
    R = {}
    for w in (30, 60, 120, 365, None):
        R[f"pop|w={w}"] = bl.popularity(G, H, sv, w)
    for a, b in ((0.5, 0.0), (0.5, 0.25), (0.75, 0.0), (1.0, 0.5)):
        R[f"rp3|a={a},b={b}"] = bl.rp3beta(G, H, sv, a, b)
    if EASE_ON:
        try:
            e = bl.EASE(G)
            for lam in (100, 300, 3000):
                R[f"ease|l={lam}"] = e.scores(H, lam)
        except MemoryError:
            log("EASE OOM")
    R["ctl|own"] = bl.own_items(G, H, sv)
    R["ctl|random"] = ek.random_scores(G, H, sv)
    R["shuf-rp3|a=0.5,b=0.0"] = bl.rp3beta(G, H, sv, 0.5, 0.0, X=ek.shuffle_X(G, 0))
    R["own|decay"] = own_decay(W, G, c.origin, unit, R[BEST[unit]])
    return R


ends = {}
for i, o in enumerate(origins):
    ends[o] = min(origins[i + 1], ek.SHIP) if i + 1 < len(origins) else ek.SHIP
ends[ek.SHIP] = max(W.owned.values()) + 1

for unit in ek.UNITS:
    if os.path.exists(f"{OUT}/{unit}_keep.parquet"):
        continue
    to = ek.unit_of(W, unit)
    disc, keep = [], []
    for G, c in ek.person_cases(W, unit, origins=origins):
        R = rankers(G, c, unit)
        kt = sorted({to(k) for k, at in W.owned.items() if c.origin <= at < ends[c.origin]})
        ck = ek.Case(c.fan, [], kt, -1, c.origin, c.tag)
        for n, S in R.items():
            disc.append(ek.evaluate(G, [c], S, n))
            keep.append(ek.evaluate(G, [ck], S, n))
        log(unit, pd.Timestamp(c.origin, unit="ms").date(), c.tag, "graph", G.X.shape, "hist", len(c.history), "disc", len(c.targets), "keep", len(kt))
    pd.concat(disc).assign(unit=unit).to_parquet(f"{OUT}/{unit}_disc.parquet")
    pd.concat(keep).assign(unit=unit).to_parquet(f"{OUT}/{unit}_keep.parquet")
log("done")
