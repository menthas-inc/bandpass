"""Exploratory (post-hoc, after H5): how old are the cold targets a discography would reach? Release dates from the probe's
discographies, for fan T1 cold targets and the person's pre-ship cold targets whose band was probed.

usage: probe2.py <exploration snapshot>
"""
import sys, json, pickle, sqlite3
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from lib import evalkit as ek
OUT = "/work/research/r1/content/out"
W = pickle.load(open(f"{OUT}/world.pkl", "rb"))
pb = json.load(open(f"{OUT}/probe_bands.json"))
to = ek.unit_of(W, "album"); BAND = W.meta.band.to_dict()
src = pd.read_parquet(f"{OUT}/page_sources.parquet"); R0 = set(src[src.requester == "round0-pages100"].fan.astype(int))
conn = sqlite3.connect(f"file:{sys.argv[1]}?mode=ro", uri=True)
rel, disc = {}, {}
for p, b in conn.execute("select r.params, r.body from responses r join jobs j on j.response_id = r.id where j.requester='r1-content' and r.endpoint='band_details' and r.outcome='ok'"):
    p, b = json.loads(p), json.loads(b)
    ds = [(to(("a" if d["item_type"] == "album" else "t") + str(d["item_id"])), ek.ms(d["release_date"])) for d in b.get("discography", []) if d.get("release_date")]
    disc[f"b{p['band_id']}"] = ds
    for e, t in ds: rel[e] = t
def age(rows, label):
    a = pd.Series(rows, dtype=float) / ek.DAY
    if not len(a): print(label, "none"); return
    print(f"{label}: n={len(a)}; release relative to the window start (days): median {a.median():.0f}; "
          f"released in window {(a >= 0).mean():.0%}; within 90 d before {((a < 0) & (a >= -90)).mean():.0%}; within a year before {((a < -90) & (a >= -365)).mean():.0%}; older {(a < -365).mean():.0%}")
for name, T in (("T1", "2026-07-01"), ("T2", "2026-04-01"), ("T3", "2026-01-01")):
    T = ek.ms(T); G = ek.as_of(W, T, "album")
    cs = [c for c in ek.fan_cases(W, G) if c.fan in R0]
    got = [rel[t] - T for c in cs for t in c.targets if t not in G.ent_index and BAND.get(t) in disc and t in rel]
    miss = sum(1 for c in cs for t in c.targets if t not in G.ent_index and BAND.get(t) in disc and t not in rel)
    age(got, f"fan {name} cold targets of probed bands ({miss} not found in the discography)")
    # a 'new releases of graph bands' generator: releases in [T-90d, T+90d) per probed uniform band
    n = [sum(1 for e, t in disc[b] if T - 90 * ek.DAY <= t < T + ek.HORIZON and e not in G.ent_index) for b in pb["uniform"] if b in disc]
    print(f"   new-release supply per uniform band at {name}: {np.mean(n):.2f}  (x {len(set(G.attrs.band))} bands in G = {np.mean(n) * len(set(G.attrs.band)):.0f} candidates)")
got = []
for Gp, c in ek.person_cases(W, "album"):
    if c.tag != "pre": continue
    got += [rel[t] - c.origin for t in c.targets if t not in Gp.ent_index and t in rel]
age(got, "person pre-ship cold targets of probed bands")
