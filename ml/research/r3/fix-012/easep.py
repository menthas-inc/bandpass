"""EASE^R (one lambda, dual) in packed storage: the n x n fan Gram matrix kept as its lower triangle only (n(n+1)/2
floats, 1.85 GB at 30k fans), factorised and inverted in place (LAPACK spptrf / spptri). Same maths as easec.py; it
exists because the dense 3.7 GB form was the docker VM's OOM victim three times. Runs in a 3 GB container.

    M = (X X' + lam I)^-1 (packed);  lam diag(P)_i = 1 - x_i' M x_i;  lam h P = h - ((h X') M) X
Row blocks of M are gathered from the packed array on the fly.   Self-check: ml/bin/py research/r3/fix-012/easep.py
"""
import resource, sys, time
import numpy as np
import scipy.sparse as sp
from scipy.linalg import lapack
_t0 = time.time()
_log = lambda *a: print(f"[easep {time.time() - _t0:5.0f}s maxrss {resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 2**20:.1f} GB]", *a, file=sys.stderr, flush=True)


class EASEp:
    def __init__(self, G, lam, drop_rows=(), min_deg=2, block=256):
        keep = np.ones(G.X.shape[0], bool); keep[list(drop_rows)] = False
        Xk = G.X[keep]
        self.core = np.flatnonzero(np.asarray(Xk.sum(0)).ravel() >= min_deg)
        Xc = Xk[:, self.core].tocsr(); Xc = Xc[np.asarray(Xc.sum(1)).ravel() > 0].astype(np.float32)
        n = self.N = Xc.shape[0]; self.block = block
        assert n < Xc.shape[1]
        j = np.arange(n, dtype=np.int64)
        self.cstart = j * n - j * (j - 1) // 2          # start of packed lower column j (column-major)
        AP = np.empty(n * (n + 1) // 2, np.float32)
        XcT = Xc.T.tocsc()
        _log("fans", n, "core", Xc.shape[1], "packed GB", AP.nbytes / 2**30)
        for j0 in range(0, n, block):                      # columns j0..j1 of the lower triangle
            j1 = min(n, j0 + block)
            B = (Xc[j0:] @ XcT[:, j0:j1]).toarray()         # rows j0.., columns j0..j1
            for c in range(j0, j1):
                AP[self.cstart[c]:self.cstart[c] + n - c] = B[c - j0:, c - j0]
            del B
        AP[self.cstart] += lam                              # the diagonal is each column's first entry
        _log("gram built")
        AP, info = lapack.spptrf(n, AP, lower=1, overwrite_ap=1); assert info == 0, info
        _log("cholesky done")
        AP, info = lapack.spptri(n, AP, lower=1, overwrite_ap=1); assert info == 0, info
        _log("inverse done")
        self.AP, self.Xc, self.n = AP, Xc, len(G.ents)
        # lam diag(P)_i = 1 - sum_f X[f,i] (M X)[f,i], by row blocks of M
        XT = Xc.T.tocsr()
        den = np.zeros(Xc.shape[1], np.float64)
        for r0 in range(0, n, block):
            r1 = min(n, r0 + block)
            Mb = self.rows(r0, r1)                          # (r1-r0) x n
            Y = np.asarray(XT @ Mb.T)                       # items x (r1-r0): (X' M)[:, block]
            den += np.asarray(XT[:, r0:r1].multiply(Y).sum(1)).ravel()
            del Mb, Y
        self.den = (1 - den).astype(np.float32)
        _log("diagonal done")

    def rows(self, r0, r1):
        """Rows r0..r1 of the symmetric M, gathered from the packed lower triangle."""
        J = np.arange(self.N, dtype=np.int64)[None, :]
        R = np.arange(r0, r1, dtype=np.int64)[:, None]
        idx = np.where(J <= R, self.cstart[J] + R - J, self.cstart[R] + J - R)
        return self.AP[idx]

    def mult(self, V):
        """M @ V for a dense n x k V, one pass over M by row blocks."""
        out = np.empty_like(V)
        for r0 in range(0, self.N, self.block):
            r1 = min(self.N, r0 + self.block)
            out[r0:r1] = self.rows(r0, r1) @ V
        return out

    def scores(self, H):
        x = H[:, self.core].astype(np.float32)
        U = self.mult(np.asarray((self.Xc @ x.T).todense(), np.float32)).T    # (h X') M, cases x n
        xd = x.toarray()
        num = xd - np.asarray(self.Xc.T @ U.T).T
        s = xd - num / self.den
        s = s - s.min(1, keepdims=True) + 1e-6
        out = np.zeros((H.shape[0], self.n), np.float32); out[:, self.core] = s
        return out


if __name__ == "__main__":
    import types
    sys.path.insert(0, "/work/research/r3/fix-012")
    from easec import EASEc
    X = sp.random(300, 900, density=0.03, random_state=1, format="csr"); X.data[:] = 1
    G = types.SimpleNamespace(X=X, ents=list(range(900)))
    H = X[:20]
    a = EASEc(G, 50.0, drop_rows=range(20)).scores(H)
    b = EASEp(G, 50.0, drop_rows=range(20), block=64).scores(H)
    m = a > 0
    assert (m == (b > 0)).all()
    d = float(np.abs(a - b)[m].max()); print("max |d|", d)
    assert d < 1e-4
    print("EASEp OK")
