"""Critic 2: H21's breadth design (same 20 hash subsets, pages, strict) under all-time popularity, the ranker the
shuffle control says RP3 (beta 0) reduces to. Is the 1k -> 5k gain a co-purchase-ranker effect or a count effect any
popularity ranker without a 60-day window sees? Also rp3 with beta 0.5 (a tuned-direction variant) on full and 1k."""
import sys, hashlib
sys.path.insert(0, "/work/research/r1/crawl")
from common import *
from lib.bpdata import load_export
from concurrent.futures import ProcessPoolExecutor
import multiprocessing as mp
RANKERS["popall"] = lambda G, H: bl.popularity(G, H, [-1], None)
RANKERS["rp3b5"] = lambda G, H: bl.rp3beta(G, H, [-1], 0.5, 0.5)
RANKERS["rp3a1"] = lambda G, H: bl.rp3beta(G, H, [-1], 1.0, 0.0)
S = setup("album"); W = S["W"]
x = load_export()
graph_fans = sorted(set(x.edges.fan_id.astype(int)) - {W.person})
ws = requester_fans("/work/data/snapshots/crawl-20261017T184704.db", "round0-pages100") - {W.person}
p20a = pd.DataFrame({"fan": x.edges.fan_id.astype(int).values, "key": x.edges.key.values, "t": [ek._month_end(m) if m == m and m else 0 for m in x.edges.month], "src": "p20"})
pages = pd.concat([S["pe"][S["pe"].fan.isin(ws)], p20a[~p20a.fan.isin(ws)]])
le = S["lists_e"]
pre = [(i, c) for i, c in enumerate(S["cases"]) if c.tag == "pre"]
RK = ("popall", "rp3", "rp3b5", "rp3a1")
def cell(a):
    name, N, fans = a
    e = pd.concat([pages[pages.fan.isin(fans)], le[le.fan.isin(fans)]])
    out = []
    for i, c in pre:
        G = ek.as_of(W, c.origin, "album", e, strict=True)
        for k, rr in rank_rows(G, c, RK).items():
            out.append((name, N, i, k, 0 if rr is None else int((rr["rank"].astype(float) < 100).sum()), len(c.targets) if rr is None else len(rr)))
    return out
todo = [("full", 5001, set(graph_fans))]
for s in range(20):
    order = sorted(graph_fans, key=lambda f: hashlib.md5(f"r1-breadth{s}:{f}".encode()).hexdigest())
    todo.append((f"hash{s}", 1000, set(order[:1000])))
rows = []
with ProcessPoolExecutor(4, mp_context=mp.get_context("fork")) as ex:
    for r in ex.map(cell, todo):
        rows += r; print(r[0][:2], flush=True)
d = pd.DataFrame(rows, columns=["set", "N", "i", "ranker", "hits", "targets"]); d["r"] = d.hits / d.targets
d.to_csv(os.path.join(os.path.dirname(__file__), "breadth_popall.csv"), index=False)
rng = np.random.default_rng(0); B = 10000
L = ["| ranker | 1k mean (SD over subsets) | 5,001 | gain two-level 95% | micro hits 5k vs 1k |", "|---|---|---|---|---|"]
for k in RK:
    F = d[(d.set == "full") & (d.ranker == k)].sort_values("i")
    A = d[(d.set != "full") & (d.ranker == k)].pivot_table(index="set", columns="i", values="r").sort_index(axis=1).values
    Hh = d[(d.set != "full") & (d.ranker == k)].pivot_table(index="set", columns="i", values="hits").values
    fr = F.r.values; K, n = A.shape
    g = np.array([(fr[o] - A[s][:, o].mean(0)).mean() for o, s in zip(rng.integers(0, n, (B, n)), rng.integers(0, K, (B, K)))])
    L.append(f"| {k} | {A.mean()*100:.2f} ({A.mean(1).std()*100:.2f}) | {fr.mean()*100:.2f} | {fmt((fr - A.mean(0)).mean(), *np.quantile(g, [.025, .975]))} | {F.hits.sum()} vs {Hh.mean(0).sum():.1f} |")
t = "\n".join(L); print(t); open(os.path.join(os.path.dirname(__file__), "breadth_popall.md"), "w").write(t + "\n")
