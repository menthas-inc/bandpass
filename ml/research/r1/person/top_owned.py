"""Check: the share of recent popularity's top 100 that the person already owns, per unit, over the 2024+ cart origins."""
import sys
sys.path.insert(0, "/work")
import numpy as np
from lib import evalkit as ek, baselines as bl
W = ek.load_world("data/snapshots/crawl-20261017T184704.db")
band, label = W.meta["band"].to_dict(), W.meta["label"].to_dict()
for unit, w in (("album", 60), ("band", 60), ("label", 60), ("track", 120)):
    sh, shb = [], []
    for G, c in ek.person_cases(W, unit, origins=ek.cart_origins(W), post_ship=False):
        p = bl.popularity(G, G.hist([c.history]), [-1], w)[0]
        top = np.argsort(-p, kind="stable")[:100]
        hist = set(c.history)
        ob = {band.get(k) for k, at in W.owned.items() if at < c.origin}
        sh.append(np.mean([G.ents[j] in hist for j in top]))
        shb.append(np.mean([G.attrs["band"].iloc[j] in ob for j in top]))
    print(unit, "top-100 of pop already owned (entity):", round(100 * np.mean(sh), 1), "% ; from an owned band:", round(100 * np.mean(shb), 1), "%")
