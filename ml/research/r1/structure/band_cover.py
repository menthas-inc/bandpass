"""Crawl sizing for a band-first universe: at each of the person's origins, the share of their album targets whose band
is in the top K bands by band RP3(0.75, 0) (history bands included, since new albums of owned bands count), by band
popularity (pop2 w=30, g=2), and by own bands only. Also: how many of those top-K bands have a discography in the
export or the snapshot (band_details), i.e. how many band_details calls a band-first universe would cost."""
import sys, json, sqlite3; sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from lib import evalkit as ek, baselines as bl
SNAP = "data/snapshots/crawl-20261017T184704.db"
W = ek.load_world(SNAP)
con = sqlite3.connect(f"file:{SNAP}?mode=ro", uri=True)
have = {f"b{json.loads(p)['band_id']}" for (p,) in con.execute("select params from responses where endpoint='band_details' and outcome='ok'")}
from lib.bpdata import load_export
x = load_export()
have |= {f"b{k.split(':')[1]}" for k in x.raw["storage"] if k.startswith("band:")}
toa, tob = ek.unit_of(W, "album"), ek.unit_of(W, "band")
rows = []
for strict in (True,):
    for Ga, c in ek.person_cases(W, "album", strict=strict):
        Gb = ek.as_of(W, c.origin, "band", strict=strict)
        hb = sorted({tob(k) for k, at in W.owned.items() if at < c.origin})
        H = Gb.hist([hb])
        S = bl.rp3beta(Gb, H, [-1], 0.75, 0.0)[0]
        pw = np.asarray(bl.popularity(Gb, H, [-1], 30))[0]; pa = Gb.pop
        P = np.log1p(pw) + 2 * np.log1p(pa / np.median(pa[pa > 0]))
        own = np.zeros(len(Gb.ents)); own[H[0].indices] = 1
        tb = []
        for t in c.targets:
            keys = [k for k in W.owned if toa(k) == t]
            tb.append(tob(keys[0]) if keys else None)
        for name, sc in (("rp3", S), ("pop2", P), ("own", own + 1e-9 * pa)):
            order = np.argsort(-sc, kind="stable")
            rank = {Gb.ents[j]: r for r, j in enumerate(order)}
            for K in (100, 300, 1000):
                top = {Gb.ents[j] for j in order[:K]}
                cov = np.mean([b in top for b in tb])
                out = [b in top for b, t in zip(tb, c.targets) if t not in Ga.ent_index]  # targets the album graph lacks
                inu = np.mean([t in Ga.ent_index for t in c.targets])
                rows.append((pd.Timestamp(c.origin, unit="ms").date(), c.tag, name, K, cov, len(top - have), len(c.targets), inu, np.sum(out) / len(c.targets)))
d = pd.DataFrame(rows, columns=["origin", "tag", "ranker", "K", "cover", "missing_discogs", "targets", "album_ceiling", "added"])
pre = d[d.tag == "pre"].groupby(["ranker", "K"]).agg(cover=("cover", "mean"), missing=("missing_discogs", "mean"), album_ceiling=("album_ceiling", "mean"), added=("added", "mean")).round(3)
post = d[d.tag == "post"].set_index(["ranker", "K"])[["cover", "missing_discogs", "album_ceiling", "added"]].round(3)
print("added = share of targets outside the as-of album universe whose band is in the top K (what K discographies would add to the ceiling).\n")
print("# Band-first universe: share of the person's album targets whose band is in the top K bands\n")
print("Pre-ship, mean over origins (strict):\n"); print(pre.to_string()); print("\nPost-ship origin:\n"); print(post.to_string())
