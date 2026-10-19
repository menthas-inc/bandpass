"""A5.7 as runnable: fix-012's fixed, served 012 (score.fit012, imported read-only: Port012 trained on train-bucket fans
outside every design stratum) scored on THIS folder's split and cases, so it pairs with the fusion on identical targets.
fix-012's own rows could not be paired: its RH/RHC seeds differ (12 RH fans with identical targets). 0 calls.
    ml/bin/py research/r3/embed/rev/run012.py rh|rhc  -> rev/out/<mode>_012f.parquet"""
import pickle, sys, time
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r3/fix-012")
import pandas as pd
from lib import evalkit as ek
import score
mode = sys.argv[1]; O = "/work/research/r3/embed/out/"
W = pickle.load(open(O + "W.pkl", "rb"))
S = pickle.load(open(O + f"split_{mode}.pkl", "rb")); G, cs, ST = S["G"], S["cases"], S["strata"]; del S
m = score.fit012(W, G, set(ST)); print("012f w", dict(zip(m.names, m.w.round(3))), "train cases", len(m.train_rows), flush=True)
m.train_rows = None
rows, pools = [], {}
for k in range(0, len(cs), 50):
    pools.clear(); rows.append(ek.evaluate(G, cs[k:k + 50], m.scores(cs[k:k + 50], pools), "012f"))
    if k % 1000 == 0:
        print(time.strftime("%X"), k, flush=True)
pd.concat(rows).to_parquet(f"/work/research/r3/embed/rev/out/{mode}_012f.parquet"); print("done", flush=True)
