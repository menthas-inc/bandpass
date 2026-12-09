"""Round 3, a-rank (ml/research/v3-2x/a-rank): four more sources and two more kinds of feature for the ranker's table,
scored on a kept table's rows and on the rows the new sources add. Research only: the night imports none of it.

Sources (each its top N_SRC, positive scores only, nothing the fan holds), with their score and flag as columns:
  wdecay   the night's walk from the history weighted 0.5^(age / 90 d); its score is the table's own `rp3_decay`
  wr180    the walk on edges weighted by the other fans' purchase age, half-life 180 d (`wr365`: 365 d)
  knn      the KNN_K nearest graph fans by the candidate model's fan vector, what they bought in the KNN_DAYS before T
  cart     albums other fans bought in the same 72-hour cart as one of the fan's newest CART_SEEDS purchases
Features: `xs_max10`, `xs_mean10`, `xs_max`, `xs_mean` (cosine by the model's album vectors to the fan's newest
XSIM_NEW purchases and to all of them); `nbr30`, `nbr90` (the walk's co-buyers, weighted as it weights them, who
bought the candidate in the last 30 and 90 days).

Everything is cut at T: `cut` is the one place a purchase is read, and test_more.py plants one after T for each piece.
"""
from __future__ import annotations
import numpy as np, pandas as pd, scipy.sparse as sp

DAY = 86_400_000
N_SRC, HL_DECAY, HL_RECENT = 300, 90, (180, 365)
KNN_K, KNN_DAYS = 200, 60
CART_GAP, CART_SEEDS = 72 * 3_600_000, 20         # a cart as ml/cg/data.py makes one: purchases no more than 72 h apart
XSIM_NEW, A, B = 10, 0.5, 0.2                       # the walk's alpha and its popularity penalty (recs.cases: rp3_b02)
SOURCES = ["wdecay", "wr180", "wr365", "knn", "cart"]
SCORES = ["wr180", "wr365", "knn", "cart"]           # wdecay's score is the night's rp3_decay
FLAGS = [f"src_{s}" for s in SOURCES]
XSIM = ["xs_max10", "xs_mean10", "xs_max", "xs_mean"]
NBR = ["nbr30", "nbr90"]
COLUMNS = SCORES + FLAGS + XSIM + NBR


def cut(C: pd.DataFrame, T: int) -> pd.DataFrame:
    """The purchases a source or feature may read: those before T."""
    return C[C.t < T]


def edges(g, C: pd.DataFrame, T: int):
    """The graph's edges with their times, aligned with g.X: (fan row, album column, time) of each purchase before T of an
    album the graph holds."""
    E = cut(C, T)
    E = E[E.album.isin(g.ents)]
    return g.row.get_indexer(E.fan_id), g.col.get_indexer(E.album), E.t.to_numpy()


def matrix(g, fi, ei, w) -> sp.csr_matrix:
    return sp.csr_matrix((np.asarray(w, np.float32), (fi, ei)), shape=g.X.shape)


class Walks:
    """recs.Graph.walk with the two steps' edges chosen: history -> buyers over `Xa`, buyers -> albums over `Xb`; degrees
    are the graph's own counts. With g.X for both it is g.walk (test_more holds it so)."""
    def __init__(self, g):
        self.g = g
        fdeg = np.asarray(g.X.sum(1)).ravel()
        self.fn = sp.diags(np.where(fdeg > 0, 1 / np.maximum(fdeg, 1) ** A, 0).astype(np.float32))

    def step2(self, Xb):
        return (self.fn @ Xb).T.tocsr()

    def run(self, H, selves, Xa, steps2: list) -> list:
        g = self.g
        out = [np.zeros((H.shape[0], g.X.shape[1]), np.float32) for _ in steps2]
        Hn = sp.diags(1 / np.maximum(np.asarray(H.sum(1)).ravel(), 1e-9)) @ H
        XaT = Xa.T.tocsr()
        for own in (True, False):
            rows = np.flatnonzero((selves >= 0) == own)
            if not len(rows):
                continue
            d = g.pop - 1 if own else g.pop
            S1 = (Hn[rows] @ sp.diags(np.where(d > 0, 1 / np.maximum(d, 1) ** A, 0).astype(np.float32)) @ XaT).toarray()
            if own:
                S1[np.arange(len(rows)), selves[rows]] = 0
            for o, PT in zip(out, steps2):
                o[rows] = (PT @ S1.T).T
        return out


def carts(g, C: pd.DataFrame, T: int) -> sp.csr_matrix:
    """Carts x graph albums: every fan's purchases before T, a gap over CART_GAP (or another fan) opening a cart."""
    E = cut(C, T).sort_values(["fan_id", "t"], kind="stable")
    f, t = E.fan_id.to_numpy(), E.t.to_numpy()
    new = np.r_[True, (f[1:] != f[:-1]) | (np.diff(t) > CART_GAP)] if len(E) else np.zeros(0, bool)
    k = np.cumsum(new) - 1
    j = g.col.get_indexer(E.album)
    m = j >= 0
    return sp.csr_matrix((np.ones(int(m.sum()), np.float32), (k[m], j[m])), shape=(int(new.sum()), len(g.ents)))


def top(score: np.ndarray, own: np.ndarray, n: int = N_SRC) -> np.ndarray:
    s = score.copy(); s[own] = 0
    s[~np.isfinite(s)] = 0
    pos = np.flatnonzero(s > 0)
    return pos if len(pos) <= n else pos[np.argpartition(-s[pos], n)[:n]]


def build(g, C: pd.DataFrame, T: int, fans: list, base: dict, U: np.ndarray, uidx: pd.Index, V: np.ndarray, vidx: pd.Index,
          temp: float = 1.0, log=lambda *a: None):
    """The new columns for every row of `base` ({fan: album ids}, the kept table's candidates) and for the rows the new
    sources add; returns (frame: fan, album, COLUMNS, `cg_new`; {fan: album ids not in base}). `U`, `V`: the candidate
    model's fan and album vectors as of T, unit length, rows named by `uidx` (fan ids) and `vidx` (album ids); `cg_new`
    is the model's score of a row (cosine over `temp`), for rows the kept lists never scored."""
    E = cut(C, T)
    pen = np.maximum(g.pop, 1) ** B
    fi, ei, tt = edges(g, C, T)
    X = g.X
    Xw = {hl: matrix(g, fi, ei, np.power(0.5, (T - tt) / (hl * DAY))) for hl in HL_RECENT}
    W = Walks(g)
    P = {"x": W.step2(X), **{hl: W.step2(Xw[hl]) for hl in HL_RECENT},
         **{d: W.step2(matrix(g, fi[tt >= T - d * DAY], ei[tt >= T - d * DAY], np.ones(int((tt >= T - d * DAY).sum())))) for d in (30, 90)}}
    K = carts(g, C, T); KT = K.T.tocsr()
    # the model's fans over the graph's, and the albums the graph's fans bought in the KNN_DAYS before T
    gu = uidx.get_indexer(g.fans); pool = np.flatnonzero(gu >= 0); Up = U[gu[pool]]
    rk = tt >= T - KNN_DAYS * DAY
    R60 = matrix(g, fi[rk], ei[rk], np.ones(int(rk.sum())))[pool].tocsr()
    pool_of = pd.Series(np.arange(len(pool)), index=g.fans[pool])
    h = E[E.fan_id.isin(fans)].sort_values(["fan_id", "t"], kind="stable")
    hist = {f: (x.album.to_numpy(), x.t.to_numpy()) for f, x in h.groupby("fan_id")}
    parts, new = [], {}
    for k in range(0, len(fans), 64):
        chunk = [f for f in fans[k:k + 64]]
        Hi, Hj, Hd, Si, Sj = [], [], [], [], []
        for i, f in enumerate(chunk):
            alb, t = hist.get(f, (np.zeros(0, np.int64), np.zeros(0)))
            j = g.col.get_indexer(alb); m = j >= 0
            Hi += [i] * int(m.sum()); Hj += list(j[m]); Hd += list(np.power(0.5, (T - t[m]) / (HL_DECAY * DAY)))
            js = g.col.get_indexer(alb[-CART_SEEDS:]); js = js[js >= 0]
            Si += [i] * len(js); Sj += list(js)
        shape = (len(chunk), len(g.ents))
        H = sp.csr_matrix((np.ones(len(Hi), np.float32), (Hi, Hj)), shape=shape)
        Hdec = sp.csr_matrix((np.asarray(Hd, np.float32), (Hi, Hj)), shape=shape)
        Hs = sp.csr_matrix((np.ones(len(Si), np.float32), (Si, Sj)), shape=shape)
        selves = g.row.get_indexer(chunk)
        wd, = W.run(Hdec, selves, X, [P["x"]])
        n30, n90 = W.run(H, selves, X, [P[30], P[90]])
        wr = {hl: W.run(H, selves, Xw[hl], [P[hl]])[0] / pen for hl in HL_RECENT}
        ca = np.asarray(((Hs @ KT) @ K).todense(), np.float32) / pen
        ui = uidx.get_indexer(chunk); kn = np.zeros(shape, np.float32)
        for i, f in enumerate(chunk):
            if ui[i] < 0 or not len(pool):
                continue
            s = Up @ U[ui[i]]
            if f in pool_of.index:
                s[pool_of[f]] = -np.inf                     # never the fan themself
            nb = np.argpartition(-s, min(KNN_K, len(s) - 1))[:KNN_K]
            nb = nb[np.isfinite(s[nb])]
            kn[i] = R60[nb].T @ s[nb]
        score = {"wdecay": wd / pen, "wr180": wr[180], "wr365": wr[365], "knn": kn, "cart": ca}
        for i, f in enumerate(chunk):
            alb, _ = hist.get(f, (np.zeros(0, np.int64), None))
            if not len(alb):
                continue
            own = g.col.get_indexer(alb); own = own[own >= 0]
            tops = {s: top(score[s][i], own) for s in SOURCES}
            b = g.col.get_indexer(np.asarray(base.get(f, []), np.int64)); b = b[b >= 0]
            cols = np.unique(np.concatenate([b, *tops.values()]))
            added = np.setdiff1d(cols, b)
            if len(added):
                new[f] = g.ents[added]
            F = pd.DataFrame({"fan": f, "album": g.ents[cols], **{s: score[s][i][cols] for s in SCORES},
                              **{f"src_{s}": np.isin(cols, tops[s]).astype(np.int8) for s in SOURCES},
                              "nbr30": n30[i][cols], "nbr90": n90[i][cols]})
            parts.append(F)
        log(f"more {pd.Timestamp(T, unit='ms').date()}: {min(k + 64, len(fans))}/{len(fans)} fans")
    M = pd.concat(parts, ignore_index=True) if parts else pd.DataFrame(columns=["fan", "album", *SCORES, *FLAGS, *NBR])
    M = xsim(M, hist, V, vidx)
    uf, va = uidx.get_indexer(M.fan), vidx.get_indexer(M.album)
    ok = (uf >= 0) & (va >= 0)
    M["cg_new"] = np.where(ok, np.einsum("nd,nd->n", U[np.maximum(uf, 0)], V[np.maximum(va, 0)]) / temp, np.nan).astype(np.float32)
    for c in COLUMNS:
        M[c] = M[c].astype(np.int8 if c in FLAGS else np.float32)
    return M, new


def xsim(M: pd.DataFrame, hist: dict, V: np.ndarray, vidx: pd.Index) -> pd.DataFrame:
    """Each row's album against the fan's purchases before T by the model's album vectors (`hist`: {fan: (albums, times)}
    oldest first, already cut): the max and mean cosine over the newest XSIM_NEW and over all. NaN where the album, or every
    purchase, has no vector."""
    out = {c: np.full(len(M), np.nan, np.float32) for c in XSIM}
    for f, idx in M.groupby("fan", sort=False).indices.items():
        alb, _ = hist.get(f, (np.zeros(0, np.int64), None))
        hv = vidx.get_indexer(alb); hv = hv[hv >= 0]
        cv = vidx.get_indexer(M.album.to_numpy()[idx]); ok = cv >= 0
        if not len(hv) or not ok.any():
            continue
        S = V[cv[ok]] @ V[hv].T                           # rows x purchases, oldest purchase first
        at = idx[ok]
        out["xs_max"][at], out["xs_mean"][at] = S.max(1), S.mean(1)
        out["xs_max10"][at], out["xs_mean10"][at] = S[:, -XSIM_NEW:].max(1), S[:, -XSIM_NEW:].mean(1)
    return M.assign(**out)
