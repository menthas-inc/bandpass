"""Exploratory, model-based (NOT the H6 test, which waits for every owned discography): the expected rank of each
repeat-band album target in the H6 list, from the person's own band affinities (exact, no calls) and the releases an owned
band puts out in 120 days (estimated from 150 randomly sampled owned bands). A target counts as a top-50 hit when the
expected number of candidates above it is under 50.

    ml/bin/py research/r1/person/h6_estimate.py data/snapshots/<exploration>.db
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
    if bid not in disco:
        disco[bid] = {f"{'a' if d['item_type'] == 'album' else 't'}{d['item_id']}": ek.ms(d["release_date"])
                      for d in b.get("discography", []) if d.get("release_date")}
S = json.load(open("research/r1/person/out/sample_bands.json"))
sample = [b for b in S["sample"] if b in disco]
W = ek.load_world("data/snapshots/crawl-20261017T184704.db")
band = W.meta["band"].to_dict(); ab = W.meta.groupby("album")["band"].first().to_dict()
R = pd.read_parquet("research/r1/person/out/grid-2022-g72/album_disc.parquet")
R = R[(R.ranker == "pop|w=60") & (R.tag == "pre")]
WIN = 120 * ek.DAY
out = []
for o, g in R.groupby("origin"):
    aff = {}
    for k, at in W.owned.items():
        if at < o:
            aff[band.get(k)] = aff.get(band.get(k), 0) + np.exp(-(o - at) / (365 * ek.DAY))
    # releases per sampled owned band (owned at o) in the window, not owned
    n_s = [sum(1 for key, r in disco[b].items() if o - WIN <= r < o and key not in W.owned) for b in sample if f"b{b}" in aff]
    rate = float(np.mean(n_s)) if n_s else np.nan
    for t, rank, inu in zip(g.target, g["rank"], g.in_universe):
        b = band.get(t) or ab.get(t)
        hit = False
        if b in aff and b[1:].isdigit() and int(b[1:]) in disco:
            r = disco[int(b[1:])].get(t)
            if r is not None and o - WIN <= r < o:
                above = sum(1 for bb, a in aff.items() if a > aff[b]) * rate
                newer = sum(1 for key, rr in disco[int(b[1:])].items() if r < rr < o and key not in W.owned)
                hit = above + newer < 50
        out.append((o, t, hit, rank is not None and rank == rank and rank < 100, rate, len(n_s)))
d = pd.DataFrame(out, columns=["origin", "target", "h6_top50", "pop_top100", "rate", "sampled"])
d["either"] = d.h6_top50 | d.pop_top100
cart = d.groupby("origin")[["h6_top50", "pop_top100", "either"]].mean()
print(f"sampled bands with a discography: {len(sample)}; releases per owned band in 120 days (mean over carts): {d.groupby('origin').rate.first().mean():.2f}")
for per, m in (("2022-23", cart.index < ek.ms("2024-01-01")), ("2024+", cart.index >= ek.ms("2024-01-01"))):
    c = cart[m]
    print(f"{per}: carts {len(c)}; cart-mean share of album targets: H6 top-50 (expected) {100 * c.h6_top50.mean():.1f}%, pop top-100 {100 * c.pop_top100.mean():.1f}%, union {100 * c.either.mean():.1f}%")
