"""Critic 1: served positions (0-based) of the origin-tagged 012.1 plays, and how many fall inside the top-60 window."""
import sys, pickle; sys.path.insert(0, "/work")
import lib.evalkit as ek
from lib.bpdata import load_export
X = pickle.load(open("/work/research/r2/trial/lists.pkl", "rb"))
x = load_export(); L = x.listens
W = pickle.load(open("/work/research/r2/trial/world.pkl", "rb")); alb = ek.unit_of(W, "album")
o = L[L.origin == "albums@012.1"]
pos = [X["served"].index(alb(k)) if alb(k) in X["served"] else None for k in o.key]
print("positions", pos, "distinct albums", len(set(o.key.map(alb))))
print("pop60m ext top-60 vs served top-60 overlap", len(set(X["served"][:60]) & set(X["ext"]["pop60m"][:60])))
c = X["clicks"]["pre1014"] - X["engaged"]
for U in ("ext", "pin"):
    print(U, "click hits in top 30 / 60: 012.1", len(c & set(X["served"][:30])), len(c & set(X["served"][:60])), "pop60m", len(c & set(X[U]["pop60m"][:30])), len(c & set(X[U]["pop60m"][:60])))
