"""Critic 1: the spread of pop60 R@100 over random 1,000-fan subsets of the 5,001 graph fans (breadth's own data and
pages), against the world sample (also a hash 1,000 of them). Breadth's interval is over origins with 3 subsets fixed."""
import sys, hashlib
sys.path.insert(0, "/work/research/r1/crawl")
from common import *
from lib.bpdata import load_export
S = setup("album"); W = S["W"]
x = load_export()
graph_fans = sorted(set(x.edges.fan_id.astype(int)) - {W.person})
ws = requester_fans("/work/data/snapshots/crawl-20261017T184704.db", "round0-pages100") - {W.person}
p20a = x.edges
p20a = pd.DataFrame({"fan": p20a.fan_id.astype(int).values, "key": p20a.key.values, "t": [ek._month_end(m) if m == m and m else 0 for m in p20a.month], "src": "p20"})
pages = pd.concat([S["pe"][S["pe"].fan.isin(ws)], p20a[~p20a.fan.isin(ws)]])
le = S["lists_e"]
pre = [(i, c) for i, c in enumerate(S["cases"]) if c.tag == "pre"]
def run(pick, pg):
    e = pd.concat([pg[pg.fan.isin(pick)], le[le.fan.isin(pick)]])
    out = {}
    for strict in (False, True):
        r = []
        for i, c in pre:
            G = ek.as_of(W, c.origin, "album", e, strict=strict)
            rr = rank_rows(G, c, ("pop60",))["pop60"]
            r.append(float((rr["rank"].astype(float) < 100).mean()) if rr is not None else 0.0)
        out[strict] = r
    return out
full = run(set(graph_fans), pages)
res = []
for seed in range(20):
    order = sorted(graph_fans, key=lambda f: hashlib.md5(f"r1-breadth{seed}:{f}".encode()).hexdigest())
    o = run(set(order[:1000]), pages)
    res.append((f"hash{seed}", np.mean(o[False]) * 100, np.mean(o[True]) * 100, np.mean(full[True]) * 100 - np.mean(o[True]) * 100))
    print(res[-1], flush=True)
for name, pg in (("world sample 100-item", pages), ("world sample 20-item", p20a)):
    o = run(set(ws), pg)
    res.append((name, np.mean(o[False]) * 100, np.mean(o[True]) * 100, np.mean(full[True]) * 100 - np.mean(o[True]) * 100))
    print(res[-1], flush=True)
d = pd.DataFrame(res, columns=["subset", "r100_nonstrict", "r100_strict", "gain_to_5000_strict"])
print("5000 strict", np.mean(full[True]) * 100, "nonstrict", np.mean(full[False]) * 100)
print(d.round(2).to_string())
h = d[d.subset.str.startswith("hash")]
print("hash subsets: strict mean %.2f sd %.2f min %.2f max %.2f; gain mean %.2f, min %.2f, share of subsets with gain < 1.0: %.2f" % (h.r100_strict.mean(), h.r100_strict.std(), h.r100_strict.min(), h.r100_strict.max(), h.gain_to_5000_strict.mean(), h.gain_to_5000_strict.min(), (h.gain_to_5000_strict < 1).mean()))
d.to_csv("/work/research/r1/crawl/critic1/subsets.csv", index=False)
