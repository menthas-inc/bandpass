"""H5 (prereg addendum 1): the gate. Owned-band / owned-real-label candidates with recent activity first, by recent
popularity; then everything else by recent popularity. Rows for every cart since 2022, discovery and keep, every unit.

    ml/bin/py research/r1/person/gate.py [gap_h=72]
"""
import os, sys, time
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r1/person")
import numpy as np, pandas as pd
from lib import evalkit as ek, baselines as bl
from carts import cart_origins

gap = float(sys.argv[1]) if len(sys.argv) > 1 else 72
SNAP = sys.argv[2] if len(sys.argv) > 2 else "data/snapshots/crawl-20261017T184704.db"
OUT = f"research/r1/person/out/gate-g{int(gap)}"
os.makedirs(OUT, exist_ok=True)
t0 = time.time()
log = lambda *a: print(f"[{time.time() - t0:6.0f}s]", *a, flush=True)
W = ek.load_world(SNAP)
origins = cart_origins(W.owned, "2022-01-01", gap)
WIN = {"track": 120, "album": 60, "band": 60, "label": 60}
BEST = {"track": "pop|w=120", "album": "pop|w=60", "band": "rp3|a=0.5,b=0.25", "label": "rp3|a=0.5,b=0.25"}
band, label = W.meta["band"].to_dict(), W.meta["label"].to_dict()


def gate(G, T, unit, H):
    p = bl.popularity(G, H, [-1], WIN[unit])[0].astype(np.float64)
    ks = [k for k, at in W.owned.items() if at < T]
    ob = {band.get(k) for k in ks}
    ol = {label.get(k) for k in ks if str(label.get(k, "b")).startswith("l")}
    if unit in ("band", "label"):
        own = np.array([e in (ob if unit == "band" else ol | ob) for e in G.ents])
    else:
        own = G.attrs["band"].isin(ob).values | G.attrs["label"].isin(ol).values
    return (p + (p.max() + 1) * (own & (p > 0)))[None, :].astype(np.float32), int((own & (p > 0)).sum())


ends = {o: (min(origins[i + 1], ek.SHIP) if i + 1 < len(origins) else ek.SHIP) for i, o in enumerate(origins)}
ends[ek.SHIP] = max(W.owned.values()) + 1
info = []
for unit in ek.UNITS:
    if os.path.exists(f"{OUT}/{unit}_keep.parquet"):
        continue
    to = ek.unit_of(W, unit)
    disc, keep = [], []
    for G, c in ek.person_cases(W, unit, origins=origins):
        H = G.hist([c.history])
        R = {"gate": None, f"pop|w={WIN[unit]}": bl.popularity(G, H, [-1], WIN[unit])}
        R["gate"], n_own = gate(G, c.origin, unit, H)
        if BEST[unit] not in R:
            R[BEST[unit]] = bl.rp3beta(G, H, [-1], 0.5, 0.25)
        kt = sorted({to(k) for k, at in W.owned.items() if c.origin <= at < ends[c.origin]})
        ck = ek.Case(c.fan, [], kt, -1, c.origin, c.tag)
        for n, S in R.items():
            disc.append(ek.evaluate(G, [c], S, n))
            keep.append(ek.evaluate(G, [ck], S, n))
        info.append((unit, c.origin, c.tag, n_own, len(G.ents)))
    pd.concat(disc).assign(unit=unit).to_parquet(f"{OUT}/{unit}_disc.parquet")
    pd.concat(keep).assign(unit=unit).to_parquet(f"{OUT}/{unit}_keep.parquet")
    log(unit, "done")
pd.DataFrame(info, columns=["unit", "origin", "tag", "gated", "ents"]).to_csv(f"{OUT}/gated.csv", index=False)
