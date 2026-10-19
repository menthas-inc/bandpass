"""H23 (prereg amendment 4): is a page of the population paged next (current overlap 5+, not in the graph) worth as much
for the person's ranking as a page of a graph fan? Exploration snapshot 194849 (synthesis-r0's offworld-overlap-5+
design pages landed). Admissibility: as-of s_T >= 5 for every fan. Per pre-ship origin, m = offworld-5+ fans admissible:
  A    = all admissible graph fans (pages as breadth.py)
  base = A minus m random admissible world-sample fans (D draws)
  B    = base + the m offworld-5+ fans
  alone_off / alone_ws = the m offworld-5+ fans alone / the m removed world-sample fans alone
Also targets per page (y before T) for the two groups. 0 calls.
"""
import sys, os, csv, hashlib
sys.path.insert(0, "/work/research/r1/crawl")
from common import *
from lib.bpdata import load_export
import torch
torch.set_num_threads(int(os.environ.get("THREADS", "2")))
D = int(os.environ.get("DRAWS", "10"))
S = setup("album"); W = S["W"]
x = load_export()
graph_fans = set(x.edges.fan_id.astype(int)) - {W.person}
ws = requester_fans("/work/data/snapshots/crawl-20261017T184704.db", "round0-pages100") - {W.person}
off5 = {int(r["id"]) for r in csv.DictReader(open("/work/research/r0/synthesis/design-r0.csv")) if r["stratum"] == "offworld-overlap-5+"}
pe = S["pe"]; have100 = set(pe.fan.unique())
off5 &= have100
p20 = W.edges[W.edges.src == "p20"]
pages = pd.concat([pe[pe.fan.isin(ws | off5)], p20[p20.fan.isin(graph_fans - ws)]])
le = S["lists_e"]
pre = [(i, c) for i, c in enumerate(S["cases"]) if c.tag == "pre"]
to = ek.unit_of(W, "album")
print(f"off5 with pages {len(off5)}, overlap with graph {len(off5 & graph_fans)}, ws {len(ws)}", flush=True)
RK = ("pop60", "rp3", "ease")


def sT(c):
    had = {k for k, t in W.owned.items() if t < c.origin}
    m = le[le.key.isin(had) & (le.t < c.origin)]
    return m.fan.value_counts()


def score(c, fans):
    e = pd.concat([pages[pages.fan.isin(fans)], le[le.fan.isin(fans)]])
    G = ek.as_of(W, c.origin, "album", e)
    out = []
    for k, rr in rank_rows(G, c, RK).items():
        out.append((k, 0 if rr is None else int((rr["rank"].astype(float) < 100).sum()), len(c.targets) if rr is None else len(rr),
                    0.0 if rr is None else float(rr.in_universe.mean()), len(G.fans)))
    return out


def job(args):
    i, d = args
    c = S["cases"][i]; s = sT(c)
    ok = set(s.index[s >= 5])
    offT, wsT, gT = sorted(off5 & ok), sorted(ws & ok), graph_fans & ok
    m = len(offT)
    rows = []
    if d < 0:   # the draw-free arms
        for arm, F in (("A", gT), ("alone_off", set(offT))):
            rows += [(i, d, arm, m, *r) for r in score(c, F)]
        tg = set(c.targets)
        for grp, F in (("off5", offT), ("ws", wsT)):   # targets per page before T
            q = pe[pe.fan.isin(F) & (pe.t < c.origin)]
            y = q.assign(e=q.key.map(to)).loc[lambda z: z.e.isin(tg)].groupby("fan").e.nunique().reindex(F, fill_value=0)
            rows.append((i, d, f"y_{grp}", len(F), "y", float(y.sum()), len(F), float(np.mean([s[f] for f in F])) if F else 0.0, 0))
        return rows
    R = set(np.random.default_rng(1000 * i + d).choice(wsT, min(m, len(wsT)), replace=False))
    base = gT - R
    for arm, F in (("base", base), ("B", base | set(offT)), ("alone_ws", R)):
        rows += [(i, d, arm, m, *r) for r in score(c, F)]
    return rows


if __name__ == "__main__":
    import multiprocessing as mp
    from concurrent.futures import ProcessPoolExecutor
    f = os.path.join(OUT, "nextpop-rows.csv")   # appended per job so an OOM-killed worker loses one job, not the run
    done = set(map(tuple, pd.read_csv(f)[["i", "draw"]].drop_duplicates().values)) if os.path.exists(f) else set()
    jobs = [(i, d) for i, _ in pre for d in range(-1, D) if (i, d) not in done]
    print(len(jobs), "jobs", flush=True)
    with ProcessPoolExecutor(int(os.environ.get("PROCS", "2")), mp_context=mp.get_context("fork")) as ex:
        for r in ex.map(job, jobs):
            pd.DataFrame(r, columns=["i", "draw", "arm", "m", "ranker", "hits", "targets", "ceil", "fans"]).to_csv(f, mode="a", header=not os.path.exists(f), index=False)
            print(r[0][:4], flush=True)
