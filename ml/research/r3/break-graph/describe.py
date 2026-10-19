"""Population and graph sizes, band-repeat and cart rates: no ranker is run. 0 calls."""
from common import *
import carts
W = world(); ST = strata(W)
to = ek.unit_of(W, "album"); mine = {to(k) for k in W.owned}
for b in ("val", "train"):
    fans = {f for f in ST if ek.bucket(f) == b}
    print(b, {s: sum(any(x[0] == s for x in ST[f]) for f in fans) for s in ("uniform", "R0", "ooe", "offw")})
NOW = int(W.edges.t.max()) + 1
G = ek.as_of(W, NOW, "album")
deg = np.asarray(G.X.sum(0)).ravel()
print("graph now", pd.Timestamp(NOW, unit="ms"), "fans", len(G.fans), "ents", len(G.ents), "edges", G.X.nnz, "deg>=2", (deg >= 2).sum(), "deg>=5", (deg >= 5).sum())
RQ = requesters()
gf = set(G.fans)
from collections import Counter
c = Counter(r for f in gf for r in RQ.get(f, {"none"}))
print("graph fans by requester", dict(c))
print("pages100 not admissible", len(W.pages100 - gf))
val = {f for f in ST if ek.bucket(f) == "val" and any(x[0] == "uniform" for x in ST[f])}
P = W.edges[(W.edges.src == "p100") & W.edges.fan.isin(val)].copy(); P["ent"] = P.key.map(to)
band = W.meta.band.to_dict()
P["band"] = P.ent.map(lambda e: band.get(e, band.get(e)))
P = P[~P.ent.isin(mine)].drop_duplicates(["fan", "ent"])
g = P.groupby(["fan", "band"]).ent.transform("size")
print("uniform val: entities", len(P), "share with a same-band sibling in the fan's page", round((g >= 2).mean(), 3), "unknown band", round(P.band.str.startswith("b?").mean(), 3))
CC = carts.fan_carts(W, val)
sz = np.array([len({to(k) for k in keys}) for f in CC for _, keys in CC[f]])
print("carts", len(sz), "share of entities in carts of 2+", round(sz[sz >= 2].sum() / sz.sum(), 3))
