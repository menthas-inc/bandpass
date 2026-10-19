"""Critic 1: who carries breadth's hits at N=5,000 (strict)? For each hit target, the fans counted in its pop60 window,
their as-of shared count, their shared count on items the person bought at or after T, and whether they sit on the
target's own buyer list (the per-list selection path the evidence standard says to remove)."""
import sys
sys.path.insert(0, "/work/research/r1/crawl")
from common import *
from lib.bpdata import load_export
S = setup("album"); W = S["W"]
print("min_shared", W.min_shared)
x = load_export()
graph_fans = sorted(set(x.edges.fan_id.astype(int)) - {W.person})
ws = requester_fans("/work/data/snapshots/crawl-20261017T184704.db", "round0-pages100") - {W.person}
p20 = x.edges[~x.edges.fan_id.isin(ws)]
p20 = pd.DataFrame({"fan": p20.fan_id.astype(int).values, "key": p20.key.values, "t": [ek._month_end(m) if m == m and m else 0 for m in p20.month], "src": "p20"})
pages = pd.concat([S["pe"][S["pe"].fan.isin(ws)], p20])
le = S["lists_e"]; pick = set(graph_fans)
e = pd.concat([pages[pages.fan.isin(pick)], le[le.fan.isin(pick)]])
L = W.edges[W.edges.src == "list"]
to = ek.unit_of(W, "album")
fs = x.fans.set_index(x.fans.fan_id.astype(int)) if "fan_id" in x.fans else None
print("export fans cols", list(x.fans.columns)[:12])
tot = {"hits": 0, "fans": 0, "on_target_list": 0, "only_future_above": 0}
for i, c in enumerate(S["cases"]):
    if c.tag != "pre": continue
    G = ek.as_of(W, c.origin, "album", e, strict=True)
    rr = rank_rows(G, c, ("pop60",))["pop60"]
    hits = rr[rr["rank"].astype(float) < 100]
    if not len(hits): continue
    T = c.origin
    had = {k for k, at in W.owned.items() if at < T}
    fut = {k for k, at in W.owned.items() if at >= T}
    sh_T = L[(L.t < T) & L.key.isin(had)].groupby("fan").key.nunique()
    sh_cur = L[L.key.isin(set(W.owned))].groupby("fan").key.nunique()
    sh_fut = L[L.key.isin(fut)].groupby("fan").key.nunique()
    Tm = G.Tm.tocoo(); m = Tm.data >= T - 60 * 86_400_000
    for _, h in hits.iterrows():
        ent = h["target"]
        j = G.ent_index[ent]
        fans = [G.fans[r] for r, cc, ok in zip(Tm.row, Tm.col, m) if ok and cc == j]
        tkeys = {k for k in fut if to(k) == ent}
        tl = set(L.fan[L.key.isin(tkeys)])
        print(f"origin {i} {pd.Timestamp(T, unit='ms').date()} target {ent} rank {h['rank']} pop60 {len(fans)}")
        for f in fans:
            print(f"   fan {f}: shared as-of {int(sh_T.get(f, 0))}, current {int(sh_cur.get(f, 0))}, on future items' lists {int(sh_fut.get(f, 0))}, on target's list {f in tl}, world-sample {f in ws}")
            tot["fans"] += 1; tot["on_target_list"] += f in tl
        tot["hits"] += 1
print(tot)
