"""Exploratory (not pre-registered): does the port's verdict hold for the real served 012.1? The extension's own top 200
(recommend:result, generated 2026-10-16) against rp3 and pop60m as of that time, on the albums the person played >= 30 s
in 2026-10-07..10-15 and did not own at generation. The universes differ (the extension's graph is its own), so this
checks the direction of the port's result, not its size."""
import sys, pickle
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
import lib.evalkit as ek, lib.baselines as bl
from lib.bpdata import load_export
W = pickle.load(open("/work/research/r1/loop/world.pkl", "rb"))
alb = ek.unit_of(W, "album")
x = load_export(); st = x.raw["storage"]
res = st[f"recommend:result:{W.person}"]
T = int(res["generatedAt"])
served = list(dict.fromkeys(alb(r["key"]) for r in res["releases"]))
G = ek.as_of(W, T, "album")
hist = sorted({alb(k) for k, t in W.owned.items() if t < T})
H = G.hist([hist]); own = [G.ent_index[e] for e in hist if e in G.ent_index]
PAGE = W.edges[W.edges.src != "list"].copy()
PAGE["m1"] = (pd.to_datetime(PAGE.t, unit="ms").dt.to_period("M") + 1).dt.start_time.astype("datetime64[ms]").astype("int64")
e = PAGE[(PAGE.t < T) & (PAGE.m1 > T - 60 * ek.DAY) & PAGE.fan.isin(G.fan_index)]
d = pd.DataFrame({"fan": e.fan.values, "ent": e.key.map(alb).values}).drop_duplicates(); d = d[d.ent.isin(G.ent_index)]
S = {"pop60m": np.bincount(d.ent.map(G.ent_index).values, minlength=len(G.ents)).astype(float),
     "rp3": bl.rp3beta(G, H, [-1], 0.5, 0.0)[0].astype(float)}
def top(s, k=200):
    s = s.copy(); s[own] = -np.inf; s[s <= 0] = -np.inf
    return [G.ents[i] for i in np.argsort(-s, kind="stable")[:k] if np.isfinite(s[i])]
O = {k: top(v) for k, v in S.items()}; O["012.1 served"] = served
owned_T = {alb(k) for k, t in W.owned.items() if t < T}
L = x.listens
clicks = {alb(k) for k in L[L.seconds >= 30].key} - owned_T
print("generated", pd.Timestamp(T, unit="ms"), "served albums", len(served), "clicks (played >=30 s, not owned at T)", len(clicks), "in as-of universe", len(clicks & set(G.ents)))
for k, v in O.items():
    print(f"  {k:13s}: clicked albums in top 200 {len(clicks & set(v[:200]))}, in top 40 {len(clicks & set(v[:40]))}")
print("served & rp3 top 200:", len(set(served) & set(O["rp3"])), "served & pop60m:", len(set(served) & set(O["pop60m"])), "served in as-of universe:", len(set(served) & set(G.ents)))
# the served list can carry its own exposure: 012.1 shipped 2026-10-14, and an engaged item's buyers are fetched first
for name, m in (("plays before 2026-10-14 (served by 2.3.0)", L["at"] < ek.ms("2026-10-14")), ("plays from 2026-10-14", L["at"] >= ek.ms("2026-10-14"))):
    c = {alb(k) for k in L[m & (L.seconds >= 30)].key} - owned_T
    print(name, len(c), {k: (len(c & set(v[:200])), len(c & set(v[:40]))) for k, v in O.items()})
eng = st[f"recommend:pass:{W.person}"]["engaged"]
engA = {alb(k if isinstance(k, str) else k.get("key", "")) for k in eng}
print("engaged items (lists fetched first):", len(engA), "of them in the served top 200:", len(engA & set(served)), "clicked & engaged & served:", len(engA & set(served) & clicks))
