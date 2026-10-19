"""Critic 1 check: the person's cold targets in C(T): known from any fan's page, or only from their own buyer list (which exists because the person bought them)?"""
import sys, pickle
sys.path.insert(0, "/work")
import pandas as pd
from lib import evalkit as ek
W = pickle.load(open("/work/research/r1/content/out/world.pkl", "rb"))
to = ek.unit_of(W, "album"); BAND = W.meta.band.to_dict()
E = W.edges.copy(); E["ent"] = E.key.map(to)
page = E[E.src != "list"].groupby("ent").agg(n=("fan", "nunique"), first=("t", "min"))
ALL = sorted({to(k) for k in W.meta.index})
tot = onpage = before = 0
for G, c in ek.person_cases(W, "album"):
    if c.tag != "pre": continue
    gb = set(G.attrs.band)
    for t in c.targets:
        if t in G.ent_index or BAND.get(t, "?") not in gb: continue
        tot += 1
        if t in page.index:
            onpage += 1; before += page.loc[t, "first"] < c.origin
print(f"person pre-ship cold targets in C(T): {tot}; on some fan's page: {onpage}; on a page dated before the origin: {before}; only via their own buyer list: {tot - onpage}")
