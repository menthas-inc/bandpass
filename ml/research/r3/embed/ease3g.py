"""EASE (lambda from argv) on this folder's split, in a 3 GB container: fix-012's packed EASEp (lower triangle, LAPACK
spptrf / spptri in place), imported read-only from research/r3/fix-012/easep.py. Same maths as models.EASEChol.
    ml/bin/py research/r3/embed/ease3g.py rh 1000  -> out/rh_ease1000.parquet"""
import pickle, sys, time
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r3/fix-012")
import pandas as pd
from lib import evalkit as ek
from easep import EASEp
mode, lam = sys.argv[1], float(sys.argv[2]); O = "/work/research/r3/embed/out/"
S = pickle.load(open(O + f"split_{mode}.pkl", "rb")); G, cs = S["G"], S["cases"]; G.Tm = None; del S
E = EASEp(G, lam, drop_rows=[c.self_row for c in cs if c.self_row >= 0], block=128)
H = G.hist([c.history for c in cs]); rows = []
for k in range(0, len(cs), 50):
    rows.append(ek.evaluate(G, cs[k:k + 50], E.scores(H[k:k + 50]), f"ease{int(lam)}"))
    if k % 1000 == 0:
        print(time.strftime("%X"), k, flush=True)
pd.concat(rows).to_parquet(O + f"{mode}_ease{int(lam)}.parquet"); print("done", flush=True)
