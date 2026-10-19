"""Critic 2: where H21's 1k -> 5k gain lives. The 5,001 graph fans' pages are mixed: the hash 1,000 world sample has
100-item pages (they reach back before T), the other ~4,000 the export's 20-item pages (mostly after T for old origins).
Cells, strict, pre-ship: all 5,001 fans' memberships with (A) world-sample pages only, (B) the 20-item pages only,
(C) no pages; and (D) the world sample alone (H22's ws100). Compared with full (3.11 under rp3)."""
import sys
sys.path.insert(0, "/work/research/r1/crawl")
from common import *
from lib.bpdata import load_export
RANKERS["popall"] = lambda G, H: bl.popularity(G, H, [-1], None)
S = setup("album"); W = S["W"]
x = load_export()
graph_fans = set(x.edges.fan_id.astype(int)) - {W.person}
ws = requester_fans("/work/data/snapshots/crawl-20261017T184704.db", "round0-pages100") - {W.person}
p20a = pd.DataFrame({"fan": x.edges.fan_id.astype(int).values, "key": x.edges.key.values, "t": [ek._month_end(m) if m == m and m else 0 for m in x.edges.month], "src": "p20"})
pw, p20 = S["pe"][S["pe"].fan.isin(ws)], p20a[~p20a.fan.isin(ws)]
le = S["lists_e"]; lall = le[le.fan.isin(graph_fans)]; lws = le[le.fan.isin(ws)]
cells = {"full": [pw, p20, lall], "A_wspages": [pw, lall], "B_20pages": [p20, lall], "C_nopages": [lall], "D_wsonly": [pw, lws]}
rows = []
for name, parts in cells.items():
    e = pd.concat(parts)
    for i, c in enumerate(S["cases"]):
        if c.tag != "pre":
            continue
        G = ek.as_of(W, c.origin, "album", e, strict=True)
        pre_edges = int(((pd.concat(parts[:-1]).t < c.origin).sum()) if len(parts) > 1 else 0)
        for k, rr in rank_rows(G, c, ("pop60", "popall", "rp3")).items():
            rows.append((name, i, k, 0 if rr is None else int((rr["rank"].astype(float) < 100).sum()), len(c.targets) if rr is None else len(rr), pre_edges))
    print(name, flush=True)
d = pd.DataFrame(rows, columns=["cell", "i", "ranker", "hits", "targets", "page_edges_preT"]); d["r"] = d.hits / d.targets
d.to_csv(os.path.join(os.path.dirname(__file__), "breadth_decomp.csv"), index=False)
L = ["| cell | pop60 | popall | rp3 | rp3 hits | page edges before T (sum over origins) |", "|---|---|---|---|---|---|"]
for name in cells:
    g = d[d.cell == name]
    L.append(f"| {name} | " + " | ".join(f"{g[g.ranker == k].r.mean()*100:.2f}" for k in ("pop60", "popall", "rp3")) + f" | {g[g.ranker == 'rp3'].hits.sum()} | {g[g.ranker == 'rp3'].page_edges_preT.sum()} |")
F = d[(d.cell == "full") & (d.ranker == "rp3")].sort_values("i").r.values
for name in ("A_wspages", "B_20pages", "D_wsonly"):
    x_ = F - d[(d.cell == name) & (d.ranker == "rp3")].sort_values("i").r.values
    L.append(f"\nrp3 full - {name}: {fmt(*origin_boot(x_))}")
t = "\n".join(L); print(t); open(os.path.join(os.path.dirname(__file__), "breadth_decomp.md"), "w").write(t + "\n")
