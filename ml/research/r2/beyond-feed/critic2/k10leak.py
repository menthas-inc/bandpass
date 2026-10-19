"""critic-2: how many undated uniform targets the round-3 date crawl would make rankable by own-new (target in a
history band): the candidate set that crawl adds is chosen by the targets."""
import pickle, sys
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from lib import evalkit as ek
D = "/work/research/r2/beyond-feed/"
W = pickle.load(open(D + "fanW.pkl", "rb"))[0]; to = ek.unit_of(W, "album")
R = pd.read_parquet(D + "rows_C2.parquet"); R = R[(R.ranker == "pop|w=60") & (R.tag == "uniform")]
meta = W.meta.copy(); meta["ent"] = [to(k) for k in meta.index]
band = meta.replace("", np.nan).groupby("ent").band.first().to_dict()
P = W.edges[(W.edges.src == "p100") & W.edges.fan.isin(set(R.fan))].assign(ent=lambda d: d.key.map(to))
P["band"] = P.ent.map(band)
out = []
for (o, f), g in R.groupby(["origin", "fan"]):
    hb = set(P[(P.fan == f) & (P.t < o)].band.dropna())
    for t, a, inu in zip(g.target, g.age_d, g.in_universe):
        out.append((a == a, band.get(t) in hb, bool(inu)))
X = pd.DataFrame(out, columns=["dated", "hist_band", "inG"])
print(pd.crosstab([X.dated, X.inG], X.hist_band, margins=True))
u = X[~X.dated]
print(f"undated targets {len(u)}; in a history band and in G (rankable by own-new only after a target-chosen date crawl): {int((u.hist_band & u.inG).sum())}")
print(f"dated targets {int(X.dated.sum())}; in a history band and in G: {int((X.dated & X.hist_band & X.inG).sum())}")
