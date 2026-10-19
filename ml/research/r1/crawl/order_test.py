"""Which fan to page next (prereg: bg-round0 order; testbed H9's core reward). Zero calls, pinned snapshot.

Population per pre-ship origin T: the round0-pages100 world sample (a hash 1,000 of the 5,001 graph fans) admissible at T.
Rewards known before the page is fetched, as of T:
  recent  newest membership date (mod_date < T) on a list of an item the person had before T   (bg-round0's new-fan order)
  shared  s_T, the number of such memberships                                                   (the shipped order)
  core    the fan's 20-item export page keys dated before T that 2+ admissible fans hold         (testbed H9)
  random  a hash order
Value of an order at N pages: (a) y, the person's album targets on the fetched pages before T (reach); (b) the person's
R@100 under popularity w=60 on the graph of those N pages plus every as-of list membership of them.
Sensitivity for page truncation (critic 2, issue 6): only fans whose whole collection fits on the page (< 100 items).

    ml/bin/py research/r1/crawl/order_test.py
"""
import sys, hashlib
sys.path.insert(0, "/work/research/r1/crawl")
from common import *
from lib.bpdata import load_export

S = setup()
W, cases = S["W"], S["cases"]
world_s = sorted(requester_fans(SNAP, "round0-pages100") - {W.person})
x = load_export()
p20 = x.edges[x.edges.fan_id.isin(set(world_s))]
p20 = pd.DataFrame({"fan": p20.fan_id.astype(int).values, "key": p20.key.values, "t": [ek._month_end(m) if m == m and m else 0 for m in p20.month]})
p20all = x.edges
p20all = pd.DataFrame({"fan": p20all.fan_id.astype(int).values, "key": p20all.key.values, "t": [ek._month_end(m) if m == m and m else 0 for m in p20all.month]})
npage = S["pe"].groupby("fan").size()
full = set(npage.index[npage < 100])
to = ek.unit_of(W, "album")
le = S["lists_e"]
ORDERS = ("random", "recent", "shared", "core")
rows, rk = [], []
for i, c in enumerate(cases):
    if c.tag != "pre":
        continue
    T = c.origin
    had = {k for k, t in W.owned.items() if t < T}
    L = le[le.key.isin(had) & (le.t < T)]
    sT = L.fan.value_counts()
    adm = [f for f in world_s if f in sT.index]
    recent = L.groupby("fan").t.max()
    pa = p20all[p20all.t < T]
    pa = pa[pa.fan.isin(set(sT.index))]
    deg = pd.concat([pa[["fan", "key"]], L[["fan", "key"]]]).drop_duplicates().groupby("key").fan.nunique()
    dense = set(deg.index[deg >= 2])
    q = p20[(p20.t < T) & p20.key.isin(dense)]
    core = q.groupby("fan").key.nunique()
    tg = set(c.targets)
    pe = S["pe"]
    y = pe[pe.fan.isin(set(adm)) & (pe.t < T)]
    y = y[y.key.map(to).isin(tg)].assign(e=lambda d: d.key.map(to)).groupby("fan").e.nunique()
    for f in adm:
        rows.append((i, f, int(sT[f]), int(recent[f]), int(core.get(f, 0)), int(y.get(f, 0)), f in full, int(hashlib.md5(f"r1-order:{f}".encode()).hexdigest()[:8], 16)))
    # (b) R@100 for the top N by each reward among the admissible world sample
    key = {"random": lambda f: -int(hashlib.md5(f"r1-order:{f}".encode()).hexdigest()[:8], 16), "recent": lambda f: recent[f], "shared": lambda f: sT[f], "core": lambda f: core.get(f, 0)}
    for N in (100, 200):
        if N > len(adm) * 0.8:
            continue
        for o in ORDERS:
            pick = sorted(adm, key=lambda f: (-key[o](f), f))[:N]
            G = graph(S, i, pick, list(had))
            r = rank_rows(G, c, ("pop60", "ease"))
            for kname, rr in r.items():
                rk.append((i, N, o, kname, int((rr["rank"].astype(float) < 100).sum()), int(rr.in_universe.sum()), len(c.targets)))
    print("origin", i, len(adm), "admissible world-sample fans", flush=True)
d = pd.DataFrame(rows, columns=["i", "fan", "sT", "recent", "core", "y", "full", "h"])
d.to_csv(os.path.join(OUT, "order-fans.csv"), index=False)
pd.DataFrame(rk, columns=["i", "N", "order", "ranker", "hits100", "ceil", "ntg"]).to_csv(os.path.join(OUT, "order-rank.csv"), index=False)
print("done")
