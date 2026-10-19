"""Critic 1: breadth's 1,000 -> 5,000 gain with 20 random 1,000-fan subsets instead of 3, and an interval that resamples
both origins and subsets (breadth's interval holds its 3 subsets fixed). Strict, pop60, album, pinned snapshot."""
import sys, hashlib
sys.path.insert(0, "/work/research/r1/crawl")
from common import *
from lib.bpdata import load_export
S = setup("album"); W = S["W"]
x = load_export()
graph_fans = sorted(set(x.edges.fan_id.astype(int)) - {W.person})
ws = requester_fans("/work/data/snapshots/crawl-20261017T184704.db", "round0-pages100") - {W.person}
p20 = x.edges[~x.edges.fan_id.isin(ws)]
p20 = pd.DataFrame({"fan": p20.fan_id.astype(int).values, "key": p20.key.values, "t": [ek._month_end(m) if m == m and m else 0 for m in p20.month], "src": "p20"})
pages = pd.concat([S["pe"][S["pe"].fan.isin(ws)], p20]); le = S["lists_e"]
pre = [(i, c) for i, c in enumerate(S["cases"]) if c.tag == "pre"]
def run(pick):
    e = pd.concat([pages[pages.fan.isin(pick)], le[le.fan.isin(pick)]])
    r = []
    for i, c in pre:
        G = ek.as_of(W, c.origin, "album", e, strict=True)
        rr = rank_rows(G, c, ("pop60",))["pop60"]
        r.append(float((rr["rank"].astype(float) < 100).mean()) if rr is not None else 0.0)
    return np.array(r)
full = run(set(graph_fans))
K = 20
A = np.array([run(set(sorted(graph_fans, key=lambda f: hashlib.md5(f"r1-breadth{s}:{f}".encode()).hexdigest())[:1000])) for s in range(K)])  # K x origins
np.save("/work/research/r1/crawl/critic1/subsets_1k.npy", A); np.save("/work/research/r1/crawl/critic1/full_5k.npy", full)
print("first 3 subsets (breadth's):", fmt(*origin_boot(full - A[:3].mean(0))))
print("20 subsets, origins resampled:", fmt(*origin_boot(full - A.mean(0))))
rng = np.random.default_rng(0); B = 10000; n = len(full); out = []
for _ in range(B):
    oi = rng.integers(0, n, n); si = rng.integers(0, K, 3)   # a 3-subset study like breadth's, origins resampled
    out.append((full[oi] - A[si][:, oi].mean(0)).mean())
out = np.array(out)
print("a 3-subset study, origins and subsets resampled: %+.2f [%+.2f, %+.2f]" % (out.mean() * 100, np.quantile(out, .025) * 100, np.quantile(out, .975) * 100))
