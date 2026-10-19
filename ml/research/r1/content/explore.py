"""How much of each task's album targets is cold at T, and which cold candidate sets could reach them."""
import sys, pickle
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from lib import evalkit as ek
OUT = "/work/research/r1/content/out"
W = pickle.load(open(f"{OUT}/world.pkl", "rb"))
src = pd.read_parquet(f"{OUT}/page_sources.parquet")
r0 = set(src[src.requester == "round0-pages100"].fan.astype(int))
rep = set(src[src.requester == "r0-replay"].fan.astype(int))
to = ek.unit_of(W, "album")
E = W.edges.copy(); E["ent"] = E.key.map(lambda k: to(k))
band = W.meta.band.to_dict()
for name, T in (("T1", ek.ms("2026-07-01")), ("T2", ek.ms("2026-04-01")), ("T3", ek.ms("2026-01-01"))):
    G = ek.as_of(W, T, "album")
    cases = [c for c in ek.fan_cases(W, G, T) if c.fan in r0]
    adm = set(G.fans)
    pre = E[E.t < T]
    out_pre = set(pre.ent[~pre.fan.isin(adm) & (pre.src != "list")])     # known before T only through out-of-graph pages
    first = E[E.src != "list"].groupby("ent").t.min()
    gb = {band.get(e, e) for e in G.ents}
    tot = cold = cold_out = cold_newwin = cold_bandG = cold_ownband = 0
    for c in cases:
        hb = {G.attrs.band.get(h, "") for h in c.history}
        for t in c.targets:
            tot += 1
            if t in G.ent_index: continue
            cold += 1
            cold_out += t in out_pre
            cold_newwin += first.get(t, 0) >= T
            cold_bandG += band.get(t, "?") in gb
            cold_ownband += band.get(t, "?") in hb
    newwin = ((first >= T) & (first < T + ek.HORIZON)).sum()
    print(f"{name}: {len(cases)} r0 val cases, {tot} targets, cold {cold/tot:.1%}; of cold: known pre-T out of graph {cold_out/max(cold,1):.1%}, "
          f"first seen at/after T {cold_newwin/max(cold,1):.1%}, band in G {cold_bandG/max(cold,1):.1%}, band in fan's history {cold_ownband/max(cold,1):.1%}; "
          f"|out_pre - G| {len(out_pre - set(G.ents))}, |first in window| {newwin}, |G| {len(G.ents)}")
# the person
for G, c in ek.person_cases(W, "album"):
    cold = [t for t in c.targets if t not in G.ent_index]
    print(pd.Timestamp(c.origin, unit="ms").date(), c.tag, len(c.targets), "targets, cold", len(cold), "own band among cold", sum(band.get(t, "?") in {band.get(h, "") for h in c.history} for t in cold))
