"""The repeat-band album ceiling with owned discographies (90 band_details, requester r1-person, exploration snapshot):
a repeat-band album target outside the as-of universe is reachable if its band's discography lists it with a release date
before the origin. Also the candidate cost: discography releases per owned band, released before the origin.

    ml/bin/py research/r1/person/disco_ceiling.py data/snapshots/crawl-20261017T193505.db
"""
import sys, json, sqlite3
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from lib import evalkit as ek
from lib.bpdata import responses

conn = sqlite3.connect(f"file:{sys.argv[1]}?mode=ro", uri=True)
disco = {}
for p, b, _ in responses(conn, "band_details"):
    bid = int(p["band_id"])
    if bid in disco:
        continue
    disco[bid] = {f"{'a' if d['item_type'] == 'album' else 't'}{d['item_id']}": ek.ms(d["release_date"]) if d.get("release_date") else None
                  for d in b.get("discography", [])}
W = ek.load_world("data/snapshots/crawl-20261017T184704.db")
band = W.meta["band"].to_dict(); ab = W.meta.groupby("album")["band"].first().to_dict()
R = pd.read_parquet("research/r1/person/out/grid-2022-g72/album_disc.parquet")
R = R[R.ranker == "pop|w=60"]
rows = []
for t, o, inu, tag in zip(R.target, R.origin, R.in_universe, R.tag):
    ob = {band.get(k) for k, at in W.owned.items() if at < o}
    b = band.get(t) or ab.get(t)
    rep = b in ob
    d = disco.get(int(b[1:])) if rep and b[1:].isdigit() else None
    listed = d is not None and t in d
    before = listed and d[t] is not None and d[t] < o
    rows.append((t, o, tag, inu, rep, d is not None, listed, before))
x = pd.DataFrame(rows, columns=["target", "origin", "tag", "inu", "repeat", "fetched", "listed", "released_before"])
x["period"] = np.where(x.tag == "post", "post", np.where(x.origin >= ek.ms("2024-01-01"), "2024+ pre", "2022-23 pre"))
x["inu_disco"] = x.inu | x.released_before
out = x.groupby("period").agg(targets=("target", "size"), repeat=("repeat", "mean"), ceiling=("inu", "mean"), ceiling_disco=("inu_disco", "mean"))
rep = x[x.repeat & ~x.inu]
print(out.round(3).to_string())
print("\nrepeat targets outside the universe:", len(rep), "fetched", int(rep.fetched.sum()), "listed in the discography", int(rep.listed.sum()),
      "released before the origin", int(rep.released_before.sum()), "(after: pre-orders or same-day releases)", int((rep.listed & ~rep.released_before).sum()))
# per-cart ceiling (the cart-level mean, as evalkit reports it)
cm = x.groupby(["period", "origin"])[["inu", "inu_disco"]].mean().groupby("period").mean()
print("\ncart-mean ceiling:\n", (100 * cm).round(1).to_string())
sizes = [sum(1 for v in d.values() if v is not None) for d in disco.values()]
print("\ndiscography releases per fetched owned band: median", np.median(sizes), "mean", round(np.mean(sizes), 1), "p90", np.percentile(sizes, 90))

# How new is a repeat target when the person buys it? Age = origin - release date, for the targets the discographies reach.
age = []
for t, o in zip(rep.target, rep.origin):
    b = band.get(t) or ab.get(t)
    r = disco[int(b[1:])].get(t)
    if r is not None and r < o:
        age.append((o - r) / ek.DAY)
age = pd.Series(age)
print("\nage at purchase of the repeat targets the discographies reach (days):", age.describe(percentiles=[.25, .5, .75, .9]).round(0).to_dict())
print("share released within 30 / 60 / 120 / 365 days before the cart:", [round(float((age <= d).mean()), 2) for d in (30, 60, 120, 365)])
# Candidate cost among the fetched bands (biased upward: these bands were chosen because the person bought from them)
o_all = sorted(x.origin.unique())
cnt = {d: np.mean([sum(1 for dd in disco.values() for v in dd.values() if v is not None and o - d * ek.DAY <= v < o) for o in o_all]) for d in (60, 120, 365)}
print("releases per origin within the window, over the 90 fetched bands:", {k: round(v, 1) for k, v in cnt.items()})
