import numpy as np, scipy.sparse as sp
import sys; sys.path.insert(0, '/work')
from lib import evalkit as ek

def pop2(G, w=30, g=0.5, wt=None):
    X = G.X if wt is None else sp.diags(wt) @ G.X
    pall = np.asarray(X.sum(0)).ravel()
    Tm = G.Tm.tocoo(); m = Tm.data >= G.T - w * ek.DAY
    rw = np.ones(m.sum()) if wt is None else wt[Tm.row[m]]
    pw = np.bincount(Tm.col[m], weights=rw, minlength=len(G.ents))
    med = np.median(pall[pall > 0]) if (pall > 0).any() else 1
    return (np.log1p(pw) + g * np.log1p(pall / med)).astype(np.float32)[None, :]


def ease32(G, H, lam=3000.0, min_deg=2):
    """bl.EASE (dual form, no dropped rows) in float32: the same scores, half the memory (the shared box OOM-killed the
    float64 one on the 2026 carts). Asserted against bl.EASE on a small cart in check_ease32."""
    import torch
    deg = np.asarray(G.X.sum(0)).ravel()
    core = np.flatnonzero(deg >= min_deg)
    Xc = G.X[:, core].tocsr(); Xc = Xc[np.asarray(Xc.sum(1)).ravel() > 0].astype(np.float32)
    dual = Xc.shape[0] < Xc.shape[1]
    K = (Xc @ Xc.T) if dual else (Xc.T @ Xc)
    s, Q = torch.linalg.eigh(torch.from_numpy(K.toarray().astype(np.float64)))
    s = s.numpy().clip(min=0).astype(np.float32); Q = Q.numpy().astype(np.float32); del K
    V = np.asarray(Xc.T @ Q, dtype=np.float32) if dual else Q
    del Q
    x = H[:, core].toarray().astype(np.float32)
    if dual:
        d = 1 / (lam + s); num = x - ((x @ V) * d) @ V.T; den = 1 - (V ** 2) @ d
    else:
        d = 1 / (s + lam); num = ((x @ V) * d) @ V.T; den = (V ** 2) @ d
    sc = x - num / den; sc = sc - sc.min(1, keepdims=True) + 1e-6
    out = np.zeros((H.shape[0], len(G.ents)), np.float32); out[:, core] = sc
    return out


class LowEASE:
    """bl.EASE's dual form without materialising V = Xc' Q (core x fans, 3+ GB on the fan holdout's graph): float32
    eigh, den computed in entity chunks, scores through Xc. Same interface as bl.EASE; checked in check_lowease.py."""

    def __init__(self, G, drop_rows=(), min_deg: int = 2, chunk: int = 2000, lam: float = 3000.0):
        import torch
        keep = np.ones(G.X.shape[0], bool); keep[list(drop_rows)] = False
        Xk = G.X[keep]
        self.core = np.flatnonzero(np.asarray(Xk.sum(0)).ravel() >= min_deg)
        Xc = Xk[:, self.core].tocsr(); Xc = Xc[np.asarray(Xc.sum(1)).ravel() > 0].astype(np.float32)
        assert Xc.shape[0] < Xc.shape[1], "LowEASE is the dual form only; use bl.EASE"
        s, Q = torch.linalg.eigh(torch.from_numpy((Xc @ Xc.T).toarray()))
        self.s, self.Q, self.Xc, self.n = s.numpy().clip(min=0), Q.numpy(), Xc, len(G.ents)
        XcT = Xc.T.tocsr()
        self.lam, d = lam, (1 / (lam + self.s)).astype(np.float32)
        self.den = 1 - np.concatenate([(np.asarray(XcT[i:i + chunk] @ self.Q) ** 2) @ d for i in range(0, XcT.shape[0], chunk)])

    def scores(self, H, lam: float):
        assert lam == self.lam, "den is computed for one lambda at init"
        d = (1 / (lam + self.s)).astype(np.float32)
        x = H[:, self.core].toarray().astype(np.float32)
        xV = np.asarray((self.Xc @ x.T).T) @ self.Q                   # x V = (x Xc') Q
        num = x - np.asarray(self.Xc.T @ (self.Q @ (xV * d).T)).T       # x - ((xV) d) V'
        sc = x - num / self.den; sc = sc - sc.min(1, keepdims=True) + 1e-6
        out = np.zeros((H.shape[0], self.n), np.float32); out[:, self.core] = sc
        return out
