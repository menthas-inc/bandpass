"""H5: what a band discography adds to the snapshot's cold supply, from the r1-content band_details probe.

usage: probe_analyse.py <exploration snapshot with the probe answers>
"""
import sys, json, pickle, sqlite3
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from lib import evalkit as ek
OUT = "/work/research/r1/content/out"
W = pickle.load(open(f"{OUT}/world.pkl", "rb"))
pb = json.load(open(f"{OUT}/probe_bands.json"))
to = ek.unit_of(W, "album")
BAND = W.meta.band.to_dict()
conn = sqlite3.connect(f"file:{sys.argv[1]}?mode=ro", uri=True)
disc = {}
for p, b in conn.execute("select r.params, r.body from responses r join jobs j on j.response_id = r.id where j.requester='r1-content' and r.endpoint='band_details' and r.outcome='ok'"):
    p, b = json.loads(p), json.loads(b)
    disc[f"b{p['band_id']}"] = [(to(("a" if d["item_type"] == "album" else "t") + str(d["item_id"])), ek.ms(d["release_date"]) if d.get("release_date") else None) for d in b.get("discography", [])]
print(len(disc), "discographies of", len(pb["uniform"]) + len(pb["person"]))
by_band = {}
for a in {to(k) for k in W.meta.index}:
    by_band.setdefault(BAND.get(a, "?"), set()).add(a)
T1 = ek.ms("2026-07-01"); H = T1 + ek.HORIZON
G = ek.as_of(W, T1, "album")
for grp in ("uniform", "person"):
    rows = []
    for b in pb[grp]:
        if b not in disc: continue
        d = disc[b]
        dset = {e for e, _ in d}
        rel = {e for e, t in d if t is not None and t < H}
        snap = by_band.get(b, set())
        snap_cold = {a for a in snap if a not in G.ent_index}
        real_cold = {e for e in rel if e not in G.ent_index}
        rows.append(dict(band=b, n_disc=len(d), n_rel_before=len(rel), snap=len(snap), snap_in_disc=len(snap & dset),
                         snap_cold=len(snap_cold), real_cold=len(real_cold | snap_cold), new_in_window=sum(1 for e, t in d if t and T1 <= t < H)))
    R = pd.DataFrame(rows)
    print(f"\n{grp}: {len(R)} bands; releases per band median {R.n_disc.median():.0f} mean {R.n_disc.mean():.1f} (max {R.n_disc.max()});"
          f" snapshot keys found in the discography {R.snap_in_disc.sum() / max(R.snap.sum(), 1):.1%};"
          f" cold candidates per band: snapshot {R.snap_cold.mean():.2f}, with discography {R.real_cold.mean():.2f},"
          f" inflation (ratio of sums) {R.real_cold.sum() / max(R.snap_cold.sum(), 1):.2f};"
          f" released in [T1, T1+90d) per band {R.new_in_window.mean():.2f}")
    R.to_csv(f"{OUT}/probe_{grp}.csv", index=False)
