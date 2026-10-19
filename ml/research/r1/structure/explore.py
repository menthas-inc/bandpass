"""Shape of the pinned snapshot before any ranker runs: populations, cases per cutoff and unit, closeness, degree."""
import sys, time, sqlite3
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from lib import evalkit as ek
SNAP = "data/snapshots/crawl-20261017T184704.db"
t0 = time.time()
W = ek.load_world(SNAP)
print("load", round(time.time() - t0), "s; edges", W.edges.src.value_counts().to_dict(), "pages100", len(W.pages100), "min_shared", W.min_shared)
con = sqlite3.connect(f"file:{SNAP}?mode=ro", uri=True)
q = lambda req: {int(x[0]) for x in con.execute("select json_extract(r.params,'$.fan_id') from responses r join jobs j on j.response_id = r.id where j.requester = ? and r.outcome = 'ok' and r.endpoint='collection_items'", (req,))}
r0 = q("round0-pages100"); rep = q("r0-replay"); bg = q("bg-round0")
print("round0-pages100", len(r0), "r0-replay", len(rep), "bg-round0", len(bg), "bg new", len(bg - r0 - rep))
for T in ("2026-07-01", "2026-04-01", "2026-01-01"):
    for unit in ("album",):
        G = ek.as_of(W, ek.ms(T), unit)
        cs = ek.fan_cases(W, G)
        f = [c.fan for c in cs]
        print(T, unit, "graph", G.X.shape, "cases", len(cs), "r0", sum(x in r0 for x in f), "bg", sum(x in bg for x in f), "replay", sum(x in rep for x in f),
              "targets", sum(len(c.targets) for c in cs), "core2", int((G.pop >= 2).sum()), "core5", int((G.pop >= 5).sum()), round(time.time() - t0))
        # closeness: person's items each fan was listed on before T
        e = W.edges
        had = {k for k, at in W.owned.items() if at < G.T}
        s = e[(e.src == "list") & (e.t < G.T) & e.key.isin(had)].fan.value_counts()
        sc = np.array([s.get(x, 0) for x in f])
        print("  s of cases: quantiles", np.quantile(sc, [0, .25, .5, .75, .9, 1]).tolist(), "s>=3", int((sc >= 3).sum()))
        tg = [G.pop[G.ent_index[t]] if t in G.ent_index else 0 for c in cs for t in c.targets]
        tg = np.array(tg)
        print("  target in-sample degree: 0", (tg == 0).mean().round(3), "1", (tg == 1).mean().round(3), ">=2", (tg >= 2).mean().round(3), ">=3", (tg >= 3).mean().round(3), ">=5", (tg >= 5).mean().round(3))
