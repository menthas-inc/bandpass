"""Load the round-3 pin once (heavy slot), pickle it, print the facts the prereg needs. 0 calls.
    ml/bin/py --heavy research/r3/embed/world.py
"""
import os, pickle, sys, time
sys.path.insert(0, "/work")
import numpy as np, pandas as pd, scipy.sparse as sp
from lib import evalkit as ek
PIN = os.environ.get("BP_PIN", "/work/data/snapshots/crawl-20261018T183556.db")
OUT = "/work/research/r3/embed/out/W.pkl"
t0 = time.time()
if not os.path.exists(OUT):
    W = ek.load_world(PIN); pickle.dump(W, open(OUT, "wb"), protocol=5)
W = pickle.load(open(OUT, "rb"))
e = W.edges
print(f"[{time.time()-t0:.0f}s] edges", len(e), e.src.value_counts().to_dict(), "pages100 fans", len(W.pages100))
crawled = set(e.fan[e.src != "list"].unique())
NOW = int(e.t.max()) + 1
adm = ek.admissible(W, NOW)
print("crawled fans", len(crawled), "admissible (on a list of the person's items)", len(adm))
to = ek.unit_of(W, "album")
L = e[(e.src == "list") & e.fan.isin(crawled)]
print("list edges of crawled fans", len(L), "of which person's items", L.key.isin(set(W.owned)).sum())
