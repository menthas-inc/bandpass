"""Shared setup for r1-crawl: the world, the person's album cases (designval's origin order), the world sample, each
rule's picks and fetched lists from designval's replays, and a graph-from-picks builder with evalkit's as_of.

    from common import setup, graph, rank_row, origin_boot
"""
from __future__ import annotations
import json, os, pickle, random, sqlite3, sys
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r0/replay")
import numpy as np, pandas as pd
import lib.evalkit as ek
import lib.baselines as bl

SNAP = os.environ.get("SNAP", "/work/data/snapshots/crawl-20261017T184704.db")
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
PKL = "/work/research/r0/replay/out/designval-album-replays.pkl"


def requester_fans(snap, requester):
    conn = sqlite3.connect(f"file:{snap}?mode=ro", uri=True)
    q = "select r.params from jobs j join responses r on r.id = j.response_id where r.endpoint = 'collection_items' and j.requester = ? and r.outcome = 'ok'"
    return {int(json.loads(p)["fan_id"]) for (p,) in conn.execute(q, (requester,))}


def setup(unit="album", snap=SNAP):
    W = ek.load_world(snap)
    # memoise the two per-call costs, as replay_ek does (evalkit untouched)
    adm, cache = ek.admissible, {}
    ek.admissible = lambda W_, *a: cache[a] if a in cache else cache.setdefault(a, adm(W_, *a))
    uo, uc = ek.unit_of, {}
    ek.unit_of = lambda W_, *a: uc[a] if a in uc else uc.setdefault(a, uo(W_, *a))
    cases = [c for _, c in ek.person_cases(W, unit, edges=W.edges[W.edges.src == "list"].head(1))]
    le = W.edges[(W.edges.src == "list") & W.edges.key.isin(set(W.owned))]
    lists = {k: g for k, g in le.groupby("key")}
    seeds_by_origin = []
    owned = sorted(W.owned.items(), key=lambda z: -z[1])
    for c in cases:
        seeds_by_origin.append([k for k, t in owned if t < c.origin and k in lists])
    pe = W.edges[W.edges.src == "p100"]
    return dict(W=W, cases=cases, lists_e=le, seeds=seeds_by_origin, pe=pe, pe_by_fan={f: g for f, g in pe.groupby("fan")})


def fetched_lists(rule, seed, seeds, n_lists):
    todo = list(seeds)
    if rule == "lists150":
        todo = random.Random(f"l150:{seed}").sample(todo, min(150, len(todo)))
    return todo[:n_lists]


def graph(S, i, fans, lists, unit="album"):
    """evalkit's as-of graph at origin i on the fans' page edges and their memberships in the fetched lists."""
    W, c = S["W"], S["cases"][i]
    fans = set(fans)
    parts = [S["pe_by_fan"][f] for f in fans if f in S["pe_by_fan"]]
    le = S["lists_e"]
    parts.append(le[le.key.isin(set(lists)) & le.fan.isin(fans)])
    e = pd.concat(parts) if parts else le.head(0)
    return ek.as_of(W, c.origin, unit, e)


RANKERS = {
    "pop60": lambda G, H: bl.popularity(G, H, [-1], 60),
    "pop120": lambda G, H: bl.popularity(G, H, [-1], 120),
    "rp3": lambda G, H: bl.rp3beta(G, H, [-1], 0.5, 0.0),
    "ease": lambda G, H: bl.EASE(G).scores(H, 1e4),
}


def rank_rows(G, c, rankers=("pop60", "ease", "rp3"), X=None):
    out = {}
    if not G.ents:
        return {k: None for k in rankers}
    H = G.hist([c.history])
    for k in rankers:
        try:
            s = RANKERS[k](G, H) if X is None or k != "rp3" else bl.rp3beta(G, H, [-1], 0.5, 0.0, X=X)
        except Exception:   # EASE on an empty core
            s = np.zeros((1, len(G.ents)), np.float32)
        out[k] = ek.evaluate(G, [c], s, k)
    return out


def origin_boot(diff_by_origin, B=10000, seed=0, level=0.95):
    """Origin-level (cart) bootstrap of the mean over origins of a per-origin quantity. Returns point, lo, hi."""
    d = np.asarray(diff_by_origin, float)
    rng = np.random.default_rng(seed)
    idx = rng.integers(0, len(d), (B, len(d)))
    m = d[idx].mean(1)
    a = (1 - level) / 2
    return float(d.mean()), float(np.quantile(m, a)), float(np.quantile(m, 1 - a))


def fmt(p, lo, hi, scale=100):
    return f"{p * scale:+.2f} [{lo * scale:+.2f}, {hi * scale:+.2f}]"
