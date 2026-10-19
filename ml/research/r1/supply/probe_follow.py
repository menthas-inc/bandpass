"""Probe (r1-supply's own calls): band_details for bands/labels the person followed before SHIP that they never owned and
that no queued or answered job already covers. Writes probe_follow.json (the job specs)."""
import sys, json, urllib.request; sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r1/supply")
from lib import evalkit as ek
from supply import world, person_meta
from follows import followed
W = world(); pband, plabel = person_meta(W); fol = followed(W)
owned = set(pband.values()) | set(plabel.values())
cand = sorted(b for b, t in fol.items() if t < ek.SHIP and b not in owned)
have = set()
for st in ("queued", "done", "running"):
    js = json.load(urllib.request.urlopen(f"http://host.docker.internal:8787/api/jobs?endpoint=band_details&state={st}&limit=5000"))
    have |= {int(json.loads(j["params"])["band_id"]) for j in js}
todo = [b for b in cand if b not in have]
print("followed before SHIP, never owned", len(cand), "already covered", len(cand) - len(todo), "to fetch", len(todo))
json.dump([{"endpoint": "band_details", "params": {"band_id": b}, "priority": 5, "requester": "r1-supply"} for b in todo], open("/work/research/r1/supply/probe_follow.json", "w"))
