"""H2 (album) and H3 (label) on the person's carts since 2021, pre-ship, strict (prereg.md). 0 calls.

    ml/bin/py research/r2/pop-ship/person.py album|label

album: every ranker on G' = G + the newest 20 releases before T of each seller band owned before T (the band term's
candidates in learned.ts), served exclusions (wished before T never ranked) on every ranker. Rows with the default tie-break
and with tie_seed=0. Resumable per cart."""
import json, os, pickle, sys, time
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r2/pop-ship"); sys.path.insert(0, "/work/research/r1/supply")
import numpy as np, pandas as pd
from lib import evalkit as ek
from lib.port012 import Port012
import pops
from supply import discographies, person_meta, extend
unit = sys.argv[1]
D = "/work/research/r2/pop-ship/out/"
PIN = "/work/data/snapshots/crawl-20261017T222218.db"
F = json.load(open("/work/research/r2/pop-ship/frozen.json"))["F"]
t0 = time.time(); log = lambda *a: print(f"[{time.time() - t0:5.0f}s]", *a, flush=True)
W = pickle.load(open("/work/research/r2/pop-ship/world.pkl", "rb"))
disc = discographies(PIN) if unit == "album" else {}
pband, _ = person_meta(W)
to_a = ek.unit_of(W, "album")


def band_term(T):
    """The newest 20 releases dated before T of each seller band the person owned before T: entity -> (band, label, date)."""
    owners = {pband[k] for k, at in W.owned.items() if at < T and k in pband}
    U = {}
    for b in owners & set(disc):
        is_l, rel = disc[b]
        for key, t, d, lb in sorted((r for r in rel if r[2] < T), key=lambda r: -r[2])[:20]:
            e = to_a(key) if t == "t" else key
            U.setdefault(e, (f"b{lb}", f"l{b}" if is_l else None, d))
    return U


out = f"{D}person_{unit}.parquet"; part = out + ".part"
rows = [pd.read_parquet(part)] if os.path.exists(part) else []
done = set(rows[0].origin) if rows else set()
for G, c in ek.person_cases(W, unit, origins=ek.cart_origins(W, "2021-01-01"), strict=True, post_ship=False):
    if c.origin in done:
        continue
    to = ek.unit_of(W, unit)
    wished = {to(k) for k, at in W.wished.items() if 0 < at < c.origin}
    if unit == "album":
        U = band_term(c.origin)
        Gx, n0 = extend(G, {e: v for e, v in U.items() if e not in G.ent_index})
    else:
        Gx, n0 = G, len(G.ents)
    N = len(Gx.ents)
    pad = lambda s: np.concatenate([np.asarray(s, np.float32).ravel(), np.zeros(N - n0, np.float32)])[None, :]
    H = G.hist([c.history])
    sc = {n: pad(pops.scores(n, W, G, H, [-1])[0]) for n in pops.NAMES}
    sc["pop60m-noexcl"] = sc["pop60m"].copy()
    if unit == "label":  # addendum 1: label ids only, as the served labels mode
        sc["pop60m-l"] = sc["pop60m"] * np.array([str(e).startswith("l") for e in Gx.ents])[None, :]
    sc["012p"] = pad(Port012(W, G, W.follows).fit(0.01, 120).scores([c])[0])
    sc["012s"] = pad(Port012(W, G, W.follows, served=True).fit(0.01, 120).scores([c])[0])
    if unit == "album":
        sc["012s+d"] = Port012(W, Gx, W.follows, served=True).fit(0.01, 120).scores([c])
    wi = [Gx.ent_index[e] for e in wished if e in Gx.ent_index]
    for n, s in sc.items():
        s = np.array(s)
        if n != "pop60m-noexcl":
            s[:, wi] = 0
        for ts in (None, 0):
            r = ek.evaluate(Gx, [c], s, n, tie_seed=ts)
            r["tie"] = "index" if ts is None else "seed0"
            r["in_G"] = r.target.isin(G.ent_index)
            rows.append(r)
    pd.concat(rows).to_parquet(part)
    log(pd.Timestamp(c.origin, unit="ms").date(), "targets", len(c.targets), "band-term ents", N - n0, "wished", len(wi))
R = pd.concat(rows)
R.assign(unit=unit).to_parquet(out)
os.remove(part)
log("done", R.origin.nunique(), "carts")
