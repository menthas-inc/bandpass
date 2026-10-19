"""EASE (lambda 1000) on a dumped RH-family graph and its cases (score.py with DUMP=1), without loading the world: the
3 GB container holds the packed Gram matrix (easep.py).   (heavy) python research/r3/fix-012/ease_run.py rh|rhc|rhfull"""
import pickle, sys, time
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r3/fix-012")
import pandas as pd
from lib import evalkit as ek
from easep import EASEp
from easec import EASEc
mode = sys.argv[1]; D = "/work/research/r3/fix-012/out/"
# addendum 2 A3: lambda as the third argument (default 1000 keeps the stored file names)
LAM = float(sys.argv[3]) if len(sys.argv) > 3 else 1000.0; TAG = "" if LAM == 1000 else str(int(LAM))
G, cs = pickle.load(open(D + f"{mode}_Gcs.pkl", "rb"))
# dense (heavy slot): easec; packed (3 GB) is exact too but 10x slower under this load (189 s vs 19 s at n = 3,000)
drop = [c.self_row for c in cs if c.self_row >= 0]
E = EASEc(G, LAM, drop_rows=drop) if "dense" in sys.argv else EASEp(G, LAM, drop_rows=drop, block=128)
H = G.hist([c.history for c in cs]); rows = []
for k in range(0, len(cs), 50):
    rows.append(ek.evaluate(G, cs[k:k + 50], E.scores(H[k:k + 50]), f"ease{int(LAM)}"))
    if k % 1000 == 0:
        print(time.strftime("%X"), mode, k, flush=True)
pd.concat(rows).to_parquet(D + f"{mode}_ease{TAG}.parquet"); print("done", flush=True)
