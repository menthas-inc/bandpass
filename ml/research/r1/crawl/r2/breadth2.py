"""H21 + H22 (prereg amendment 4): breadth with 20 hash subsets per N under pop60, RP3beta and EASE^R, strict; depth
(world sample 100-item vs 20-item pages), strict and non-strict. Writes one row per (set, origin, ranker) with hits and
targets so micro recall and two-level intervals can be computed by breadth2_report.py. 0 calls.

    docker run ... -e SNAP=... bandpass-ml python research/r1/crawl/r2/breadth2.py [timing]
"""
import sys, hashlib, os, time
sys.path.insert(0, "/work/research/r1/crawl")
from common import *
from lib.bpdata import load_export
import torch
torch.set_num_threads(int(os.environ.get("THREADS", "2")))

S = setup("album"); W = S["W"]
x = load_export()
graph_fans = sorted(set(x.edges.fan_id.astype(int)) - {W.person})
ws = requester_fans("/work/data/snapshots/crawl-20261017T184704.db", "round0-pages100") - {W.person}
p20a = pd.DataFrame({"fan": x.edges.fan_id.astype(int).values, "key": x.edges.key.values,
                     "t": [ek._month_end(m) if m == m and m else 0 for m in x.edges.month], "src": "p20"})
pages = pd.concat([S["pe"][S["pe"].fan.isin(ws)], p20a[~p20a.fan.isin(ws)]])   # breadth.py's pages
le = S["lists_e"]
pre = [(i, c) for i, c in enumerate(S["cases"]) if c.tag == "pre"]
RK = ("pop60", "rp3", "ease")
OUTF = os.path.join(OUT, "breadth2-rows.csv")


def cell(args):
    name, N, strict, fans, pg = args
    e = pd.concat([pg[pg.fan.isin(fans)], le[le.fan.isin(fans)]])
    rows = []
    for i, c in pre:
        G = ek.as_of(W, c.origin, "album", e, strict=strict)
        for k, rr in rank_rows(G, c, RK).items():
            h = 0 if rr is None else int((rr["rank"].astype(float) < 100).sum())
            n = len(c.targets) if rr is None else len(rr)
            ce = 0.0 if rr is None else float(rr.in_universe.mean())
            rows.append((name, N, strict, i, k, h, n, ce, len(G.fans)))
    return rows


def sets():
    yield ("full", 5001, True, set(graph_fans), pages)
    for s in range(20):
        order = sorted(graph_fans, key=lambda f: hashlib.md5(f"r1-breadth{s}:{f}".encode()).hexdigest())
        for N in (1000, 2000, 3500):
            yield (f"hash{s}", N, True, set(order[:N]), pages)
    for strict in (True, False):   # depth: same fans, 100-item vs 20-item
        yield ("ws100", len(ws), strict, ws, pages)
        yield ("ws20", len(ws), strict, ws, p20a)


if __name__ == "__main__":
    if sys.argv[1:] == ["timing"]:
        for a in [s for s in sets() if s[0] in ("full", "hash0")][:2]:
            t0 = time.time(); r = cell(a); print(a[0], a[1], f"{time.time() - t0:.0f}s", r[:3], flush=True)
        sys.exit()
    import multiprocessing as mp
    from concurrent.futures import ProcessPoolExecutor
    todo = list(sets())
    done = set()
    if os.path.exists(OUTF):
        d0 = pd.read_csv(OUTF); done = set(zip(d0.set, d0.N, d0.strict))
    todo = [a for a in todo if (a[0], a[1], a[2]) not in done]
    print(len(todo), "cells to run", flush=True)
    with ProcessPoolExecutor(int(os.environ.get("PROCS", "5")), mp_context=mp.get_context("fork")) as ex:
        for rows in ex.map(cell, todo):
            d = pd.DataFrame(rows, columns=["set", "N", "strict", "i", "ranker", "hits", "targets", "ceil", "fans"])
            d.to_csv(OUTF, mode="a", header=not os.path.exists(OUTF), index=False)
            print(rows[0][:3], flush=True)
