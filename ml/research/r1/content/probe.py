"""Enqueue the H5 probe: band_details for 200 uniform bands in G at T1 and 100 bands of the person's cold album targets."""
import sys, pickle, json, random, urllib.request
sys.path.insert(0, "/work")
from lib import evalkit as ek
OUT = "/work/research/r1/content/out"
W = pickle.load(open(f"{OUT}/world.pkl", "rb"))
G = ek.as_of(W, ek.ms("2026-07-01"), "album")
bands = sorted({b for b in G.attrs.band if b.startswith("b") and b[1:].isdigit()})
rnd = random.Random(20261017)
uni = rnd.sample(bands, 200)
band = W.meta.band.to_dict()
pb = set()
for Gp, c in ek.person_cases(W, "album"):
    if c.tag != "pre": continue
    for t in c.targets:
        b = band.get(t, "")
        if t not in Gp.ent_index and b[1:].isdigit(): pb.add(b)
pb = sorted(pb - set(uni)); per = rnd.sample(pb, min(100, len(pb)))
json.dump({"uniform": uni, "person": per, "n_bands_G_T1": len(bands), "n_person_bands": len(pb)}, open(f"{OUT}/probe_bands.json", "w"))
jobs = [{"endpoint": "band_details", "params": {"band_id": int(b[1:])}, "priority": 5, "requester": "r1-content"} for b in uni + per]
req = urllib.request.Request("http://host.docker.internal:8787/api/jobs", json.dumps(jobs).encode(), {"Content-Type": "application/json"})
r = json.load(urllib.request.urlopen(req)); print(len(bands), "bands in G at T1;", len(pb), "person cold-target bands;", len(r["ids"]), "jobs")
