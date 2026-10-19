"""Exploration on the pinned snapshot: the person's album targets, their bands, and the export's 300 discographies."""
import sys, os, pickle, time; sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from lib import evalkit as ek
SNAP = "/work/data/snapshots/crawl-20261017T184704.db"
D = "/work/research/r1/supply/"
t0 = time.time()
if os.path.exists(D + "W.pkl"):
    W = pickle.load(open(D + "W.pkl", "rb"))
else:
    W = ek.load_world(SNAP); pickle.dump(W, open(D + "W.pkl", "wb"))
print("world", time.time() - t0, len(W.edges), W.edges.src.value_counts().to_dict(), "min_shared", W.min_shared)
from lib.bpdata import load_export
x = load_export()
st = x.raw["storage"]
disc = {}
for k, v in st.items():
    if k.startswith("band:"):
        for r in v["releases"]:
            disc[f"{r['type']}{r['itemId']}"] = (int(k[5:]), r.get("releasedAt"), v.get("kind"))
print("export discography releases", len(disc), pd.Series([v[2] for v in disc.values()]).value_counts().to_dict())
bandIds = st[f"collection:{W.person}"]["bandIds"]
print("owned bands", len(set(bandIds.values())), "with export disc", len(set(bandIds.values()) & {int(k[5:]) for k in st if k.startswith('band:')}))
to_a = ek.unit_of(W, "album"); to_b = ek.unit_of(W, "band")
pcs = ek.person_cases(W, "album")
for G, c in pcs:
    hb = {to_b(k) for k, at in W.owned.items() if at < c.origin}
    tb = [to_b(t) for t in c.targets]
    inG = [t in G.ent_index for t in c.targets]
    indisc = [t in disc for t in c.targets]
    rel_before = [t in disc and disc[t][1] and disc[t][1] < c.origin for t in c.targets]
    print(pd.Timestamp(c.origin, unit="ms").date(), c.tag, "hist", len(c.history), "targets", len(c.targets), "ownband", np.mean([b in hb for b in tb]).round(3),
          "inG", np.mean(inG).round(3), "in export disc", np.mean(indisc).round(3), "released<T", np.mean(rel_before).round(3),
          "unknown band", np.mean([b.startswith('b?') for b in tb]).round(3))
