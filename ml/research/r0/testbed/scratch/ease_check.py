# The dual EASE equals the primal one (Steck's closed form) on a random sparse matrix.
import sys; sys.path.insert(0, "/work")
import numpy as np, scipy.sparse as sp
from types import SimpleNamespace
from lib.baselines import EASE
rng = np.random.default_rng(0)
for m, n in ((60, 200), (300, 80)):
    X = sp.csr_matrix((rng.random((m, n)) < 0.08).astype(float))
    G = SimpleNamespace(X=X, ents=list(range(n)))
    e = EASE(G)
    H = X[:5]
    core = e.core; Xc = X[:, core].toarray()
    for lam in (0.3, 10, 1000):
        P = np.linalg.inv(Xc.T @ Xc + lam * np.eye(len(core)))
        B = -P / np.diag(P); np.fill_diagonal(B, 0)
        ref = H[:, core].toarray() @ B
        got = e.scores(H, lam)[:, core]
        got = got - got.mean(1, keepdims=True); ref = ref - ref.mean(1, keepdims=True)
        assert np.allclose(got, ref, atol=1e-6 * max(1, abs(ref).max())), (m, n, lam, abs(got - ref).max())
    print("dual" if e.dual else "primal", "matches the closed form")
