"""Reach ceilings (share of targets in the as-of universe) beside the key cells: E4, E5 (explore), E6, E7. Carts, pre-ship."""
import pandas as pd
O = "/work/research/r2/crawl-clean/out/"
d = pd.read_csv(O + "e4-breadth.csv"); d = d[(d.kind == "cart") & (d.tag == "pre") & (d.ranker == "pop|w=60")]
w = lambda q: (q.ceil * q.targets).sum() / q.targets.sum() * 100
print("E4 ceiling: h200", round(w(d[d.set.str.startswith("h") & (d.N == 200)]), 1), "world", round(w(d[d.set == "world"]), 1), "+off5+", round(w(d[d.set == "+off5+"]), 1), "+off1", round(w(d[d.set == "+off1"]), 1))
e = pd.read_csv(O + "e5-nextpop-explore.csv"); e = e[(e.kind == "cart") & (e.tag == "pre") & (e.ranker == "pop|w=60")]
print("E5 ceiling: A", round(w(e[e.set == "A"]), 1), "B", round(w(e[e.set.str.match(r"B\d")]), 1), "base", round(w(e[e.set.str.match(r"base\d")]), 1))
g = pd.read_csv(O + "e6-density.csv"); g = g[(g.kind == "cart") & (g.tag == "pre") & (g.ranker == "pop|w=60") & (g.budget == 500)]
print("E6 ceiling at 500:", {r: round(w(g[g.rule == r]), 1) for r in g.rule.unique()})
h = pd.read_csv(O + "e7-depth.csv"); h = h[(h.kind == "cart") & (h.tag == "pre") & (h.ranker == "pop|w=60")]
print("E7 ceiling:", {a: round(w(h[h.arm == a]), 1) for a in ("p1", "p12")})
