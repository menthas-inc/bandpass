"""EASE^R for one lambda, dual form by a Cholesky inverse instead of an eigendecomposition: same scores as lib's EASE
(degree-2 core, dropped rows) at about a quarter of the memory and time, so the 36k-fan graph fits the heavy slot.

    (X'X + lam I)^-1 = (I - X' M X) / lam,  M = (X X' + lam I)^-1  (Woodbury; X = core columns, fans with an edge)
    lam * diag(P)_i = 1 - x_i' M x_i;  lam * h P = h - ((h X') M) X;  score = h - (lam h P) / (lam diag P)

Self-check against lib.baselines.EASE on a random graph: ml/bin/py research/r3/fix-012/easec.py
"""
import faulthandler, resource, sys, time
import numpy as np
import scipy.sparse as sp
from scipy.linalg import lapack
faulthandler.enable()
_t0 = time.time()
def _log(*a):
    print(f"[easec {time.time() - _t0:5.0f}s maxrss {resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 2**20:.1f} GB]", *a, file=sys.stderr, flush=True)


class EASEc:
    def __init__(self, G, lam, drop_rows=(), min_deg=2, chunk=2048):
        keep = np.ones(G.X.shape[0], bool); keep[list(drop_rows)] = False
        Xk = G.X[keep]
        self.core = np.flatnonzero(np.asarray(Xk.sum(0)).ravel() >= min_deg)
        Xc = Xk[:, self.core].tocsr(); Xc = Xc[np.asarray(Xc.sum(1)).ravel() > 0].astype(np.float32)
        n = Xc.shape[0]
        assert n < Xc.shape[1], "dual form needs fewer fans than core entities"
        _log("fans", n, "core", Xc.shape[1], "nnz", Xc.nnz)
        K = np.empty((n, n), np.float32, order="F")
        for i in range(0, n, chunk):
            K[i:i + chunk] = (Xc[i:i + chunk] @ Xc.T).toarray()
        K[np.diag_indices(n)] += lam
        _log("gram built")
        L, info = lapack.spotrf(K, lower=1, overwrite_a=1); assert info == 0, info
        assert np.shares_memory(L, K), "spotrf copied K"
        _log("cholesky done")
        M, info = lapack.spotri(L, lower=1, overwrite_c=1); assert info == 0, info
        assert np.shares_memory(M, K), "spotri copied K"
        _log("inverse done")
        for i in range(0, n, chunk):  # lower triangle -> full, strip by strip
            M[i:i + chunk, i + chunk:] = M[i + chunk:, i:i + chunk].T
            blk = M[i:i + chunk, i:i + chunk]
            M[i:i + chunk, i:i + chunk] = np.tril(blk) + np.tril(blk, -1).T
        # M is symmetric and Fortran-ordered: its transpose is the same matrix, C-contiguous, so sparse @ M and the
        # scoring matmul never copy 4.8 GB (the copies OOM-killed the 34.5k-fan run)
        M = M.T
        assert M.flags.c_contiguous
        self.M, self.Xc, self.n = M, Xc, len(G.ents)
        XT = Xc.T.tocsr()
        _log("symmetrised")
        self.den = np.concatenate([1 - np.asarray(XT[i:i + chunk].multiply(XT[i:i + chunk] @ M).sum(1)).ravel()
                                   for i in range(0, XT.shape[0], chunk)]).astype(np.float32)
        _log("diagonal done")

    def scores(self, H):
        x = H[:, self.core].astype(np.float32)
        u = np.asarray((self.Xc @ x.T).T.todense()) @ self.M          # (h X') M
        num = x.toarray() - np.asarray(self.Xc.T @ u.T).T             # lam h P
        s = x.toarray() - num / self.den
        s = s - s.min(1, keepdims=True) + 1e-6
        out = np.zeros((H.shape[0], self.n), np.float32); out[:, self.core] = s
        return out


if __name__ == "__main__":
    import sys, types
    sys.path.insert(0, "/work")
    from lib import baselines as bl
    rng = np.random.default_rng(0)
    X = sp.random(300, 900, density=0.03, random_state=1, format="csr"); X.data[:] = 1
    G = types.SimpleNamespace(X=X, ents=list(range(900)))
    H = X[:20]
    a = bl.EASE(G, drop_rows=range(20)).scores(H, 50.0)
    b = EASEc(G, 50.0, drop_rows=range(20)).scores(H)
    m = a > 0
    assert (m == (b > 0)).all()
    ra, rb = np.argsort(-a, 1)[:, :100], np.argsort(-b, 1)[:, :100]
    agree = np.mean([len(set(x) & set(y)) / 100 for x, y in zip(ra, rb)])
    print("max |d| on scored", float(np.abs(a - b)[m].max()), "top-100 overlap", agree)
    assert np.abs(a - b)[m].max() < 1e-3 and agree > 0.99
    print("EASEc OK")
