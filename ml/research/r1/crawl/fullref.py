"""Reference points for the curve: the person's pre-ship pop60 R@100 on (a) the whole world as evalkit loads it, (b) all
world-sample pages, (c) the world sample's export 20-item pages instead of 100-item. 0 calls."""
import sys
sys.path.insert(0, "/work/research/r1/crawl")
from common import *
from lib.bpdata import load_export
S = setup("album"); W = S["W"]
ws = requester_fans("/work/data/snapshots/crawl-20261017T184704.db", "round0-pages100") - {W.person}
x = load_export()
p20 = x.edges[x.edges.fan_id.isin(ws)]
p20 = pd.DataFrame({"fan": p20.fan_id.astype(int).values, "key": p20.key.values, "t": [ek._month_end(m) if m == m and m else 0 for m in p20.month], "src": "p20"})
le = S["lists_e"]
variants = {"all edges (evalkit world)": W.edges,
            "world sample, 100-item": pd.concat([S["pe"][S["pe"].fan.isin(ws)], le[le.fan.isin(ws)]]),
            "world sample, 20-item": pd.concat([p20, le[le.fan.isin(ws)]])}
for name, e in variants.items():
    r100, ce, nf = [], [], []
    for i, c in enumerate(S["cases"]):
        if c.tag != "pre":
            continue
        G = ek.as_of(W, c.origin, "album", e)
        rr = rank_rows(G, c, ("pop60",))["pop60"]
        r100.append((rr["rank"].astype(float) < 100).mean()); ce.append(rr.in_universe.mean()); nf.append(len(G.fans))
    print(f"{name}: pop60 R@100 {np.mean(r100) * 100:.2f} {fmt(*origin_boot(r100))[6:]}, ceiling {np.mean(ce) * 100:.1f}, fans {np.mean(nf):.0f}", flush=True)
