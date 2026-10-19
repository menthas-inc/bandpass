"""The baselines every round must beat (r0-testbed), as evalkit rankers: scores(G, H, selves) -> cases x entities.

    popularity(G, H, selves, window_days=None)   in-sample fans before T (optionally only the last window)
    rp3beta(G, H, selves, alpha, beta)           Christoffel et al. 2015 / Paudel et al. 2017, self removed
    EASE(G, drop_rows).scores(H, lam)            Steck 2019 on the degree>=2 core; one eigh serves every lambda
    own_items(G, H, selves)                      negative control: the history's bands and labels, no walk
    port012 (lib/port012.py)                     the shipped learned ranker (src/recommend/learned.ts)
"""
from __future__ import annotations
import numpy as np
import scipy.sparse as sp


def popularity(G, H, selves, window_days: float | None = None):
    if window_days is None:
        pop = G.pop
    else:
        Tm = G.Tm.tocoo()
        m = Tm.data >= G.T - window_days * 86_400_000
        pop = np.bincount(Tm.col[m], minlength=len(G.ents)).astype(float)
    return np.broadcast_to(pop.astype(np.float32), (H.shape[0], len(G.ents)))


def _rownorm(H):
    s = np.asarray(H.sum(1)).ravel()
    return sp.diags(np.where(s > 0, 1 / np.maximum(s, 1e-12), 0)) @ H


def rp3beta(G, H, selves, alpha: float = 1.0, beta: float = 0.5, X=None):
    """history -> its buyers (never the case's own row) -> everything they had, divided by popularity^beta. For a fan
    case every history entity has the fan among its buyers, so the step's degree is one less."""
    X = G.X if X is None else X
    selves = np.asarray(selves)
    deg = np.asarray(X.sum(0)).ravel()
    fdeg = np.asarray(X.sum(1)).ravel()
    Pui = (sp.diags(np.where(fdeg > 0, 1 / np.maximum(fdeg, 1) ** alpha, 0)) @ X).tocsr()
    XT = X.T.tocsr()
    Hn = _rownorm(H).tocsr()
    out = np.zeros((H.shape[0], X.shape[1]), np.float32)
    for own in (True, False):
        rows = np.flatnonzero((selves >= 0) == own)
        if not len(rows):
            continue
        d = deg - 1 if own else deg
        w = np.where(d > 0, 1 / np.maximum(d, 1) ** alpha, 0)
        S1 = (Hn[rows] @ sp.diags(w) @ XT).toarray()
        if own:
            S1[np.arange(len(rows)), selves[rows]] = 0
        out[rows] = (Pui.T @ S1.T).T
    pb = np.maximum(G.pop, 1) ** beta
    return out / pb


class EASE:
    """EASE^R on the entities with in-sample degree >= min_deg. drop_rows: the evaluated fans' rows, left out of the
    Gram matrix (strong generalisation, the counterpart of the walk never stepping through the case's own row).
    One eigendecomposition serves every lambda. With fewer fans than core entities it decomposes X X' instead
    (Woodbury: (X'X + lam I)^-1 = (I - V diag(1/(lam + s)) V') / lam with X X' = U diag(s) U', V = X' U): exact, and
    5,000 fans cost far less than 13,000 entities."""

    def __init__(self, G, drop_rows=(), min_deg: int = 2):
        import torch  # LAPACK eigh through torch is 3x faster than numpy's in the research image
        keep = np.ones(G.X.shape[0], bool)
        keep[list(drop_rows)] = False
        Xk = G.X[keep]
        self.core = np.flatnonzero(np.asarray(Xk.sum(0)).ravel() >= min_deg)
        Xc = Xk[:, self.core].tocsr()
        Xc = Xc[np.asarray(Xc.sum(1)).ravel() > 0].astype(np.float64)
        self.dual = Xc.shape[0] < Xc.shape[1]
        K = (Xc @ Xc.T) if self.dual else (Xc.T @ Xc)
        lam, Q = torch.linalg.eigh(torch.from_numpy(K.toarray()))
        self.s, Q = lam.numpy().clip(min=0), Q.numpy()
        self.V = np.asarray(Xc.T @ Q) if self.dual else Q
        self.n = len(G.ents)

    def scores(self, H, lam: float):
        x = H[:, self.core].toarray()
        if self.dual:
            d = 1 / (lam + self.s)
            num = x - ((x @ self.V) * d) @ self.V.T          # lam * xP
            den = 1 - (self.V ** 2) @ d                       # lam * diag(P)
        else:
            d = 1 / (self.s + lam)
            num = ((x @ self.V) * d) @ self.V.T               # xP
            den = (self.V ** 2) @ d                           # diag(P)
        s = x - num / den
        s = s - s.min(1, keepdims=True) + 1e-6   # every core entity ranked in EASE's order; the rest unranked
        out = np.zeros((H.shape[0], self.n), np.float32)
        out[:, self.core] = s
        return out


def own_items(G, H, selves):
    """Negative control: how many history entities share the candidate's band, plus its label; popularity breaks ties."""
    band = G.attrs["band"].values
    label = G.attrs["label"].values
    out = np.zeros((H.shape[0], len(G.ents)), np.float32)
    tie = np.log1p(G.pop) / (10 * np.log1p(G.pop.max() + 1))
    for i in range(H.shape[0]):
        idx = H[i].indices
        hb = {}
        for b in band[idx]:
            hb[b] = hb.get(b, 0) + 1
        hl = {}
        for l in label[idx]:
            hl[l] = hl.get(l, 0) + 1
        out[i] = np.fromiter((hb.get(b, 0) + hl.get(l, 0) for b, l in zip(band, label)), np.float32, len(band)) + tie
    return out
