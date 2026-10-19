import sys; sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r1/person")
from lib import evalkit as ek
from carts import cart_origins
W = ek.load_world("data/snapshots/crawl-20261017T184704.db")
e = W.edges
print("person", W.person, "edges as fan:", (e.fan == W.person).sum(), e[e.fan == W.person].src.value_counts().to_dict())
for G, c in ek.person_cases(W, "band", origins=cart_origins(W.owned, "2024-01-01"), post_ship=False)[:3]:
    print("origin", c.origin, "person row in G:", W.person in G.fan_index, "fans", len(G.fans))
