"""Do designval's replay picks (made on snapshot 161037) reproduce on the pinned 184704 lists? And the list order."""
import sys, pickle, time
sys.path.insert(0, "/work/research/r1/crawl")
from common import *
import sim
t0 = time.time()
S = setup()
print("setup", round(time.time() - t0), "s; origins", [str(pd.Timestamp(c.origin, unit="ms").date()) for c in S["cases"]], [len(c.targets) for c in S["cases"]])
le = S["lists_e"].sort_values("t", ascending=False)
lists = {k: list(zip(g.fan.astype(int), g.t.astype(np.int64))) for k, g in le.groupby("key", sort=False)}
RW = sim.World({f: [] for f in set(le.fan.astype(int))}, lists, lambda k: k, S["W"].person, sorted(S["W"].owned.items(), key=lambda z: -z[1]))
res = pickle.load(open(PKL, "rb"))
by = {(r, s, i): b for r, s, i, b in res}
for rule, seed, i in (("shipped", 0, 8), ("lists150", 3, 7), ("pages-first", 1, 5)):
    c = S["cases"][i]
    seeds = [k for k, t in RW.owned if t < c.origin and k in RW.lists]
    assert seeds == S["seeds"][i]
    log, cps = sim.replay(RW, rule, seeds, rng_seed=seed, budget=2000, as_of_ms=c.origin)
    pages = [r[2] for r in log if r[1] == "page"]
    L = [r[2] for r in log if r[1] == "list"]
    for b in (500, 1000, 2000):
        nl, P = by[(rule, seed, i)][b]
        print(rule, seed, i, b, "pages equal", pages[:cps[b][1]] == P, "nlists", nl, cps[b][0], "lists equal", L[:nl] == fetched_lists(rule, seed, seeds, nl))
print("done", round(time.time() - t0), "s")
