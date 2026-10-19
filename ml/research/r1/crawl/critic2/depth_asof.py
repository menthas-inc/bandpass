"""Critic 2: H22 with a production-equivalent 20-item page. At origin T a 20-item first page holds the fan's 20 newest
purchases *before T*, not the export's 20 newest of 2026 cut at T (which is mostly empty for old origins). Compare, on
the same 980 world-sample fans and their as-of list memberships: all of the 100-item page before T ("100") against its
20 newest before T ("20T"), and the export 20-item page cut at T ("20x", H22's arm). Strict. Rankers pop60, popall
(all-time count), rp3 (0.5, 0), ease."""
import sys
sys.path.insert(0, "/work/research/r1/crawl")
from common import *
from lib.bpdata import load_export
RANKERS["popall"] = lambda G, H: bl.popularity(G, H, [-1], None)
S = setup("album"); W = S["W"]
x = load_export()
ws = requester_fans("/work/data/snapshots/crawl-20261017T184704.db", "round0-pages100") - {W.person}
pe = S["pe"][S["pe"].fan.isin(ws)]
p20x = x.edges[x.edges.fan_id.astype(int).isin(ws)]
p20x = pd.DataFrame({"fan": p20x.fan_id.astype(int).values, "key": p20x.key.values, "t": [ek._month_end(m) if m == m and m else 0 for m in p20x.month], "src": "p20"})
le = S["lists_e"][S["lists_e"].fan.isin(ws)]
RK = ("pop60", "popall", "rp3", "ease")
rows = []
for i, c in enumerate(S["cases"]):
    if c.tag != "pre":
        continue
    b = pe[pe.t < c.origin]
    arms = {"100": b, "20T": b.sort_values("t", ascending=False).groupby("fan").head(20), "20x": p20x}
    for a, pg in arms.items():
        G = ek.as_of(W, c.origin, "album", pd.concat([pg, le]), strict=True)
        for k, rr in rank_rows(G, c, RK).items():
            h = 0 if rr is None else int((rr["rank"].astype(float) < 100).sum())
            n = len(c.targets) if rr is None else len(rr)
            ce = 0.0 if rr is None else float(rr.in_universe.mean())
            rows.append((a, i, k, h, n, ce, len(pg)))
    print("origin", i, flush=True)
d = pd.DataFrame(rows, columns=["arm", "i", "ranker", "hits", "targets", "ceil", "page_edges"])
d.to_csv(os.path.join(os.path.dirname(__file__), "depth_asof.csv"), index=False)
d["r"] = d.hits / d.targets
L = ["| ranker | 100 | 20T | 20x | 100 - 20T [95%] | 100 - 20x [95%] | ceil 100/20T/20x |", "|---|---|---|---|---|---|---|"]
for k in RK:
    p = d[d.ranker == k].pivot_table(index="i", columns="arm", values="r")
    q = d[d.ranker == k].pivot_table(index="i", columns="arm", values="ceil")
    L.append(f"| {k} | {p['100'].mean()*100:.2f} | {p['20T'].mean()*100:.2f} | {p['20x'].mean()*100:.2f} | {fmt(*origin_boot((p['100'] - p['20T']).values))} | "
             f"{fmt(*origin_boot((p['100'] - p['20x']).values))} | {q['100'].mean()*100:.1f}/{q['20T'].mean()*100:.1f}/{q['20x'].mean()*100:.1f} |")
e = d[d.ranker == "pop60"].pivot_table(index="i", columns="arm", values="page_edges")
L.append("\npage edges before T per origin (100 / 20T / 20x): " + "; ".join(f"o{i}: {int(r['100'])}/{int(r['20T'])}/{int(r['20x'])}" for i, r in e.iterrows()))
t = "\n".join(L); print(t); open(os.path.join(os.path.dirname(__file__), "depth_asof.md"), "w").write(t + "\n")
