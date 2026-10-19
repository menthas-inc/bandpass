"""Sizes that decide memory: admissible vs crawled fans at NOW, the strata. 0 calls."""
import pickle, sys; sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r3/fix-012")
from lib import evalkit as ek
W = pickle.load(open("/work/research/r3/fix-012/out/W.pkl", "rb"))
e = W.edges; NOW = int(e.t.max()) + 1
print("edges", len(e), e.src.value_counts().to_dict(), "pages100", len(W.pages100))
crawled = set(e.fan[e.src != "list"].unique()); adm = ek.admissible(W, NOW)
print("crawled", len(crawled), "admissible", len(adm))
import score
ST, design = score.strata(W)
import collections
c = collections.Counter((s, ek.bucket(f)) for f, v in ST.items() for s, _ in v)
print(sorted(c.items()), "design", len(design), "uniform with page in adm", sum(1 for f, v in ST.items() if f in adm and any(s == "uniform" for s, _ in v)))
