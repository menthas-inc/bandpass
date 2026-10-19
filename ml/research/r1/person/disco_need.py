"""Which owned bands' discographies decide the repeat-band album ceiling: bands of the person's album targets (discovery,
carts since 2022) that came from a band owned at the origin and are outside the as-of universe."""
import sys, json
sys.path.insert(0, "/work")
import pandas as pd
from lib import evalkit as ek
W = ek.load_world("data/snapshots/crawl-20261017T184704.db")
band = W.meta["band"].to_dict(); ab = W.meta.groupby("album")["band"].first().to_dict()
R = pd.read_parquet("research/r1/person/out/grid-2022-g72/album_disc.parquet")
R = R[R.ranker == "pop|w=60"]
rows = []
for t, o, inu, tag in zip(R.target, R.origin, R.in_universe, R.tag):
    ob = {band.get(k) for k, at in W.owned.items() if at < o}
    b = band.get(t) or ab.get(t)
    rows.append((t, o, tag, inu, b in ob, b))
d = pd.DataFrame(rows, columns=["target", "origin", "tag", "inu", "repeat", "band"])
d["since2024"] = d.origin >= ek.ms("2024-01-01")
print(d.groupby(["since2024", "repeat"]).agg(n=("target", "size"), inu=("inu", "mean")).to_string())
need = d[d.repeat & ~d.inu]
print("repeat targets outside the universe", len(need), "bands", need.band.nunique(), "unknown band", need.band.str.startswith("b?").sum())
bands = sorted({int(b[1:]) for b in need.band if b and b[1:].isdigit()})
json.dump(bands, open("research/r1/person/out/disco_bands.json", "w"))
print("band ids", len(bands))
