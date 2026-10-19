"""out/firstseen.parquet: album entity -> first page-edge time anywhere in the pin (post hoc age strata). 0 calls."""
import sys; sys.path.insert(0, "/work/research/r3/break-graph")
from common import *
W = world(); to = ek.unit_of(W, "album")
e = W.edges[W.edges.src != "list"]
f = pd.DataFrame({"ent": e.key.map(to).values, "t": e.t.values}).groupby("ent").t.min()
f.rename("first").reset_index().to_parquet(D + "out/firstseen.parquet"); print(len(f))
