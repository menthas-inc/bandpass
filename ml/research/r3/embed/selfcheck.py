"""Self-check of models.py on a toy: iALS block solve = dense closed form; EASEChol = lib EASE; k-core is a k-core."""
import sys; sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r3/embed")
import numpy as np, scipy.sparse as sp, torch, types
import models as M
from lib import baselines as bl
rng = np.random.default_rng(0)
X = sp.csr_matrix((rng.random((300, 120)) < 0.08).astype(np.float32))
V = torch.randn(120, 8)
U = M._solve_side(X, V, 0.1, 0.01, 1.0, budget=500)
for u in (0, 7, 299):
    Xd = X.toarray()[u]; n = Xd.sum()
    A = V.numpy().T @ np.diag(Xd) @ V.numpy() + 0.1 * V.numpy().T @ V.numpy() + 0.01 * (n + 0.1 * 120) * np.eye(8)
    w = np.linalg.solve(A, V.numpy().T @ Xd) if n else np.zeros(8)
    assert np.allclose(U[u].numpy(), w, atol=1e-4), (u, U[u], w)
Ucg = M._cg_side(X, V, torch.zeros(300, 8), 0.1, 0.01, 1.0, steps=30, chunk=100)
assert np.allclose(Ucg.numpy(), U.numpy(), atol=1e-3), np.abs(Ucg - U).max()
G = types.SimpleNamespace(X=X, ents=list(range(120)))
H = X[:5]
a = bl.EASE(G, drop_rows=[0, 1, 2, 3, 4]).scores(H, 50.0)
e = M.EASEChol(X, drop_rows=[0, 1, 2, 3, 4]); e.set_lam(50.0); b = e.scores(H)
assert np.allclose(np.argsort(-a, 1)[:, :20], np.argsort(-b, 1)[:, :20]) and np.allclose(a - a.min(1, keepdims=True), b - b.min(1, keepdims=True), atol=1e-3), np.abs(a - b).max()
ci, ri = M.core_items(X, 5)
Xs = X[ri][:, ci]
assert (np.asarray(Xs.sum(0)).ravel() >= 5).all() and (np.asarray(Xs.sum(1)).ravel() >= 5).all()
Uf, Vf = M.ials(X, d=8, alpha0=0.1, lam=0.01, epochs=3)
Uf2, _ = M.ials(X, d=8, alpha0=0.1, lam=0.01, epochs=3, cg=0)
Ug, Vg = M.lightgcn(X, d=8, epochs=2, batch=256)
sc = M.gfcf(X, H, k=10)(H)
assert sc.shape == (5, 120)
print("models self-check ok")
