"""The four popularity candidates of H1 (prereg.md), as evalkit rankers on any unit. Page months: an edge's calendar month,
the only clock the extension's fan pages keep (FanRecord.items[].month)."""
import numpy as np, pandas as pd
from lib import evalkit as ek, baselines as bl
DAY = ek.DAY
_page = {}


def page_edges(W):
    # keyed by the object itself: an id() key was reused by the real world after the self-check's toy was freed (T2 label
    # rows came out all zero on a rerun)
    if _page.get("W") is not W:
        P = W.edges[W.edges.src != "list"].copy()
        ts = pd.to_datetime(P.t, unit="ms", utc=True).dt.tz_localize(None)
        P["m1"] = (ts.dt.to_period("M") + 1).dt.start_time.astype("datetime64[ms]").astype("int64")  # exclusive month end, ms
        assert P.m1.min() > 10**12
        _page["W"], _page["P"] = W, P
    return _page["P"]


def page_count(W, G, window_days=None):
    """Distinct G fans with a page edge to the entity before T; with a window, only edges whose month overlaps [T - w, T)."""
    P = page_edges(W)
    e = P[(P.t < G.T) & P.fan.isin(G.fan_index)]
    if window_days is not None:
        e = e[e.m1 > G.T - window_days * DAY]
    to = ek.unit_of(W, G.unit)
    d = pd.DataFrame({"fan": e.fan.values, "ent": e.key.map(to).values}).drop_duplicates()
    d = d[d.ent.isin(G.ent_index)]
    return np.bincount(d.ent.map(G.ent_index).values, minlength=len(G.ents)).astype(np.float64)


def _two(pw, pall, g):
    m = np.median(pall[pall > 0]) if (pall > 0).any() else 1
    return (np.log1p(pw) + g * np.log1p(pall / m)).astype(np.float32)


def scores(name, W, G, H, selves):
    n = H.shape[0]
    b = lambda v: np.broadcast_to(np.asarray(v, np.float32), (n, len(G.ents)))
    if name == "pop2":      # structure: day-precise 30-day count (lists included) + 0.5 all-time
        return b(_two(np.asarray(bl.popularity(G, H, selves, 30))[0], G.pop, 0.5))
    if name == "pop60":
        return b(np.asarray(bl.popularity(G, H, selves, 60))[0])
    if name == "pop60m":
        return b(page_count(W, G, 60))
    if name == "pop2m":     # month buckets for the window, page edges for all time: what the extension stores
        return b(_two(page_count(W, G, 30), page_count(W, G), 0.5))
    raise KeyError(name)


NAMES = ("pop2", "pop60m", "pop60", "pop2m")


def selfcheck():
    """Toy: one fan bought x in the window's month, one long before; month buckets count an edge from earlier in T's month."""
    T = ek.ms("2026-07-15")
    e = pd.DataFrame([(1, "a1", ek.ms("2026-07-02"), "p100"), (2, "a1", ek.ms("2025-01-01"), "p100"), (3, "a2", ek.ms("2026-06-20"), "p100"),
                      (3, "a2", ek.ms("2026-06-25"), "list")], columns=["fan", "key", "t", "src"])
    meta = pd.DataFrame([("a1", "a1", "b1", "b1", ""), ("a2", "a2", "b2", "b2", "")], columns=["key", "album", "band", "label", "genre"]).set_index("key")
    W = ek.World(9, {}, {}, e, meta, {1, 2, 3})
    G = ek.Graph(T, "album", ["a1", "a2"], {"a1": 0, "a2": 1}, [1, 2, 3], {1: 0, 2: 1, 3: 2}, None, None, np.array([2.0, 1.0]), None)
    assert list(page_count(W, G)) == [2, 1] and list(page_count(W, G, 30)) == [1, 1] and list(page_count(W, G, 10)) == [1, 0]


selfcheck()
