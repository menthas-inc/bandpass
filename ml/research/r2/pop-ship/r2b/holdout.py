"""H4/H5 (prereg addendum 3): the fan holdout with cart origins. 0 calls.
    ml/bin/py research/r2/pop-ship/r2b/holdout.py val|train [snapshot] [strata,comma]   -> out/h4_<split>[_<tag>].parquet
Resumable per cutoff."""
import json, os, pickle, sys, time
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r2/pop-ship"); sys.path.insert(0, "/work/research/r2/pop-ship/r2b")
import numpy as np, pandas as pd
from lib import evalkit as ek, baselines as bl
from lib.port012 import Port012
import pops, carts, extra
split = sys.argv[1]
sys.argv = [a for a in sys.argv if not a.startswith("part=")] + [a for a in sys.argv if a.startswith("part=")]
POS = [a for a in sys.argv if not a.startswith("part=")]
SNAP = POS[2] if len(POS) > 2 else "/work/data/snapshots/crawl-20261017T222218.db"
which = tuple(POS[3].split(",")) if len(POS) > 3 else ("R0", "ooe", "offw")
tag = "" if len(POS) <= 2 else "_" + os.path.basename(SNAP)[6:21]
D = "/work/research/r2/pop-ship/out/"
t0 = time.time(); log = lambda *a: print(f"[{time.time() - t0:6.0f}s]", *a, flush=True)
if tag:
    wp = D + f"world{tag}.pkl"
    W = pickle.load(open(wp, "rb")) if os.path.exists(wp) else ek.load_world(SNAP)
    if not os.path.exists(wp):
        pickle.dump(W, open(wp, "wb"))
else:
    W = pickle.load(open("/work/research/r2/pop-ship/world.pkl", "rb"))
sup, _ = extra.load(pickle.load(open("/work/research/r2/pop-ship/world.pkl", "rb")) if tag else W)
LAM = json.load(open("/work/research/r2/pop-ship/r2b/ease_tuned.json"))["lambda"]
ST = carts.strata(W, SNAP, which)
fans = {f for f in ST if ek.bucket(f) == split}
log("fans", len(fans), {s: sum(any(x[0] == s for x in ST[f]) for f in fans) for s in which})
C = carts.fan_carts(W, fans)
to = ek.unit_of(W, "album"); mine = {to(k) for k in W.owned}
Ts = carts.MONTHS if split == "val" else carts.TRAIN_T
WS = (0.25, 0.5, 0.75)


def ease_scores(E, H, lam, cache={}):
    """bl.EASE.scores with diag(P) computed once per model: the library rebuilds V**2 (core x fans) on every call."""
    if cache.get("E") is not E:
        cache["E"] = E
        cache["d"] = (1 / (lam + E.s)) if E.dual else (1 / (E.s + lam))
        cache["den"] = (1 - (E.V ** 2) @ cache["d"]) if E.dual else ((E.V ** 2) @ cache["d"])
    d, den = cache["d"], cache["den"]
    x = H[:, E.core].toarray()
    num = (x - ((x @ E.V) * d) @ E.V.T) if E.dual else (((x @ E.V) * d) @ E.V.T)
    s = x - num / den
    s = s - s.min(1, keepdims=True) + 1e-6
    out = np.zeros((H.shape[0], E.n), np.float32)
    out[:, E.core] = s
    return out


def order_rank(s):
    """rank (0 = best) of every entity scored > 0, ties by index; inf otherwise."""
    o = np.lexsort((np.arange(len(s)), -s))
    r = np.full(len(s), np.inf); r[o] = np.arange(len(s)); r[s <= 0] = np.inf
    return r


# part=main|ease (argv, last): EASE in a process of its own, after OOM kills under the shared VM; main and ease rows land in separate
# part files that an_h4.py reads together. Unset: everything in one process (the first cutoffs ran that way).
PARTN = next((a[5:] for a in sys.argv if a.startswith("part=")), "")  # argv, since bin/py passes no environment
out = D + f"h4_{split}{tag}{'_ease' if PARTN == 'ease' else ''}.parquet"; part = out + ".part"
rows = [pd.read_parquet(part)] if os.path.exists(part) else []
done = set(rows[0]["T"]) if rows else set()
if PARTN == "ease":  # cutoffs whose EASE rows the one-process runs already wrote
    mp = D + f"h4_{split}{tag}.parquet.part"
    if os.path.exists(mp):
        m0 = pd.read_parquet(mp); done |= set(m0["T"][m0.ranker == "ease"])
for T in Ts:
    if T in done:
        continue
    G = ek.as_of(W, T, "album", strict=True)
    G.excluded = {G.ent_index[e] for e in mine if e in G.ent_index}
    cs = carts.cases_at(W, G, fans, C, to, mine)
    if not cs:
        continue
    H = G.hist([c.history for c in cs]); selves = [c.self_row for c in cs]
    P = np.asarray(pops.scores("pop60m", W, G, H, selves)[0])
    sc = {"pop60m": [], "rp3": []} | {f"hyb{w}": [] for w in WS}
    if split == "val" and PARTN != "main":
        E = bl.EASE(G, drop_rows=[s for s in selves if s >= 0]); sc["ease"] = []
        E.V = E.V.astype(np.float32)  # halves the largest block (OOM kills under the shared VM)
    ms = {}
    if split == "val" and PARTN != "ease":
        for n, pop in (("012s", None), ("012s-sup", extra.ent_sup(W, G, sup))):
            m = Port012(W, G, W.follows, served=True, split="bucket", pop=pop).fit(0.01, 120)
            m.wish = []; m.social_ent = np.zeros_like(m.social_ent)  # the person's seeds and follows are not a query fan's
            ms[n] = m; sc[n] = []
        log("fitted", len(ms[ "012s"].cases), "train cases")
    for k in range(0, len(cs), 50):
        ck, Hk, sk = cs[k:k + 50], H[k:k + 50], selves[k:k + 50]
        R3 = np.asarray(bl.rp3beta(G, Hk, sk, 0.5, 0.25))
        Pk = np.broadcast_to(P, R3.shape).copy()
        sc["pop60m"].append(Pk); sc["rp3"].append(R3)
        for i in range(len(ck)):
            for M in (Pk, R3):
                M[i, Hk[i].indices] = 0; M[i, list(G.excluded)] = 0
        rk = [(order_rank(Pk[i]), order_rank(R3[i])) for i in range(len(ck))]
        for w in WS:
            sc[f"hyb{w}"].append(np.stack([w / (60 + a) + (1 - w) / (60 + b) for a, b in rk]).astype(np.float32))
        if "ease" in sc:
            sc["ease"].append(ease_scores(E, Hk, LAM))
        for n, m in ms.items():
            sc[n].append(m.scores(ck))
        for n, v in sc.items():  # evaluated per chunk: holding every dense block OOM-killed the first run at 2026-04
            if PARTN != "ease" or n == "ease":
                rows.append(ek.evaluate(G, ck, v.pop(), n).assign(T=T))
            else:
                v.pop()
    pd.concat(rows).to_parquet(part)
    E = ms = None; import gc; gc.collect()
    log(pd.Timestamp(T, unit="ms").date(), "carts", len(cs), "fans", len({c.fan for c in cs}), "ents", len(G.ents))
R = pd.concat(rows)
st = pd.DataFrame([(f, s, pi) for f, v in ST.items() for s, pi in v], columns=["fan", "stratum", "pi"])
R.to_parquet(out); st.to_parquet(D + f"h4_strata{tag}.parquet"); os.remove(part)
log("done", len(R))
