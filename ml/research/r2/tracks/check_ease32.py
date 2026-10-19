"""Self-check: tracks.Ease32 (float32, cached diag) ranks like baselines.EASE on a random graph, both dual and primal."""
import sys, types
sys.path.insert(0, "/work")
import numpy as np, scipy.sparse as sp
from lib import baselines as bl
sys.argv = ["x", "none"]
src = open("/work/research/r2/tracks/tracks.py").read()
ns = {}
exec(src[src.index("class Ease32"):src.index("def _pop")], {"bl": bl, "np": np}, ns)
rng = np.random.default_rng(0)
for nf, ne in ((60, 200), (300, 80)):
    X = sp.csr_matrix((rng.random((nf, ne)) < 0.08).astype(float))
    G = types.SimpleNamespace(X=X, ents=list(range(ne)))
    H = X[:5]
    for lam in (50, 200):
        a = bl.EASE(G, drop_rows=range(5)).scores(H, lam)
        b = ns["Ease32"](G, drop_rows=range(5)).scores(H, lam)
        assert np.allclose(a, b, atol=1e-3), (nf, ne, lam, np.abs(a - b).max())
        assert all((np.argsort(-a[i])[:20] == np.argsort(-b[i])[:20]).mean() > 0.9 for i in range(5))
print("Ease32 matches baselines.EASE")
