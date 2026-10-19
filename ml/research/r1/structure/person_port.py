"""The shipped 012 ranker (lib/port012, fixed) on the person's album origins, strict: the shipped hyperparameters
(l2 0.01, 120 steps) and the fan task's best (l2 1, 120 steps). Rows pair with run.py's person rows."""
import sys; sys.path.insert(0, "/work")
import pandas as pd
from lib import evalkit as ek
from lib.port012 import Port012
W = ek.load_world("data/snapshots/crawl-20261017T184704.db")
rows = []
for G, c in ek.person_cases(W, "album", strict=True):
    m = Port012(W, G, W.follows)
    for l2, st in ((0.01, 120), (1.0, 120)):
        rows.append(ek.evaluate(G, [c], m.fit(l2, st).scores([c]), f"012|l2={l2:g},steps={st}"))
    print(pd.Timestamp(c.origin, unit="ms").date(), "done", flush=True)
pd.concat(rows).assign(unit="album", task="person").to_parquet("research/r1/structure/out_s_T1/port_person_album.parquet")
