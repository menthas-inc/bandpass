"""The breadth curve: the person's pre-ship pop60 (and EASE) R@100 against the number of graph fans paged, in a random
(hash) order over the export's 5,001 graph fans, one call per fan. Each fan contributes its 100-item page when the world
sample holds it (the hash 1,000) and its export 20-item page otherwise (depth does not move R@100: fullref.py), plus its
as-of memberships in every list of an item had before T. Non-strict and strict admissibility. 0 calls.

    ml/bin/py research/r1/crawl/breadth.py
"""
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
pages = pd.concat([S["pe"][S["pe"].fan.isin(ws)], p20])
le = S["lists_e"]
NS = (250, 500, 1000, 2000, 3500, 5000)
rows = []
for seed in range(3):
    order = sorted(graph_fans, key=lambda f: hashlib.md5(f"r1-breadth{seed}:{f}".encode()).hexdigest())
    for N in NS:
        pick = set(order[:N])
        e = pd.concat([pages[pages.fan.isin(pick)], le[le.fan.isin(pick)]])
        for strict in (False, True):
            for i, c in enumerate(S["cases"]):
                G = ek.as_of(W, c.origin, "album", e, strict=strict)
                for k, rr in rank_rows(G, c, ("pop60",)).items():   # EASE dropped: a 5,000-fan eigh per cell took hours on a shared CPU
                    rows.append((seed, N, strict, i, c.tag, k, float((rr["rank"].astype(float) < 100).mean()), float(rr.in_universe.mean()), len(G.fans)))
        print("seed", seed, "N", N, flush=True)
d = pd.DataFrame(rows, columns=["seed", "N", "strict", "i", "tag", "ranker", "r100", "ceil", "fans"])
d.to_csv(os.path.join(OUT, "breadth-rows.csv"), index=False)
m = d.groupby(["N", "strict", "i", "tag", "ranker"])[["r100", "ceil", "fans"]].mean().reset_index()
pre = m[m.tag == "pre"]
L = ["## Breadth curve: random graph fans paged (1 call each), person pre-ship, album, 3 hash orders averaged\n",
     "| admissibility | ranker | N calls | fans in graph (mean) | R@100 [origin-level 95%] | ceiling |", "|---|---|---|---|---|---|"]
for (s, k, N), g in pre.groupby(["strict", "ranker", "N"]):
    L.append(f"| {'strict' if s else 'non-strict'} | {k} | {N} | {g.fans.mean():.0f} | {fmt(*origin_boot(g.r100.values))} | {g.ceil.mean() * 100:.1f} |")
L += ["\nStopping rule per step (gain per 1,000 calls, origin-level 95%; stop when the upper bound < 0.5):\n",
      "| admissibility | ranker | step | gain per 1,000 calls | ceiling gain per 1,000 | verdict |", "|---|---|---|---|---|---|"]
for s in (False, True):
    for k in ("pop60",):
        x_ = pre[(pre.strict == s) & (pre.ranker == k)].pivot_table(index="i", columns="N", values=["r100", "ceil"])
        for a, b in zip(NS, NS[1:]):
            sc = 1000 / (b - a)
            gr = origin_boot((x_["r100"][b] - x_["r100"][a]) * sc)
            gc = origin_boot((x_["ceil"][b] - x_["ceil"][a]) * sc)
            v = "stop (futile)" if gr[2] * 100 < 0.5 else ("continue (gain)" if gr[1] > 0 else "continue (undecided)")
            L.append(f"| {'strict' if s else 'non-strict'} | {k} | {a} to {b} | {fmt(*gr)} | {fmt(*gc)} | {v} |")
        g = origin_boot((x_["r100"][5000] - x_["r100"][1000]))
        L.append(f"| {'strict' if s else 'non-strict'} | {k} | 1000 to 5000 (total) | {fmt(*g)} (total, not per 1,000) | | |")
post = m[(m.tag == "post") & (m.ranker == "pop60") & ~m.strict]
L.append("\nPost-ship (one cart), pop60 R@100 by N: " + " / ".join(f"{N}:{r * 100:.1f}" for N, r in zip(post.N, post.r100)))
txt = "\n".join(L); print(txt); open(os.path.join(OUT, "breadth.md"), "w").write(txt + "\n")
