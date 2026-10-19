"""evalkit.cart_origins agrees with carts.cart_origins (the definition the runs used)."""
import sys
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r1/person")
from lib import evalkit as ek
from carts import cart_origins
W = ek.load_world("data/snapshots/crawl-20261017T184704.db")
for since, gap in (("2024-01-01", 72), ("2022-01-01", 336)):
    assert ek.cart_origins(W, since, gap) == cart_origins(W.owned, since, gap)
print("cart_origins ok", len(ek.cart_origins(W)))
