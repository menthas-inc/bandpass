"""The evaluation protocol of the research rounds: BRIEF.md's evidence standard, round 0 (r0-testbed).

    from lib import evalkit as ek
    W = ek.load_world(snapshot_path)                    # export + crawl snapshot -> dated edges, item meta
    G = ek.as_of(W, T, "album")                         # the graph at a global cutoff: only edges dated before T
    cases = ek.fan_cases(W, G, T)                       # validation fans' next 90 days (100-item pages); locked raises
    pcs = ek.person_cases(W, "album")                   # the person's rolling origins, each with its own as-of graph
    rows = ek.evaluate(G, cases, scores)                # one row per (case, target): rank or None, plus reach
    ek.summary(rows)                                    # recall@20/100, nDCG@20, reach, with 95% intervals
    ek.paired(rows_a, rows_b)                           # bootstrap interval of the difference, paired by case and target
    ek.kendall(fan_scores, person_scores)               # transfer between the fan task and the person

A ranker is `scores(G, H, selves) -> dense (cases x entities)`: H is the sparse history matrix of the cases in G's
entity index, `selves` the case's own row in G (-1 for the person). Entities scored <= 0 are not ranked.

Rules this module enforces (see the self-check at the bottom):
- An edge exists at T only if dated strictly before T. Page items by `purchased` (100-item pages) or the last ms of
  their month (20-item pages); buyer memberships by `mod_date`; undated export buyer lists are never used.
- A fan exists at T only if a buyer list of an item the person had before T lists them before T.
- At the person's origin t the lists of every item the person bought at or after t are gone.
- Popularity is the in-sample count of fans before T.
- The locked bucket raises unless BANDPASS_OPEN_LOCKED=final (the final report opens it once).

Run the self-check: ml/bin/py lib/evalkit.py
"""
from __future__ import annotations
import hashlib, json, math, os, random, sqlite3, sys
from collections import defaultdict
from dataclasses import dataclass, field

import numpy as np
import pandas as pd
import scipy.sparse as sp

DAY = 86_400_000
SHIP = 1_789_084_800_000          # 2026-09-11 00:00 UTC: Bandpass recommendations shipped
UNITS = ("track", "album", "band", "label")
HORIZON = 90 * DAY


def ms(s) -> int:
    if isinstance(s, (int, np.integer)):
        return int(s)
    t = pd.Timestamp(s)
    return int((t if t.tzinfo else t.tz_localize("UTC")).value // 10**6)


# ---------------------------------------------------------------- buckets

def bucket(fan: int) -> str:
    """Fixed hash: 60% train, 20% validation, 20% locked."""
    h = int(hashlib.md5(f"bandpass-r0-bucket:{int(fan)}".encode()).hexdigest(), 16) % 100
    return "train" if h < 60 else "val" if h < 80 else "locked"


def _check_buckets(buckets) -> None:
    if "locked" in buckets and os.environ.get("BANDPASS_OPEN_LOCKED") != "final":
        raise PermissionError("the locked bucket is opened once, in the final report (BANDPASS_OPEN_LOCKED=final)")


# ---------------------------------------------------------------- the world

@dataclass
class World:
    person: int
    owned: dict              # key -> purchase ms
    wished: dict             # key -> added ms (0 when unknown)
    edges: pd.DataFrame      # fan, key, t (ms the edge certainly exists), src: p20 | p100 | list
    meta: pd.DataFrame       # index key: album, band, label, genre (strings, never null)
    pages100: set            # fans with an exact-dated collection page
    follows: dict = field(default_factory=dict)   # fan the person follows -> ms followed
    name: str = ""
    min_shared: int = 1      # the crawl's selection threshold: the 5,000th fan's shared count when it was crawled


def _month_end(m) -> int:
    y, mo = divmod(int(m), 100)
    return ms(pd.Timestamp(year=y, month=mo, day=1) + pd.offsets.MonthBegin(1)) - 1


def load_world(snapshot: str | None = None, export: str | None = None) -> World:
    """The person's export (20-item pages, dated purchases) and a crawl snapshot (100-item pages, dated buyer lists)."""
    sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    from lib.bpdata import load_export, responses
    x = load_export(export)
    person = x.fan_id
    owned = {r.key: int(r.purchased_at) for r in x.owned.itertuples() if r.purchased_at == r.purchased_at}
    conn = sqlite3.connect(f"file:{snapshot}?mode=ro", uri=True) if snapshot else None
    if conn is None:
        from lib.bpdata import snapshot as newest
        conn = newest()

    meta: dict = {}
    def note(key, album=None, band=None, label=None, genre=None):
        m = meta.setdefault(key, {})
        for k, v in (("album", album), ("band", band), ("label", label), ("genre", genre)):
            if v not in (None, "None", "", 0, "0") and k not in m:
                m[k] = str(v)

    rows = []
    p100: dict = defaultdict(list)
    for p, b, _ in responses(conn, "collection_items"):
        for it in b.get("items", []):
            key = f"{it['tralbum_type']}{it['tralbum_id']}"
            note(key, f"a{it['album_id']}" if it.get("album_id") not in (None, "None") else None, it.get("band_id"), it.get("label_id"), it.get("genre_id"))
            fan = int(it["fan_id"])
            if fan != person and it.get("purchased") not in (None, "None"):
                p100[fan].append((key, ms(it["purchased"])))
    wished = {k: 0 for k in x.wished}
    for p, b, _ in responses(conn, "wishlist_items"):
        for it in b.get("items", []):
            key = f"{it['tralbum_type']}{it['tralbum_id']}"
            note(key, f"a{it['album_id']}" if it.get("album_id") not in (None, "None") else None, it.get("band_id"), it.get("label_id"), it.get("genre_id"))
            if int(it["fan_id"]) == person and it.get("added") not in (None, "None"):
                wished[key] = max(wished.get(key, 0), ms(it["added"]))
    for fan, items in p100.items():
        for key, t in items:
            rows.append((fan, key, t, "p100"))
    # 20-item pages: only fans without an exact page; an item exists from the last ms of its month.
    for r in x.edges.itertuples():
        if r.fan_id != person and r.fan_id not in p100 and r.month == r.month and r.month:
            rows.append((int(r.fan_id), r.key, _month_end(r.month), "p20"))
    # Dated buyer lists (every page of every answer; newest answer per page wins via de-duplication below).
    for p, b, _ in responses(conn, "collectors"):
        key = f"{p['tralbum_type']}{p['tralbum_id']}"
        # r0-replay fix: a list's later pages (params with a token) carry buyers in "results", not "thumbs" (17% of memberships)
        for th in b.get("thumbs") or b.get("results") or []:
            fan = int(th["fan_id"])
            if fan != person and th.get("mod_date"):
                rows.append((fan, key, ms(th["mod_date"]), "list"))
    edges = pd.DataFrame(rows, columns=["fan", "key", "t", "src"])
    edges = edges.sort_values("t").drop_duplicates(["fan", "key", "src"]).reset_index(drop=True)

    for r in x.items.itertuples():
        note(r.key, None, r.band_id, None, None)
    for k, b in x.raw["storage"][f"collection:{person}"].get("bandIds", {}).items():
        note(k, None, b)
    fold_art = _art_fold(x.items)
    keys = set(edges.key) | set(owned) | set(wished)
    recs = []
    for k in keys:
        m = meta.get(k, {})
        album = k if k[0] == "a" else m.get("album") or fold_art(k)
        band = m.get("band") or meta.get(album, {}).get("band") or f"?{k}"
        label = m.get("label") or meta.get(album, {}).get("label")
        recs.append((k, album, f"b{band}", f"l{label}" if label else f"b{band}", m.get("genre") or meta.get(album, {}).get("genre") or ""))
    meta_df = pd.DataFrame(recs, columns=["key", "album", "band", "label", "genre"]).set_index("key")
    follows = {}
    for p, b, _ in responses(conn, "following_fans"):
        if int(p.get("fan_id", 0)) == person:
            for f in b.get("followeers", []):
                tok = str(f.get("token", ""))
                follows[int(f["fan_id"])] = int(tok.split(":")[0]) * 1000 if tok.split(":")[0].isdigit() else 0
    shared = x.fans.loc[x.fans.source == "buyers", "shared"].dropna()
    return World(person, owned, wished, edges, meta_df, set(p100), follows, snapshot or "newest", int(shared.min()) if len(shared) else 1)


def _art_fold(items: pd.DataFrame):
    art = {(r.band_id, r.art_id): r.key for r in items.itertuples() if r.type == "a" and r.art_id}
    rows = {r.key: (r.band_id, r.art_id) for r in items.itertuples()}
    return lambda k: art.get(rows.get(k, (None, None)), k)


def unit_of(W: World, unit: str):
    """key -> entity at a unit: track (the key), album, band, label (label id, else the releasing band)."""
    if unit == "track":
        return lambda k: k
    col = W.meta[unit].to_dict()
    return lambda k: col.get(k, k)


# ---------------------------------------------------------------- the as-of graph

@dataclass
class Graph:
    T: int
    unit: str
    ents: list               # entity names, index = column
    ent_index: dict
    fans: list               # fan ids, index = row
    fan_index: dict
    X: sp.csr_matrix         # fans x entities, 1 where the fan had it before T
    Tm: sp.csr_matrix        # same pattern, the first edge time (ms)
    pop: np.ndarray          # in-sample fans per entity before T
    attrs: pd.DataFrame      # per entity: band, label, genre (majority over its keys)
    excluded: set = field(default_factory=set)   # entity indices never ranked (e.g. the person's, in the fan task)

    def hist(self, lists: list, weights: list | None = None) -> sp.csr_matrix:
        r, c, v = [], [], []
        for i, ents in enumerate(lists):
            for j, e in enumerate(ents):
                if e in self.ent_index:
                    r.append(i); c.append(self.ent_index[e]); v.append(1.0 if weights is None else weights[i][j])
        return sp.csr_matrix((v, (r, c)), shape=(len(lists), len(self.ents)))


def admissible(W: World, t: int, strict: bool = False) -> set:
    """Crawled fans (with a page) that a buyer list of an item the person had before t lists before t: the only way into
    the ego graph. Fans known from lists alone are not rows: their only items are the person's, so they lead nowhere."""
    had = {k for k, at in W.owned.items() if at < t} | {k for k, at in W.wished.items() if 0 < at < t}
    e = W.edges
    m = (e.src == "list") & (e.t < t) & e.key.isin(had)
    crawled = set(e.fan[e.src != "list"].unique())
    if strict:
        # Selection-consistent: the fan shares at least the crawl's threshold with the person as of t. The crawl ranked
        # fans by overlap with the whole collection, future purchases included; this drops the fans only the future
        # put above the cut (the fans a crawl at t would have taken instead are missing either way).
        n = e.fan[m].value_counts()
        return set(n.index[n >= W.min_shared]) & crawled
    return set(e.fan[m].unique()) & crawled


def as_of(W: World, T: int, unit: str, edges: pd.DataFrame | None = None, strict: bool = False) -> Graph:
    """The bipartite graph at T: admissible fans, edges dated before T, the lists of items the person had before T only."""
    e = W.edges if edges is None else edges
    fans_ok = admissible(W, T, strict)
    had = {k for k, at in W.owned.items() if at < T} | {k for k, at in W.wished.items() if 0 < at < T}
    keep = (e.t < T) & e.fan.isin(fans_ok) & ((e.src != "list") | e.key.isin(had))
    e = e[keep]
    to = unit_of(W, unit)
    ent = e.key.map(lambda k: to(k))
    d = pd.DataFrame({"fan": e.fan.values, "ent": ent.values, "t": e.t.values, "key": e.key.values})
    d = d.sort_values("t").drop_duplicates(["fan", "ent"])
    ents = sorted(d.ent.unique())
    fans = sorted(d.fan.unique())
    ei = {x: i for i, x in enumerate(ents)}
    fi = {x: i for i, x in enumerate(fans)}
    r = d.fan.map(fi).values
    c = d.ent.map(ei).values
    X = sp.csr_matrix((np.ones(len(d)), (r, c)), shape=(len(fans), len(ents)))
    Tm = sp.csr_matrix((d.t.values.astype(np.float64), (r, c)), shape=(len(fans), len(ents)))
    pop = np.asarray(X.sum(0)).ravel()
    m = W.meta.reindex(d.key.unique())
    m["ent"] = [to(k) for k in m.index]
    attrs = m.replace("", np.nan).groupby("ent")[["band", "label", "genre"]].first().reindex(ents).fillna("")
    return Graph(T, unit, ents, ei, fans, fi, X, Tm, pop, attrs)


def shuffle_X(G: Graph, seed: int = 0) -> sp.csr_matrix:
    """Chance control: the graph's edges dealt to random fans (entity degrees and fan degrees kept, co-purchase gone).
    Rank with it (e.g. rp3beta(..., X=shuffle_X(G))) while the cases keep their real histories."""
    c = G.X.tocoo()
    rows = np.random.default_rng(seed).permutation(c.row)
    X = sp.csr_matrix((np.ones(len(rows)), (rows, c.col)), shape=G.X.shape)
    X.data[:] = 1
    return X


# ---------------------------------------------------------------- cases

@dataclass
class Case:
    fan: int                 # fan id, or the person's id
    history: list            # entities before T
    targets: list            # entities first had in [T, T + horizon), never in history
    self_row: int = -1       # the case's row in the graph (-1 for the person)
    origin: int = 0          # T
    tag: str = ""            # "pre" | "post" (person), bucket (fans)


def fan_cases(W: World, G: Graph, horizon: int = HORIZON, buckets=("val",), min_hist: int = 3, exclude_person: bool = True) -> list:
    """Fans with exact-dated pages: history in G, targets their page items in [T, T + horizon). The person's entities are
    never targets nor ranked (they are never candidates for the person either); set on G.excluded."""
    _check_buckets(buckets)
    to = unit_of(W, G.unit)
    T = G.T
    if exclude_person:
        G.excluded = {G.ent_index[to(k)] for k in W.owned if to(k) in G.ent_index}
        mine = {to(k) for k in W.owned}
    else:
        mine = set()
    e = W.edges
    fut = e[(e.src == "p100") & (e.t >= T) & (e.t < T + horizon) & e.fan.isin(W.pages100)]
    tg = defaultdict(set)
    for f, k in zip(fut.fan.values, fut.key.values):
        tg[int(f)].add(to(k))
    out = []
    for f, ts in sorted(tg.items()):
        if bucket(f) not in buckets or f not in G.fan_index:
            continue
        row = G.fan_index[f]
        hist = [G.ents[j] for j in G.X[row].indices]
        targets = sorted(ts - set(hist) - mine)
        if len(hist) >= min_hist and targets:
            out.append(Case(f, hist, targets, row, T, bucket(f)))
    return out


def person_origins(start="2024-01-01", end="2026-07-01", every_months=3) -> list:
    return [ms(t) for t in pd.date_range(start, end, freq=f"{every_months}MS", tz="UTC")]


def cart_origins(W: World, since: str = "2024-01-01", gap_h: float = 72) -> list:
    """r1-person: the first purchase of each of the person's carts (runs of purchases with no gap over gap_h hours) since
    `since`. person_cases(W, unit, origins=cart_origins(W)) then targets exactly one cart per case (a window runs to the
    next origin), with the graph as of the moment before the cart."""
    t = np.sort(np.fromiter(W.owned.values(), np.int64))
    starts = t[np.r_[True, np.diff(t) > gap_h * 3_600_000]]
    return [int(s) for s in starts if s >= ms(since)]


def person_cases(W: World, unit: str, origins: list | None = None, horizon: int | None = None, post_ship: bool = True, edges=None, strict: bool = False) -> list:
    """The person's rolling origins: (G, Case) per origin with a target. Pre-ship windows stop at SHIP; one post-ship
    origin at SHIP runs to the newest purchase. Each G is as of its origin: the held-out items' lists are not in it."""
    to = unit_of(W, unit)
    origins = origins or person_origins()
    # The window runs to the next origin (a calendar quarter, 90-92 days) unless a horizon is given: the person buys in
    # carts (121 purchase days in 12 years), and a fixed 90 days cut the 2025-12-30 cart off the 2025-10-01 window.
    ends = [min(origins[i + 1] if horizon is None and i + 1 < len(origins) else t + (horizon or HORIZON), SHIP) for i, t in enumerate(origins)]
    spans = [(t, e, "pre") for t, e in zip(origins, ends) if t < SHIP]
    if post_ship:
        spans.append((SHIP, max(W.owned.values()) + 1, "post"))
    out = []
    for t, end, tag in spans:
        hist = sorted({to(k) for k, at in W.owned.items() if at < t})
        hs = set(hist)
        targets = sorted({to(k) for k, at in W.owned.items() if t <= at < end} - hs)
        if not targets or not hist:
            continue
        G = as_of(W, t, unit, edges, strict)
        out.append((G, Case(W.person, hist, targets, -1, t, tag)))
    return out


# ---------------------------------------------------------------- evaluation

def evaluate(G: Graph, cases: list, scores: np.ndarray, name: str = "", tie_seed: int | None = None) -> pd.DataFrame:
    """One row per (case, target): its rank among the case's candidates (None when not scored above zero), whether it is
    in the as-of universe at all (the reach ceiling), the candidate count, and the target's AUC among the candidates when it
    is in the universe (unscored candidates tie at the middle of the unscored block). Ties break by entity index, which is
    not neutral (albums sort before standalone tracks: r1-content tiebreak.py); tie_seed breaks them by a seeded random
    order instead (synthesis 1)."""
    out = []
    H = G.hist([c.history for c in cases])
    rnd = None if tie_seed is None else np.random.default_rng(tie_seed)
    for i, c in enumerate(cases):
        s = np.asarray(scores[i], dtype=np.float64).copy()
        order = np.arange(len(s)) if rnd is None else rnd.permutation(len(s))
        s[H[i].indices] = -np.inf
        if G.excluded:
            s[list(G.excluded)] = -np.inf
        ncand = int(np.isfinite(s).sum())
        scored = int((s > 0).sum())
        for t in c.targets:
            j = G.ent_index.get(t)
            if j is None or not np.isfinite(s[j]) or s[j] <= 0:
                rank = None
            else:
                rank = int((s > s[j]).sum() + ((s == s[j]) & (order < order[j])).sum())
            inu = j is not None and j not in G.excluded
            auc = np.nan if not inu or ncand < 2 else 1 - (rank if rank is not None else scored + (ncand - 1 - scored) / 2) / (ncand - 1)
            out.append((name, c.fan, c.origin, c.tag, t, rank, inu, ncand, len(c.targets), auc))
    return pd.DataFrame(out, columns=["ranker", "fan", "origin", "tag", "target", "rank", "in_universe", "candidates", "n_targets", "auc"])


METRICS = ("recall@20", "recall@100", "ndcg@20", "reached", "ceiling", "auc")  # auc: over in-universe targets only
_IDCG = np.concatenate([[0.0], np.cumsum(1 / np.log2(np.arange(20) + 2))])


def _prep(rows: pd.DataFrame):
    """Rows in a fixed order, their case codes, and per target: hit@20, hit@100, dcg@20, reached, in universe."""
    rows = rows.sort_values(["fan", "origin", "target"], kind="stable").reset_index(drop=True)
    codes = pd.factorize(pd.Series(list(zip(rows.fan, rows.origin))))[0]
    rank = rows["rank"].astype(float).fillna(np.inf).values
    auc = rows["auc"].fillna(0).values if "auc" in rows else np.zeros(len(rows))
    M = np.stack([rank < 20, rank < 100, np.where(rank < 20, 1 / np.log2(np.minimum(rank, 1e9) + 2), 0), np.isfinite(rank), rows.in_universe.values.astype(bool), auc], 1).astype(float)
    return rows, codes, M


def _case_fans(rows, codes):
    """The fan of each case code (cases are fan x origin)."""
    return rows.fan.groupby(codes).first().values


def _vals(M, codes, n):
    cnt = np.bincount(codes, minlength=n).astype(float)
    S = np.stack([np.bincount(codes, M[:, j], n) for j in range(M.shape[1])], 1)
    V = S / np.maximum(cnt, 1)[:, None]
    V[:, 2] = S[:, 2] / np.maximum(_IDCG[np.minimum(cnt, 20).astype(int)], 1e-12)
    with np.errstate(invalid="ignore", divide="ignore"):
        V[:, 5] = np.where(S[:, 4] > 0, S[:, 5] / S[:, 4], np.nan)
    return V


def _boot(Ms: list, codes, person: bool, boot: int, seed: int, fans=None) -> list:
    """Bootstrap means for aligned target matrices under one shared resample: fans resampled (fan task; a fan with
    several cases, e.g. two cutoffs pooled, is resampled whole with all of them); origins, then targets within each
    origin (the person). fans: the fan of each case code."""
    rnd = np.random.default_rng(seed)
    n = int(codes.max()) + 1
    out = [[] for _ in Ms]
    if not person:
        Vs = [_vals(M, codes, n) for M in Ms]
        fc = None if fans is None else pd.factorize(np.asarray(fans))[0]
        if fc is not None and fc.max() + 1 < n:
            cl = [np.flatnonzero(fc == f) for f in range(fc.max() + 1)]
            draw = lambda: np.concatenate([cl[f] for f in rnd.integers(0, len(cl), len(cl))])
        else:
            draw = lambda: rnd.integers(0, n, n)
        for _ in range(boot):
            pick = draw()
            for o, V in zip(out, Vs):
                o.append(np.nanmean(V[pick], 0))
        return [np.array(o) for o in out]
    members = [np.flatnonzero(codes == c) for c in range(n)]
    for _ in range(boot):
        idx, cc = [], []
        for i, c in enumerate(rnd.integers(0, n, n)):
            m = members[c]
            idx.append(m[rnd.integers(0, len(m), len(m))]); cc.append(np.full(len(m), i))
        idx, cc = np.concatenate(idx), np.concatenate(cc)
        for o, M in zip(out, Ms):
            o.append(np.nanmean(_vals(M[idx], cc, n), 0))
    return [np.array(o) for o in out]


def case_metrics(rows: pd.DataFrame) -> pd.DataFrame:
    """Per case (fan and origin): recall@20/100, nDCG@20, ranker reach, universe reach (the reach ceiling)."""
    rows, codes, M = _prep(rows)
    first = rows.groupby(codes)[["fan", "origin", "tag"]].first()
    return pd.concat([first.reset_index(drop=True), pd.DataFrame(_vals(M, codes, int(codes.max()) + 1), columns=METRICS)], axis=1)


def summary(rows: pd.DataFrame, boot: int = 1000, seed: int = 0) -> dict:
    """Means over cases with 95% bootstrap intervals; the person's cases are resampled by origin, then target."""
    if rows.empty:
        return {"cases": 0}
    rows, codes, M = _prep(rows)
    n = int(codes.max()) + 1
    point = np.nanmean(_vals(M, codes, n), 0)
    B = _boot([M], codes, rows.fan.nunique() == 1, boot, seed, _case_fans(rows, codes))[0]
    out = {"cases": n, "targets": len(rows)}
    for i, m in enumerate(METRICS):
        out[m] = (float(point[i]), float(np.quantile(B[:, i], 0.025)), float(np.quantile(B[:, i], 0.975)))
    return out


def paired(a: pd.DataFrame, b: pd.DataFrame, metric: str = "recall@20", boot: int = 2000, seed: int = 0) -> tuple:
    """Difference a - b with a paired bootstrap 95% interval: same cases, same targets, one shared resample."""
    ra, codes, Ma = _prep(a)
    rb, codes_b, Mb = _prep(b)
    assert (ra[["fan", "origin", "target"]].values == rb[["fan", "origin", "target"]].values).all(), "paired rows must be the same cases and targets"
    j = METRICS.index(metric)
    n = int(codes.max()) + 1
    point = np.nanmean(_vals(Ma, codes, n), 0)[j] - np.nanmean(_vals(Mb, codes, n), 0)[j]
    Ba, Bb = _boot([Ma, Mb], codes, ra.fan.nunique() == 1, boot, seed, _case_fans(ra, codes))
    d = Ba[:, j] - Bb[:, j]
    return float(point), float(np.quantile(d, 0.025)), float(np.quantile(d, 0.975))


def kendall(fan: dict, person: dict) -> float:
    """Kendall's tau-b between two orderings of the same configurations (name -> metric)."""
    from scipy.stats import kendalltau
    names = sorted(set(fan) & set(person))
    return float(kendalltau([fan[n] for n in names], [person[n] for n in names]).statistic)


def kendall_boot(fan_rows: dict, person_rows: dict, metric: str = "recall@20", boot: int = 500, seed: int = 0) -> tuple:
    """Tau between the fan task's and the person's ordering of configurations, with a bootstrap interval: one resample
    of fans and one of the person's origins and targets, shared by every configuration. rows: name -> evaluate() rows."""
    names = sorted(set(fan_rows) & set(person_rows))
    j = METRICS.index(metric)
    def side(rows_by):
        prepped = [_prep(rows_by[n]) for n in names]
        codes = prepped[0][1]
        Ms = [p[2] for p in prepped]
        n = int(codes.max()) + 1
        point = [float(np.nanmean(_vals(M, codes, n), 0)[j]) for M in Ms]
        return point, [B[:, j] for B in _boot(Ms, codes, prepped[0][0].fan.nunique() == 1, boot, seed, _case_fans(prepped[0][0], codes))]
    fp, fb = side(fan_rows)
    pp, pb = side(person_rows)
    tau = kendall(dict(zip(names, fp)), dict(zip(names, pp)))
    taus = np.array([kendall({n: fb[k][i] for k, n in enumerate(names)}, {n: pb[k][i] for k, n in enumerate(names)}) for i in range(boot)])
    taus = taus[taus == taus]
    return tau, float(np.quantile(taus, 0.025)), float(np.quantile(taus, 0.975))


def random_scores(G: Graph, H, selves, seed: int = 0) -> np.ndarray:
    """Chance: uniform scores over the universe."""
    return np.random.default_rng(seed).random((H.shape[0], len(G.ents))) + 1e-9


# ---------------------------------------------------------------- legacy (leaks through time: never evidence)
# Kept for r0-replay's sim.py, which imports Index and walk_baseline. Use the API above for every reported number.

class Index:
    def __init__(self, edges, fold=lambda k: k, extra=()):
        self.ent_fans, self.fan_ents = defaultdict(set), defaultdict(set)
        for r in edges.itertuples():
            self.add(int(r.fan_id), fold(r.key))
        for fan, ent in extra:
            self.add(int(fan), fold(ent))

    def add(self, fan, ent):
        self.ent_fans[ent].add(fan)
        self.fan_ents[fan].add(ent)


def walk_baseline(idx: Index, case: Case, beta: float = 0.5) -> list:
    acc = defaultdict(float)
    for e in case.history:
        others = idx.ent_fans[e] - {case.fan}
        for f in others:
            acc[f] += 1.0 / (len(case.history) * len(others))
    score = defaultdict(float)
    for f, a in acc.items():
        ents = idx.fan_ents[f]
        for e in ents:
            score[e] += a / len(ents)
    hist = set(case.history)
    pop = lambda e: max(1, len(idx.ent_fans[e] - {case.fan}))
    return sorted((e for e in score if e not in hist), key=lambda e: (-score[e] / pop(e) ** beta, e))


# ---------------------------------------------------------------- self-check

def _toy_world(structured: bool, seed: int = 1) -> World:
    """600 fans in 4 taste groups over 200 albums, dated over 2025-2026; the person in group 0; buyer lists of the
    person's items list fans of every group; fans 590+ reachable only through an item the person buys after T."""
    rnd = random.Random(seed)
    T0 = ms("2025-01-01")
    person = 10**9
    owned = {f"a{a}": T0 + rnd.randrange(540) * DAY for a in range(0, 8)}
    owned["a9"] = ms("2026-08-01")
    rows = []
    for f in range(600):
        g = f % 4
        for _ in range(30):
            a = (g * 50 + rnd.randrange(12)) if structured and rnd.random() < 0.8 else rnd.randrange(200)
            rows.append((f, f"a{a}", T0 + rnd.randrange(600) * DAY, "p100"))
        for k, at in owned.items():
            if (k != "a9") == (f < 590) and rnd.random() < 0.5:
                rows.append((f, k, at - 60 * DAY, "list"))  # fans 590+ are on a9's list only
    e = pd.DataFrame(rows, columns=["fan", "key", "t", "src"]).sort_values("t").drop_duplicates(["fan", "key", "src"])
    keys = set(e.key) | set(owned)
    meta = pd.DataFrame([(k, k, f"b{int(k[1:]) // 5}", f"l{int(k[1:]) // 25}", "") for k in keys], columns=["key", "album", "band", "label", "genre"]).set_index("key")
    return World(person, owned, {}, e.reset_index(drop=True), meta, set(range(600)), {}, "toy")


if __name__ == "__main__":
    sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    from lib.baselines import popularity, rp3beta
    for structured in (False, True):
        W = _toy_world(structured)
        T = ms("2026-04-01")
        G = as_of(W, T, "album")
        # C3: nothing dated at or after T; fans admitted only after T absent; the post-T item's list absent.
        assert G.Tm.data.max() < T
        assert not any(f >= 590 for f in G.fans), "a fan admitted only through a post-T list is in the graph"
        try:
            fan_cases(W, G, buckets=("val", "locked")); raise AssertionError("locked bucket readable")
        except PermissionError:
            pass
        cases = fan_cases(W, G, horizon=180 * DAY)
        assert cases and all(not (set(c.targets) & set(c.history)) for c in cases)
        H = G.hist([c.history for c in cases]); selves = [c.self_row for c in cases]
        pop = summary(evaluate(G, cases, popularity(G, H, selves)), boot=200)
        walk_rows = evaluate(G, cases, rp3beta(G, H, selves, alpha=1.0, beta=0.0))
        # tie_seed: no ties, no change; all tied, ranks spread at random instead of by index
        assert walk_rows.equals(evaluate(G, cases, rp3beta(G, H, selves, alpha=1.0, beta=0.0), tie_seed=None))
        flat = np.ones((len(cases), len(G.ents)))
        a, b = evaluate(G, cases, flat), evaluate(G, cases, flat, tie_seed=0)
        assert (a["rank"].fillna(-1) != b["rank"].fillna(-1)).any() and abs(b.auc.mean() - 0.5) < 0.15
        walk = summary(walk_rows, boot=200)
        rnd_ = summary(evaluate(G, cases, random_scores(G, H, selves)), boot=200)
        print("structured" if structured else "no structure", "pop", round(pop["recall@20"][0], 3), "walk", round(walk["recall@20"][0], 3), "random", round(rnd_["recall@20"][0], 3), "ceiling", round(walk["ceiling"][0], 3))
        if structured:
            assert walk["recall@20"][0] > pop["recall@20"][0] + 0.1, (walk, pop)
            pop_rows = evaluate(G, cases, popularity(G, H, selves))
            d = paired(walk_rows, pop_rows, boot=200)
            assert d[1] > 0, d
            # C2: the same walk on a shuffled graph loses its edge over popularity
            sh = paired(evaluate(G, cases, rp3beta(G, H, selves, alpha=1.0, beta=0.0, X=shuffle_X(G))), pop_rows, boot=200)
            assert sh[1] < 0.02, sh
            # A fan counted at two cutoffs is one cluster: duplicating every case must not narrow the interval.
            dup = lambda r: pd.concat([r, r.assign(origin=r.origin + 1)])
            d2 = paired(dup(walk_rows), dup(pop_rows), boot=200)
            assert (d2[2] - d2[1]) > 0.8 * (d[2] - d[1]), (d, d2)
        else:
            assert abs(walk["recall@20"][0] - pop["recall@20"][0]) < 0.08
        assert rnd_["recall@20"][0] < 0.2
        assert abs(rnd_["auc"][0] - 0.5) < 0.05, rnd_["auc"]  # C1: chance orders the universe at chance
        # The person: one origin, the held-out item's list never in its graph.
        pcs = person_cases(W, "album", origins=[ms("2026-07-01")], post_ship=False)
        assert pcs and pcs[0][1].targets == ["a9"]
        for Gp, c in pcs:
            assert not any(f >= 590 for f in Gp.fans), "a held-out item's list admitted its fans"
    assert bucket(1) in ("train", "val", "locked") and abs(np.mean([bucket(i) == "val" for i in range(10000)]) - 0.2) < 0.02
    print("self-check ok")
