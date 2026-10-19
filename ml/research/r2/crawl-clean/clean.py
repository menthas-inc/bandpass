"""The clean universe: known-pi sampled 100-item pages only, admissibility per prereg (world s_T >= 9, off-world s_T >= 1),
graphs through evalkit's as_of, and the ranker grid of E3.

    from clean import ctx, graph_at, GRID, score
"""
from __future__ import annotations
import os, sys
sys.path.insert(0, "/work"); sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np, pandas as pd
import lib.evalkit as ek
import lib.baselines as bl
from world import load

_C = {}


def ctx():
    if _C:
        return _C
    C = load()
    W = C["W"]
    S = sorted(f for f in C["sampled"] if f in C["cell"])
    pe = W.edges[(W.edges.src == "p100") & W.edges.fan.isin(set(S))]
    le = C["le"]
    leS = le[le.fan.isin(set(S))]
    cart = [c for _, c in ek.person_cases(W, "album", origins=ek.cart_origins(W), edges=W.edges[W.edges.src == "list"].head(1))]
    quarter = [c for _, c in ek.person_cases(W, "album", edges=W.edges[W.edges.src == "list"].head(1))]
    _C.update(C=C, W=W, S=S, pe=pe, le=le, leS=leS, pe_by={f: g for f, g in pe.groupby("fan")}, le_by={f: g for f, g in leS.groupby("fan")},
              cart=cart, quarter=quarter, cellS={f: C["cell"][f] for f in S},
              stratum={f: ("world" if C["cell"][f] == "world" else "off5+" if C["sampled"][f] == "r1-next5" else "off" + C["cell"][f].split(":")[1]) for f in S})
    return _C


def s_T(T):
    X = ctx()
    W, le = X["W"], X["le"]
    had = {k for k, t in W.owned.items() if t < T}
    m = le[le.key.isin(had) & (le.t < T)]
    return m.fan.astype(int).value_counts()


def admissible_fans(T, fans, s=None, world_min=None, off_min=1):
    X = ctx()
    s = s_T(T) if s is None else s
    wm = X["W"].min_shared if world_min is None else world_min
    return [f for f in fans if s.get(f, 0) >= (wm if X["stratum"][f] == "world" else off_min)]


def graph_at(T, fans, unit="album"):
    X = ctx()
    parts = [X["pe_by"][f] for f in fans if f in X["pe_by"]] + [X["le_by"][f] for f in fans if f in X["le_by"]]
    e = pd.concat(parts) if parts else X["pe"].head(0)
    return ek.as_of(X["W"], T, unit, e)


def pop2(G, H, selves, w, g):
    pall = np.asarray(bl.popularity(G, H, selves, None))[0]
    m = np.median(pall[pall > 0]) if (pall > 0).any() else 1
    pw = np.asarray(bl.popularity(G, H, selves, w))[0]
    return np.broadcast_to((np.log1p(pw) + g * np.log1p(pall / m)).astype(np.float32), (H.shape[0], len(G.ents)))


GRID = ["popall"] + [f"pop|w={w}" for w in (30, 60, 120, 365)] + [f"pop2|w=30,g={g}" for g in (0.5, 2)] + \
       [f"rp3|a={a},b={b}" for a in (0.5, 0.75, 1.0) for b in (0.0, 0.25, 0.5)] + [f"ease|l={l}" for l in (300, 1000, 3000, 10000)]


def score(G, cases, names, drop_rows=()):
    """name -> evaluate() rows, for every ranker in names (EASE decomposed once)."""
    H = G.hist([c.history for c in cases]); selves = [c.self_row for c in cases]
    out, ease = {}, None
    for n in names:
        kind, _, par = n.partition("|")
        p = dict(kv.split("=") for kv in par.split(",")) if par else {}
        if not G.ents:
            S = np.zeros((len(cases), 0), np.float32)
        elif kind == "popall":
            S = bl.popularity(G, H, selves, None)
        elif kind == "pop":
            S = bl.popularity(G, H, selves, float(p["w"]))
        elif kind == "pop2":
            S = pop2(G, H, selves, float(p["w"]), float(p["g"]))
        elif kind == "rp3":
            S = bl.rp3beta(G, H, selves, float(p["a"]), float(p["b"]))
        elif kind == "ease":
            try:
                ease = ease or bl.EASE(G, drop_rows)
                S = ease.scores(H, float(p["l"]))
            except Exception:
                S = np.zeros((len(cases), len(G.ents)), np.float32)
        out[n] = ek.evaluate(G, cases, S, n) if G.ents else pd.DataFrame(
            [(n, c.fan, c.origin, c.tag, t, None, False, 0, len(c.targets), np.nan) for c in cases for t in c.targets],
            columns=["ranker", "fan", "origin", "tag", "target", "rank", "in_universe", "candidates", "n_targets", "auc"])
    return out


def r100(rows):
    """Per case R@100 (dict (fan, origin) -> recall) and micro hits."""
    r = rows.assign(h=rows["rank"].astype(float) < 100)
    return r.groupby(["fan", "origin"]).h.mean(), int(r.h.sum())
