"""Load the round-3 pin once into W.pkl (lib's load_world, unchanged). 0 calls."""
import os, pickle, sys, time
sys.path.insert(0, "/work")
from lib import evalkit as ek
PIN = os.environ.get("BP_PIN", "/work/data/snapshots/crawl-20261018T183556.db")
t0 = time.time()
W = ek.load_world(PIN)
print("edges", len(W.edges), W.edges.src.value_counts().to_dict(), "pages100", len(W.pages100), "meta", len(W.meta), f"{time.time()-t0:.0f}s", flush=True)
pickle.dump(W, open(sys.argv[1] if len(sys.argv) > 1 else "/work/research/r3/break-graph/W.pkl", "wb"))
print("saved", flush=True)
