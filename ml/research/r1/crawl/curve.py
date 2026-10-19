"""H16: the person's pre-ship R@100 against page calls, full scale, for two page orders, and the stopping rule.

  shared-first  the held pages' fans in descending as-of shared count s_T (the shipped and bg-round0 graph order). Held
                pages are a biased subset (bg-round0 fetches graph fans by current overlap), so the curve is exact only
                while the population's top N by s_T is held: that coverage is reported per N.
  random        uniform over the world sample (a hash 1,000 of the 5,001 graph fans): exact, up to 1,000 pages.
Graph: the pages plus their memberships in every list of an item had before T (lists are a fixed cost in both orders).
Rankers: pop60 (primary), EASE^R 1e4 (secondary). Album.

    SNAP=<snapshot> ml/bin/py research/r1/crawl/curve.py
"""
import sys, hashlib
sys.path.insert(0, "/work/research/r1/crawl")
from common import *

S = setup("album")
W, cases = S["W"], S["cases"]
have = set(S["pe"].fan.unique()) - {W.person}
world_s = sorted((requester_fans("/work/data/snapshots/crawl-20261017T184704.db", "round0-pages100") - {W.person}) & have)
hh = lambda f: hashlib.md5(f"r1-curve:{f}".encode()).hexdigest()
NS = (125, 250, 500, 1000, 2000, 3000)
rows = []
for i, c in enumerate(cases):
    had = {k for k, t in W.owned.items() if t < c.origin}
    m = S["lists_e"][S["lists_e"].key.isin(had) & (S["lists_e"].t < c.origin)]
    sT = m.fan.value_counts()
    held = [f for f in sT.index if f in have]
    order = {"shared": sorted(held, key=lambda f: (-sT[f], hh(f))), "random": sorted([f for f in world_s if f in sT.index], key=hh),
             # selection-clean: the same order inside the world sample only (held pages beyond it were fetched by current overlap, which counts the person's future items)
             "shared-ws": sorted([f for f in world_s if f in sT.index], key=lambda f: (-sT[f], hh(f)))}
    pop_top = list(sT.sort_values(ascending=False).index)
    for o, fl in order.items():
        for N in NS:
            if N > len(fl):
                continue
            pick = fl[:N]
            cov = len(set(pop_top[:N]) & set(pick)) / N if o == "shared" else 1.0
            G = graph(S, i, pick, list(had))
            for k, rr in rank_rows(G, c, ("pop60", "ease")).items():
                rows.append((i, c.tag, o, N, k, int((rr["rank"].astype(float) < 100).sum()), int(rr.in_universe.sum()), len(c.targets), cov))
    print("origin", i, "held admissible", len(held), flush=True)
d = pd.DataFrame(rows, columns=["i", "tag", "order", "N", "ranker", "hits100", "ceil", "ntg", "coverage"])
d.to_csv(os.path.join(OUT, f"curve-rows-{os.path.basename(SNAP)[:-3]}.csv"), index=False)
d["r100"] = d.hits100 / d.ntg; d["c"] = d.ceil / d.ntg
pre = d[d.tag == "pre"]
L = [f"## H16 curve ({os.path.basename(SNAP)}): person pre-ship, album; mean over the origins that have N pages\n",
     "| order | ranker | N pages | origins | R@100 | ceiling | coverage of the population's top N |", "|---|---|---|---|---|---|---|"]
for (o, k, N), g in pre.groupby(["order", "ranker", "N"]):
    L.append(f"| {o} | {k} | {N} | {len(g)} | {g.r100.mean() * 100:.2f} | {g.c.mean() * 100:.1f} | {g.coverage.mean():.0%} |")
L += ["\nStopping rule (prereg H16): gain from N to the next N, same origins, per 1,000 page calls, origin-level 95%; stop when the upper bound < 0.5.\n",
      "| order | ranker | step | origins | gain per 1,000 calls | ceiling gain per 1,000 | verdict |", "|---|---|---|---|---|---|---|"]
for o in ("shared", "shared-ws", "random"):
    for k in ("pop60", "ease"):
        for a, b in zip(NS, NS[1:]):
            x = pre[(pre.order == o) & (pre.ranker == k)].pivot_table(index="i", columns="N", values=["r100", "c"])
            if b not in x["r100"] or a not in x["r100"]:
                continue
            ok = x["r100"][[a, b]].dropna().index
            if len(ok) < 3:
                continue
            sc = 1000 / (b - a)
            gr = origin_boot((x["r100"][b] - x["r100"][a])[ok] * sc)
            gc = origin_boot((x["c"][b] - x["c"][a])[ok] * sc)
            v = "stop (futile)" if gr[2] * 100 < 0.5 else ("continue (gain)" if gr[1] > 0 else "continue (undecided)")
            L.append(f"| {o} | {k} | {a} to {b} | {len(ok)} | {fmt(*gr)} | {fmt(*gc)} | {v} |")
L.append("\nShared - random at equal N (origin-level 95%); shared-ws is the selection-clean contrast (same pool):\n")
for k in ("pop60", "ease"):
    for a in ("shared", "shared-ws"):
        for N in NS:
            x = pre[(pre.ranker == k) & (pre.N == N)].pivot_table(index="i", columns="order", values="r100")
            if a in x and "random" in x:
                y = x[[a, "random"]].dropna()
                if len(y) >= 3:
                    L.append(f"- {k} {a} - random, N {N}: {fmt(*origin_boot(y[a] - y['random']))} over {len(y)} origins")
post = d[(d.tag == "post") & (d.ranker == "pop60")]
L.append("\nPost-ship (one cart), pop60 R@100 by N: " + "; ".join(f"{o} " + " / ".join(f"{N}:{g.r100.mean() * 100:.1f}" for N, g in post[post.order == o].groupby("N")) for o in ("shared", "random")))
txt = "\n".join(L); print(txt); open(os.path.join(OUT, f"curve-{os.path.basename(SNAP)[:-3]}.md"), "w").write(txt + "\n")
