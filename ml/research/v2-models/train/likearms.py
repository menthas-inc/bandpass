"""Like this, round 3 track a-like: the arms and the two rulers, torch-free so the cut-at-the-cutoff test can run anywhere.

Ruler 1 is surfaces.like_check's: the asking fan's newest pre-cutoff album with 2+ buyers is the seed, what they buy in the
next 30 days the targets. Ruler 2, "same cart": a fan's cart after the cutoff (purchases chained by gaps of at most 72 h, as
ml/cg/data.py defines it) with two or more albums that each had 2+ buyers before it; one is the seed (a hash picks), the
others the targets. Every arm walks the graph of purchases before the cutoff only (server_check.graphs cuts at T).

Arms (a score over every graph album; banned = the fan's own history and the seed, applied at the top-k):
  server_recent   today's engine: the seed's buyers' (<= 2,000), each purchase weighted exp(-age/365 d), over buyers^0.2
  grid_t<tau>_b<beta>   the same at tau in TAUS, beta in BETAS
  cart            what the seed's buyers bought in the same 72 h cart as the seed, count over buyers^0.2
  step2           the walk's second step: the walk's top STEP2_ALBUMS albums, their newest STEP2_PER buyers, the STEP2_FANS
                  with the most weight, their purchases weighted the same way
  rrf_cart, two_step, rrf_taste, rrf3   reciprocal-rank fusions (walk+cart, walk+step2, walk+taste, walk+cart+taste)
"""
from __future__ import annotations
import hashlib
import numpy as np, pandas as pd, scipy.sparse as sp

DAY = 86_400_000
GAP = 72 * 3_600_000                       # a cart: purchases no more than 72 h apart (ml/cg/data.py)
HORIZON = 30
TAUS, BETAS = (90, 180, 365, 730), (0.1, 0.2, 0.35, 0.5)
TAU0, BETA0 = 365, 0.2                     # today's engine
FANS_MAX = 2_000
WALK_N, CART_N = 500, 200                  # the learned model's candidates: the walk's first and the cart arm's first
STEP2_ALBUMS, STEP2_PER, STEP2_FANS = 50, 200, 3_000   # the second step's fan-out caps
KS = (20, 100)
BUCKETS = (("under20", 0, 20), ("20to200", 20, 201), ("over200", 201, 10**9))


def h(*parts) -> int:
    return int(hashlib.md5(":".join(map(str, parts)).encode()).hexdigest(), 16)


def rrf(*scores: np.ndarray, k: int = 60) -> np.ndarray:
    """Reciprocal-rank fusion; an album a scorer does not list (score <= 0) gets nothing from it. The same numbers as
    surfaces.rrf (tested), taken over the listed albums only, so it does not sort a million zeros."""
    out = np.zeros(len(scores[0]))
    for s in scores:
        nz = np.flatnonzero(s > 0)
        out[nz[np.argsort(-s[nz], kind="stable")]] += 1.0 / (k + 1 + np.arange(len(nz)))
    return out


def top(scores: np.ndarray, banned: np.ndarray, k: int) -> np.ndarray:
    """The albums of the k highest scores above zero, best first, the banned left out."""
    s = scores.astype(np.float64, copy=True); s[banned] = 0
    nz = np.flatnonzero(s > 0)
    if len(nz) > k:
        nz = nz[np.argpartition(-s[nz], k)[:k]]
    return nz[np.argsort(-s[nz], kind="stable")]


def recalls(scores: np.ndarray, banned: np.ndarray, targets: np.ndarray) -> dict:
    t = top(scores, banned, max(KS))
    return {k: len(np.intersect1d(t[:k], targets)) / len(targets) for k in KS}


class Graph:
    """The purchases before T as server_check.graphs makes them (a fan's newest 2,000), plus what the arms read. `Xs` is the
    time matrix with each fan's purchases in time order, which is what a cart is read from."""
    def __init__(self, C: pd.DataFrame, T: int, S):
        self.T = T
        self.X, self.Xt, _, self.fans, self.ents = S.graphs(C, T)
        self.XT, self.XTt = self.X.T.tocsr(), self.Xt.T.tocsr()
        self.gpop = np.asarray(self.X.sum(0)).ravel()
        self.fan_ids = self.fans.to_numpy()
        self.mix = S.mix
        n = self.Xt
        order = np.lexsort((n.data, np.repeat(np.arange(n.shape[0]), np.diff(n.indptr))))
        self.Xs = sp.csr_matrix((n.data[order], n.indices[order], n.indptr), shape=n.shape)   # indices not sorted by column on purpose
        self.pw = {b: np.maximum(self.gpop, 1) ** b for b in set(BETAS) | {BETA0}}
        E = C[C.t < T]
        self.age = ((T - E.groupby("album").t.min().reindex(self.ents).to_numpy()) / DAY).astype(np.float32)
        self.band = E.drop_duplicates("album").set_index("album").band_id.reindex(self.ents).fillna(-1).to_numpy().astype(np.int64)


def seed_buyers(g: Graph, fr: int, seed_e: int):
    col = g.XT[seed_e]; me = col.indices != fr
    return col.indices[me], g.XTt[seed_e].data[me]


def sample(g: Graph, buyers: np.ndarray) -> np.ndarray:
    """The seed's buyers the engine reads: all, or a fixed 2,000 past that (server_check.conditions)."""
    return buyers if len(buyers) <= FANS_MAX else buyers[np.argsort(g.mix(g.fan_ids[buyers], g.T), kind="stable")[:FANS_MAX]]


def decayed(rows: sp.csr_matrix, T: int, tau: int) -> sp.csr_matrix:
    w = rows.copy(); w.data = np.exp(-(T - w.data) / (tau * DAY)); return w


def walk_raw(w: sp.csr_matrix, n_fans: int, fan_weight: np.ndarray | None = None) -> np.ndarray:
    """Each fan 1/sqrt(fans)/sqrt(their summed weight), as server_check's `recent`; `fan_weight` multiplies a fan's share."""
    deg = np.asarray(w.sum(1)).ravel()
    step = 1 / np.sqrt(max(n_fans, 1)) / np.sqrt(np.maximum(deg, 1e-9))
    return w.T @ (step if fan_weight is None else step * fan_weight)


def penalised(p: np.ndarray, pw: np.ndarray) -> np.ndarray:
    return np.where(p > 0, p / pw, 0)


def cart_count(rows_s: sp.csr_matrix, seed_e: int) -> np.ndarray:
    """What the rows' fans bought in the same cart as the seed (purchases chained by gaps of 72 h or less), counted."""
    ip, ix, t = rows_s.indptr, rows_s.indices, rows_s.data
    new = np.zeros(len(t), bool); new[1:] = np.diff(t) > GAP; new[ip[:-1][np.diff(ip) > 0]] = True
    cid = np.cumsum(new)
    mine = np.zeros(cid[-1] + 1 if len(cid) else 1, bool); mine[cid[ix == seed_e]] = True
    m = mine[cid] & (ix != seed_e)
    return np.bincount(ix[m], minlength=rows_s.shape[1]).astype(np.float64)


def step2(g: Graph, fr: int, seed_e: int, p1: np.ndarray) -> np.ndarray:
    """One more step: the walk's best albums (not the seed) weigh their newest buyers, the heaviest fans' purchases are walked."""
    p = p1.copy(); p[seed_e] = 0
    A = np.flatnonzero(p > 0)
    A = A[np.argsort(-p[A], kind="stable")[:STEP2_ALBUMS]]
    if not len(A):
        return np.zeros(len(p1))
    wA = p[A] / p[A].sum()
    fw = np.zeros(len(g.fan_ids))
    for a, w_ in zip(A, wA):
        col, ct = g.XT[a].indices, g.XTt[a].data
        keep = col[np.argsort(-ct, kind="stable")[:STEP2_PER]]
        fw[keep] += w_
    fw[fr] = 0                                                       # the asking fan is never a step-2 buyer
    F = np.flatnonzero(fw > 0)
    F = F[np.argsort(-fw[F], kind="stable")[:STEP2_FANS]]
    w = decayed(g.Xs[F], g.T, TAU0)
    return penalised(walk_raw(w, len(F), fw[F] / fw[F].mean()), g.pw[BETA0])


def rank_of(score: np.ndarray, at: np.ndarray) -> np.ndarray:
    """1-based rank each of `at` has among the albums with score > 0 (nan where its own score is not above zero)."""
    pos = np.sort(score[score > 0])
    r = (len(pos) - np.searchsorted(pos, score[at], side="right") + 1).astype(np.float32)
    return np.where(score[at] > 0, r, np.nan)


def arms(g: Graph, fr: int, seed_e: int, taste: np.ndarray | None = None, banned: np.ndarray | None = None) -> dict:
    """Every arm's score over the graph's albums for one seed asked by fan row `fr`. `taste`: the fan's shifted cosine
    over the same albums (zero where the model has none), when it is known. `banned`: zeroed in the fused arms' inputs, as
    like_check does for rrf_taste, so a held album never takes a rank."""
    buyers, buyer_t = seed_buyers(g, fr, seed_e)
    keep = sample(g, buyers)
    rows = g.Xs[keep]
    out = {}
    for tau in TAUS:
        p = walk_raw(decayed(rows, g.T, tau), len(keep))
        for beta in BETAS:
            out[f"grid_t{tau}_b{beta}"] = penalised(p, g.pw[beta])
    walk = out["server_recent"] = out[f"grid_t{TAU0}_b{BETA0}"]
    out["cart"] = np.where((c := cart_count(rows, seed_e)) > 0, c / g.pw[BETA0], 0)
    out["step2"] = step2(g, fr, seed_e, walk)
    w, c, s2 = walk.copy(), out["cart"].copy(), out["step2"].copy()
    if banned is not None:
        w[banned] = c[banned] = s2[banned] = 0
    out["rrf_cart"] = rrf(w, c)
    out["two_step"] = rrf(w, s2)
    if taste is not None:
        out["rrf_taste"] = rrf(w, np.where(w > 0, taste, 0))
        out["rrf3"] = rrf(w, c, np.where((w > 0) | (c > 0), taste, 0))
    # stage B: the server's one non-personal order (an engine), then the client's Blended on top of it
    w01 = out["grid_t365_b0.1"].copy()
    if banned is not None:
        w01[banned] = 0
    out["walk01"] = w01
    out["e_rrf"], out["e_rrf2"] = rrf(w01, c, out["two_step"]), rrf(w01, out["two_step"])
    if taste is not None:
        for e in ("walk01", "e_rrf", "e_rrf2"):
            out[f"b_{e}"] = rrf(out[e], np.where(out[e] > 0, taste, 0))
    return out


# ---------- the rulers' cases ----------
def r1_cases(g: Graph, C: pd.DataFrame, person: int, rows_of: np.ndarray, bucket, cases: int, which: str = "val", seed: int = 0) -> list:
    """surfaces.like_check's draw, unchanged: a case a fan, up to `cases` a bucket of the seed's buyers."""
    after = C[(C.t >= g.T) & (C.t < g.T + HORIZON * DAY)]
    bought_after = after.groupby("fan_id").album.apply(lambda s: s.to_numpy())
    rng = np.random.default_rng(seed)
    cand = [f for f in bought_after.index if f != person and bucket(int(f)) == which and f in g.fans]
    rng.shuffle(cand)
    out, n = [], {b: 0 for b, _, _ in BUCKETS}
    for f in cand:
        if all(v >= cases for v in n.values()):
            break
        fr = g.fans.get_loc(f)
        hist, ht = g.X[fr].indices, g.Xt[fr].data
        multi = g.gpop[hist] >= 2
        if not multi.any():
            continue
        tg = g.ents.get_indexer(np.setdiff1d(bought_after[f], g.ents[hist])); tg = tg[tg >= 0]
        if not len(tg):
            continue
        seed_e = int(hist[multi][np.argmax(ht[multi])])
        nb = int(len(g.XT[seed_e].indices) - 1)                      # the asking fan holds it
        name = next(b for b, lo, hi in BUCKETS if lo <= nb < hi)
        if n[name] >= cases or rows_of[seed_e] == 0:
            continue
        n[name] += 1
        out.append({"fan": int(f), "fr": fr, "seed": seed_e, "targets": tg, "bucket": name, "buyers": nb})
    return out


def carts_of(P: pd.DataFrame) -> pd.Series:
    """A cart number (unique across P) for each purchase of P, which is sorted by fan then time."""
    f, t = P.fan_id.to_numpy(), P.t.to_numpy()
    if not len(f):
        return pd.Series(np.zeros(0, np.int64), index=P.index)
    new = np.r_[True, (f[1:] != f[:-1]) | (np.diff(t) > GAP)]
    return pd.Series(np.cumsum(new), index=P.index)


def r2_cases(g: Graph, C: pd.DataFrame, person: int, rows_of: np.ndarray, bucket, half, cases: int, which: str = "val", select_only: bool = True) -> list:
    """Ruler 2. A fan's carts in the 30 days from T; a cart counts when two or more of its albums are in the graph with 2+
    buyers and not held by the fan. One cart a fan (the lowest hash), its seed the album of lowest hash, the rest targets.
    Fans in hash order; up to `cases` a bucket of the seed's buyers."""
    P = C[(C.t >= g.T) & (C.t < g.T + HORIZON * DAY)]
    fans = [int(f) for f in P.fan_id.unique() if f != person and bucket(int(f)) == which and f in g.fans and (not select_only or half(int(f)) == "select")]
    P = P[P.fan_id.isin(set(fans))].sort_values(["fan_id", "t"], kind="stable")
    P = P.assign(cart=carts_of(P), e=g.ents.get_indexer(P.album.to_numpy()))
    P = P[P.e >= 0]; P = P[g.gpop[P.e.to_numpy()] >= 2]
    out, n = [], {b: 0 for b, _, _ in BUCKETS}
    by_fan = {f: x for f, x in P.groupby("fan_id")}
    for f in sorted(by_fan, key=lambda f: h("like2", f)):
        if all(v >= cases for v in n.values()):
            break
        fr = g.fans.get_loc(f)
        x = by_fan[f]; x = x[~x.e.isin(g.X[fr].indices)]
        carts = [(c, y) for c, y in x.groupby("cart") if len(y) >= 2]
        if not carts:
            continue
        c, y = min(carts, key=lambda cy: h("like2cart", f, cy[1].t.min()))
        seed_e = int(min(y.e, key=lambda e: h("like2seed", f, g.ents[e])))
        nb = int(g.gpop[seed_e])
        name = next(b for b, lo, hi in BUCKETS if lo <= nb < hi)
        if n[name] >= cases or rows_of[seed_e] == 0:
            continue
        n[name] += 1
        out.append({"fan": int(f), "fr": fr, "seed": seed_e, "targets": y.e[y.e != seed_e].to_numpy(), "bucket": name, "buyers": nb})
    return out


# ---------- one case ----------
FEATURES = ["walk", "walk_rank", "cart", "cart_rank", "step2", "taste", "buyers", "age", "own_band", "seed_buyers"]
PERSONAL = ("taste", "own_band")


def case_row(g: Graph, case: dict, taste: np.ndarray | None, hist_bands=None):
    """(recalls of every arm, the learned model's candidate table). The candidates: the walk's first WALK_N and the cart arm's
    first CART_N, the banned out; `taste` is the shifted cosine (0: the model has none), the table holds the raw cosine or nan."""
    fr, seed_e, tg = case["fr"], case["seed"], case["targets"]
    banned = np.union1d(g.X[fr].indices, [seed_e])
    A = arms(g, fr, seed_e, taste, banned)
    rec = {"fan": case["fan"], "bucket": case["bucket"], "buyers": case["buyers"], "targets": int(len(tg))}
    for name, s in A.items():
        for k, v in recalls(s, banned, tg).items():
            rec[f"{name}@{k}"] = v
    cw, cc = top(A["server_recent"], banned, WALK_N), top(A["cart"], banned, CART_N)
    ids = np.union1d(cw, cc)
    mine = g.band[g.X[fr].indices]
    tv = np.full(len(ids), np.nan, np.float32) if taste is None else np.where(taste[ids] > 0, taste[ids] - 2.0, np.nan)
    cand = pd.DataFrame({"case": case["fan"], "album": ids, "walk": A["server_recent"][ids], "walk_rank": rank_of(A["server_recent"], ids),
                         "cart": A["cart"][ids], "cart_rank": rank_of(A["cart"], ids), "step2": A["step2"][ids], "taste": tv,
                         "buyers": np.log1p(g.gpop[ids]), "age": g.age[ids], "own_band": (np.isin(g.band[ids], mine[mine >= 0])).astype(np.int8),
                         "seed_buyers": np.log1p(g.gpop[seed_e]), "y": np.isin(ids, tg).astype(np.int8)})
    return rec, cand
