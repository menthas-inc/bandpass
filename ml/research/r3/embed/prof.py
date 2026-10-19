import sys, time; sys.path.insert(0, "/work/research/r3/embed")
import numpy as np, scipy.sparse as sp, torch, models as M
rng = np.random.default_rng(0)
n, m, nnz = 39000, 64000, 4_200_000
pop = rng.zipf(1.3, nnz) % m
X = sp.csr_matrix((np.ones(nnz, np.float32), (rng.integers(0, n, nnz), pop)), shape=(n, m)); X.data[:] = 1
V = torch.randn(m, 128) * 0.01
import cProfile, pstats
t = time.time()
cProfile.run("U = M._cg_side(X, V, torch.zeros(n, 128), 0.03, 0.003, 1.0)", "/tmp/p")
print("user side", time.time() - t, "max deg", np.diff(X.T.tocsr().indptr).max())
pstats.Stats("/tmp/p").sort_stats("cumtime").print_stats(12)
