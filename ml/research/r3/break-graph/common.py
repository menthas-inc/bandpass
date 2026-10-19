"""Shared loading for break-graph: the slim world, strata on the 5,000 holdout, the album fold."""
import csv, pickle, sqlite3, sys
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r2/pop-ship"); sys.path.insert(0, "/work/research/r2/pop-ship/r2b")
import numpy as np, pandas as pd
from lib import evalkit as ek
PIN = "/work/data/snapshots/crawl-20261018T183556.db"
D = "/work/research/r3/break-graph/"
R0D = "/work/research/r0/replay/out/"


def world():
    W = pickle.load(open(D + "Ws.pkl", "rb"))
    W.edges["key"] = W.edges.key.astype(str)
    return W


def strata(W):
    """fan -> [(stratum, pi)] for fans with an exact page: uniform (5,000 holdout), R0, ooe, offw."""
    con = sqlite3.connect(f"file:{PIN}?mode=ro", uri=True)
    rd = lambda p, k: {int(r[k]): float(r["pi"]) for r in csv.DictReader(open(p))}
    S = {"uniform": rd("/work/data/holdout/holdout-2026-10-18-5000.csv", "fan_id"),
         "R0": {int(f): 0.2 for (f,) in con.execute("select json_extract(r.params,'$.fan_id') from responses r join jobs j on j.response_id = r.id where j.requester = 'round0-pages100' and r.outcome = 'ok' and r.endpoint = 'collection_items'")},
         "ooe": rd(R0D + "ego-out-design.csv", "fan_id"), "offw": rd(R0D + "offworld-design.csv", "fan_id")}
    out = {}
    for s, d in S.items():
        for f, pi in d.items():
            if f in W.pages100 and f != W.person:
                out.setdefault(f, []).append((s, pi))
    return out


def requesters():
    """fan -> set of requesters that fetched a collection page for them."""
    con = sqlite3.connect(f"file:{PIN}?mode=ro", uri=True)
    out = {}
    for f, r in con.execute("select json_extract(r.params,'$.fan_id'), j.requester from responses r join jobs j on j.response_id = r.id where r.endpoint = 'collection_items' and r.outcome = 'ok'"):
        out.setdefault(int(f), set()).add(r)
    return out
