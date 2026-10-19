"""r1-supply revision (prereg amendment 3): feed and union comparators, EASE^R and the 012 port, availability and segment
flags, the refresh replay (R4). One parquet of evaluate() rows per origin set.

    ml/bin/py research/r1/supply/rev.py q|c22 [noheavy]

q: the 9 quarterly origins (+ post). c22: cart origins since 2022 (+ post); 2024+ is E1, 2022-23 is E1b.
"""
import sys, time
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r1/supply")
import numpy as np, pandas as pd
from lib import evalkit as ek, baselines as bl
from supply import world, person_meta, discographies, Supply, extend, s_scores, merge, order, PRIMARY, D
from follows import followed

DISC = "/work/data/snapshots/crawl-20261017T200735.db"
mode = sys.argv[1]
heavy = "noheavy" not in sys.argv
t0 = time.time()
log = lambda *a: print(f"[{time.time() - t0:6.0f}s]", *a, flush=True)

W = world(); pb, pl = person_meta(W); fol = followed(W)
S = Supply(W, discographies(DISC), pb, pl)
e = W.edges[W.edges.src == "list"]
first_buy = e.assign(ent=e.key.map(S.to_a)).groupby("ent").t.min().to_dict()
QUARTERS = [ek.ms(t) for t in pd.date_range("2021-10-01", "2026-10-01", freq="3MS", tz="UTC")]
num = lambda s: int(s[1:]) if isinstance(s, str) and s[1:].isdigit() else None
alabel = W.meta.groupby("album")["label"].first().to_dict()

origins = ek.person_origins() if mode == "q" else ek.cart_origins(W, "2022-01-01", 72)


def newest(U, keep=None):
    """Newest release first over U (optionally only entities listed by an owner in `keep`)."""
    def f(N, idx):
        s = np.zeros(N, np.float32)
        for x, (b, l, d) in U.items():
            if keep is None or S.ent_src[x] & keep:
                s[idx[x]] = 1 + d / 1e13   # release ms -> (1, 2): strictly by date
        return s
    return f


OUTP = f"{D}rev_{mode}{'' if heavy else '_light'}.parquet"
PART = OUTP + ".part"
import os
rows = [pd.read_parquet(PART)] if os.path.exists(PART) else []   # resume after an OOM kill (shared memory)
done = set(rows[0].origin) if rows else set()
for G, c in ek.person_cases(W, "album", origins=origins):
    T = c.origin
    if T in done:
        continue
    _, bands, labels = S.owned_before(T)
    owned = bands | labels
    fb = {b for b, t in fol.items() if t < T}
    U = S.universe(T)                       # D_T: owned before T
    UF = S.universe(T, fb)                  # owned or followed before T
    Ab, Al = S.affinity(T)
    Gx, n0 = extend(G, UF)
    N = len(Gx.ents); idx = Gx.ent_index
    H = Gx.hist([c.history]); Hg = G.hist([c.history]); mask = list(H[0].indices)
    pad = lambda s: np.concatenate([np.asarray(s, np.float32).ravel(), np.zeros(N - n0, np.float32)])
    P = pad(bl.popularity(G, Hg, [-1], 60)[0])
    sc = {"pop|w=60": P, "pop|w=120": pad(bl.popularity(G, Hg, [-1], 120)[0])}
    mix = lambda s: merge([order(s), order(P)], mask, N)
    Sp = s_scores(Gx, U, Ab, Al, T, *PRIMARY)
    sc["S"] = Sp; sc["S-mix"] = mix(Sp)
    for name, f in (("feed", newest(U, fb)), ("feedF", newest(UF, fb)), ("U", newest(UF)), ("rec", newest(U))):
        s = f(N, idx); sc[name] = s; sc[f"{name}-mix"] = mix(s)
    # R4: the discography universe as last refreshed at Tq (quarterly) or T - 7 days (weekly); graph, pop, affinity at T
    Tq = max(q for q in QUARTERS if q <= T)
    for tag, Tr in (("q", Tq), ("w", T - 7 * ek.DAY)):
        Ur = S.universe(Tr); UFr = S.universe(Tr, {b for b, t in fol.items() if t < Tr})
        sc[f"S-mix@{tag}"] = mix(s_scores(Gx, Ur, Ab, Al, T, *PRIMARY))
        sc[f"U-mix@{tag}"] = mix(newest(UFr)(N, idx))
    if heavy:
        try:
            ease = bl.EASE(G)
            for lam in (100, 300, 3000):
                sc[f"ease|l={lam}"] = pad(ease.scores(Hg, lam)[0])
            del ease
        except MemoryError:
            log("EASE out of memory")
        from lib.port012 import Port012
        sc["012"] = pad(Port012(W, G, W.follows).fit(0.01, 120).scores([c])[0])
    # per-target flags
    flags = []
    for t in c.targets:
        own_t = set(S.ent_src.get(t, set())) | {x for x in (num(S.album_band.get(t)), num(alabel.get(t))) if x}
        o, f = bool(own_t & owned), bool(own_t & fb)
        seg = "both" if o and f else "owned-only" if o else "followed-only" if f else "neither"
        cold = t not in G.ent_index
        flags.append((t, cold, (not cold) or first_buy.get(t, np.inf) < T, seg, t in U, t in UF))
    fl = pd.DataFrame(flags, columns=["target", "cold", "avail", "seg", "in_D", "in_DF"])
    for name, s in sc.items():
        r = ek.evaluate(Gx, [c], np.asarray(s)[None, :], name)
        rows.append(r.merge(fl, on="target"))
    pd.concat(rows).to_parquet(PART)
    log(pd.Timestamp(T, unit="ms").date(), c.tag, len(c.targets), "targets; D", len(U), "DF", len(UF))

R = pd.concat(rows)
R.to_parquet(OUTP); os.remove(PART)
log("done", len(R))
