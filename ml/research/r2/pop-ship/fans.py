"""H1 and H3 on the fan task: R0 validation fans, strict, T1 to T3, album and label. The four popularity candidates and the
served 012 port (bucket-train split: validation fans never train). 0 calls.

    ml/bin/py research/r2/pop-ship/fans.py album|label T1|T2|T3"""
import os, pickle, sqlite3, sys, time
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r2/pop-ship")
import numpy as np, pandas as pd
from lib import evalkit as ek
from lib.port012 import Port012
import pops
unit, tag = sys.argv[1], sys.argv[2]
T = ek.ms({"T1": "2026-07-01", "T2": "2026-04-01", "T3": "2026-01-01"}[tag])
D = "/work/research/r2/pop-ship/out/"; os.makedirs(D, exist_ok=True)
PIN = "/work/data/snapshots/crawl-20261017T222218.db"
t0 = time.time(); log = lambda *a: print(f"[{time.time() - t0:5.0f}s]", *a, flush=True)
W = pickle.load(open("/work/research/r2/pop-ship/world.pkl", "rb"))
con = sqlite3.connect(f"file:{PIN}?mode=ro", uri=True)
R0 = {int(f) for (f,) in con.execute("select json_extract(r.params,'$.fan_id') from responses r join jobs j on j.response_id = r.id where j.requester = 'round0-pages100' and r.outcome = 'ok' and r.endpoint='collection_items'")}
G = ek.as_of(W, T, unit, strict=True)
cases = [c for c in ek.fan_cases(W, G) if c.fan in R0]
H = G.hist([c.history for c in cases]); selves = [c.self_row for c in cases]
log(unit, tag, "R0 cases", len(cases), "ents", len(G.ents))
rows = [ek.evaluate(G, cases, pops.scores(n, W, G, H, selves), n) for n in pops.NAMES]
if unit == "label":  # addendum 1: pop60m on label ids only, the universe the served labels mode ranks in
    lid = np.array([str(e).startswith("l") for e in G.ents])
    rows.append(ek.evaluate(G, cases, np.asarray(pops.scores("pop60m", W, G, H, selves)) * lid, "pop60m-l"))
log("pops done")
if "nopop012" not in sys.argv:
    rows.append(ek.evaluate(G, cases, Port012(W, G, W.follows, served=True, split="bucket").fit(0.01, 120).scores(cases, {}), "012s"))
    log("012s done")
pd.concat(rows).assign(unit=unit, T=tag).to_parquet(f"{D}fan_{unit}_{tag}.parquet")
