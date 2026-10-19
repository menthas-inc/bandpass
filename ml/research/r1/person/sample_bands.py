"""A uniform random sample of 150 owned bands (seed 17, excluding the 90 outcome-selected ones) for an unbiased count of
the releases an owned band puts out in a window: the candidate cost of H6."""
import sys, json, random
sys.path.insert(0, "/work")
from lib import evalkit as ek
W = ek.load_world("data/snapshots/crawl-20261017T184704.db")
band = W.meta["band"].to_dict()
owned = sorted({int(band[k][1:]) for k in W.owned if band.get(k, "?")[1:].isdigit()})
got = set(json.load(open("research/r1/person/out/disco_bands.json")))
pool = [b for b in owned if b not in got]
s = random.Random(17).sample(pool, 150)
json.dump({"owned_bands": len(owned), "pool": len(pool), "sample": s}, open("research/r1/person/out/sample_bands.json", "w"))
print(len(owned), len(pool), len(s))
