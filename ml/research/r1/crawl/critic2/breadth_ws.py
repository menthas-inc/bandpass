"""Critic 2: a clean breadth curve. H21 mixes 100-item pages (world sample) and 20-item export pages (mostly after T),
and breadth_decomp shows the 4,021 20-item fans add 1 hit. Here every fan has a 100-item page: the 980 world-sample
fans, 20 hash subsets at N = 200, 400, 700, against all 980. Strict, pre-ship, pop60 / popall / rp3 / ease."""
import sys, hashlib
sys.path.insert(0, "/work/research/r1/crawl")
from common import *
from concurrent.futures import ProcessPoolExecutor
import multiprocessing as mp
RANKERS["popall"] = lambda G, H: bl.popularity(G, H, [-1], None)
S = setup("album"); W = S["W"]
ws = sorted(requester_fans("/work/data/snapshots/crawl-20261017T184704.db", "round0-pages100") - {W.person})
pw, le = S["pe"][S["pe"].fan.isin(ws)], S["lists_e"][S["lists_e"].fan.isin(ws)]
pre = [(i, c) for i, c in enumerate(S["cases"]) if c.tag == "pre"]
RK = ("pop60", "popall", "rp3", "ease")
def cell(a):
    name, N, fans = a
    e = pd.concat([pw[pw.fan.isin(fans)], le[le.fan.isin(fans)]])
    out = []
    for i, c in pre:
        G = ek.as_of(W, c.origin, "album", e, strict=True)
        for k, rr in rank_rows(G, c, RK).items():
            out.append((name, N, i, k, 0 if rr is None else int((rr["rank"].astype(float) < 100).sum()), len(c.targets) if rr is None else len(rr)))
    return out
todo = [("full", len(ws), set(ws))]
for s in range(20):
    o = sorted(ws, key=lambda f: hashlib.md5(f"c2-ws{s}:{f}".encode()).hexdigest())
    todo += [(f"h{s}", N, set(o[:N])) for N in (200, 400, 700)]
rows = []
with ProcessPoolExecutor(4, mp_context=mp.get_context("fork")) as ex:
    for r in ex.map(cell, todo):
        rows += r
d = pd.DataFrame(rows, columns=["set", "N", "i", "ranker", "hits", "targets"]); d["r"] = d.hits / d.targets
d.to_csv(os.path.join(os.path.dirname(__file__), "breadth_ws.csv"), index=False)
rng = np.random.default_rng(0); B = 10000
L = ["| ranker | 200 | 400 | 700 | 980 | gain 200 -> 980, two-level 95% | hits 980 vs 200 |", "|---|---|---|---|---|---|---|"]
for k in RK:
    F = d[(d.set == "full") & (d.ranker == k)].sort_values("i"); fr = F.r.values
    lv = [d[(d.N == N) & (d.set != "full") & (d.ranker == k)].r.mean() * 100 for N in (200, 400, 700)]
    sub = d[(d.N == 200) & (d.set != "full") & (d.ranker == k)]
    A = sub.pivot_table(index="set", columns="i", values="r").sort_index(axis=1).values
    Hh = sub.pivot_table(index="set", columns="i", values="hits").values
    K, n = A.shape
    g = np.array([(fr[o] - A[s][:, o].mean(0)).mean() for o, s in zip(rng.integers(0, n, (B, n)), rng.integers(0, K, (B, K)))])
    L.append(f"| {k} | " + " | ".join(f"{v:.2f}" for v in lv) + f" | {fr.mean()*100:.2f} | {fmt((fr - A.mean(0)).mean(), *np.quantile(g, [.025, .975]))} | {F.hits.sum()} vs {Hh.mean(0).sum():.1f} |")
t = "\n".join(L); print(t); open(os.path.join(os.path.dirname(__file__), "breadth_ws.md"), "w").write(t + "\n")
