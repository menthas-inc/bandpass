import sys; sys.path.insert(0,"/work"); sys.path.insert(0,"/work/research/r2/pop-ship/r2b")
import numpy as np, scipy.sparse as sp
from lib import baselines as bl
import importlib.util
spec = importlib.util.spec_from_file_location("h", "/work/research/r2/pop-ship/r2b/holdout.py")
# check ease_scores against bl.EASE.scores on a toy graph without running the script
src = open("/work/research/r2/pop-ship/r2b/holdout.py").read()
ns = {"np": np}; exec(src[src.index("def ease_scores"):src.index("def order_rank")], ns)
class G: pass
g = G(); rng = np.random.default_rng(0); g.X = sp.csr_matrix((rng.random((40, 60)) < 0.15).astype(float)); g.ents = list(range(60))
E = bl.EASE(g); H = sp.csr_matrix((rng.random((5, 60)) < 0.2).astype(float))
a = E.scores(H, 3.0); b = ns["ease_scores"](E, H, 3.0)
assert np.allclose(a, b, atol=1e-5), np.abs(a-b).max(); print("ease_scores matches bl.EASE.scores", E.dual)
