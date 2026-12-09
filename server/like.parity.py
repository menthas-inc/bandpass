"""Writes server/like.parity.json: a small dated purchase table and the research engine's e_rrf order on it, computed with
ml/research/v2-models/train/likearms.py's own functions (`arms`), for server/like.test.mjs to match.

    uv run --no-project --with numpy --with scipy --with pandas python server/like.parity.py [LIKEARMS_DIR]

30 fans, 40 albums, days as the index keeps them (times passed to the research in ms, so its 72 h cart is 3 days here).
Album row i is the index's entity i + 1; fan row j is fan j + 1; one empty fan row last is the asking fan (the server has none).
"""
import json, os, sys, types
import numpy as np, scipy.sparse as sp

here = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, sys.argv[1] if len(sys.argv) > 1 else os.path.join(here, "..", "ml", "research", "v2-models", "train"))
import likearms as L  # noqa: E402

FANS, ALBUMS, B, SEED = 30, 40, 20_000, 0
rng = np.random.default_rng(27)
buys = {}
for f in range(FANS):
    for _ in range(rng.integers(2, 4)):                        # two or three carts a fan
        day = int(B - rng.integers(1, 700))
        for a in rng.choice(ALBUMS, rng.integers(1, 4), replace=False):
            d = day - int(rng.integers(0, 3)); buys[(f, int(a))] = min(buys.get((f, int(a)), d), d)   # its earliest, as the index keeps
for f in range(8):                                             # the seed's eight buyers, each in a cart of their own
    buys[(f, SEED)] = B - 30 - 40 * f
    buys[(f, 1 + f % 3)] = B - 30 - 40 * f + 2                 # in the seed's cart
    buys[(f, 4 + f % 3)] = B - 30 - 40 * f + 30                # a month after it
rows = sorted(buys.items())
f_ = np.array([k[0] for k, _ in rows]); a_ = np.array([k[1] for k, _ in rows]); t_ = np.array([v for _, v in rows], np.float64) * L.DAY
shape = (FANS + 1, ALBUMS)
X = sp.csr_matrix((np.ones(len(rows)), (f_, a_)), shape=shape)
Xt = sp.csr_matrix((t_, (f_, a_)), shape=shape)
n = Xt
order = np.lexsort((n.data, np.repeat(np.arange(n.shape[0]), np.diff(n.indptr))))
g = types.SimpleNamespace(T=B * L.DAY, X=X, Xt=Xt, XT=X.T.tocsr(), XTt=Xt.T.tocsr(), fan_ids=np.arange(FANS + 1),
                          Xs=sp.csr_matrix((n.data[order], n.indices[order], n.indptr), shape=shape))
g.gpop = np.asarray(X.sum(0)).ravel()
g.pw = {b: np.maximum(g.gpop, 1) ** b for b in set(L.BETAS) | {L.BETA0}}
A = L.arms(g, FANS, SEED, banned=np.array([SEED]))


def ranked(s):
    nz = np.flatnonzero(s > 0)
    return nz[np.lexsort((nz, -s[nz]))]


top = ranked(A["e_rrf"])
out = {"built_day": B, "seed": SEED + 1, "buys": [[a + 1, f + 1, int(v)] for (f, a), v in rows],
       "e_rrf": [[int(e) + 1, float(A["e_rrf"][e])] for e in top[:10]],
       "walk": [int(e) + 1 for e in ranked(A["server_recent"])[:10]]}
json.dump(out, open(os.path.join(here, "like.parity.json"), "w"), separators=(",", ":"))
print("e_rrf", out["e_rrf"]); print("walk ", out["walk"])
print("cart ", [int(e) + 1 for e in ranked(A["cart"])[:10]]); print("step2", [int(e) + 1 for e in ranked(A["step2"])[:10]])
