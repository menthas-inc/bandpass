"""E4 (H27, the clean breadth curve) and E5 (H23-clean, the next population at equal N). 0 calls.

    ml/bin/py research/r2/crawl-clean/e4_breadth.py breadth|nextpop [snapshot-tag]
"""
import os, sys, hashlib
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from clean import *
from world import OUT
import multiprocessing as mp
from concurrent.futures import ProcessPoolExecutor


def rankers():
    named = open(os.path.join(OUT, "e3-named.txt")).read().strip()
    f = pd.read_csv(os.path.join(OUT, "e3-fan.csv")).groupby("ranker").r100.mean()
    best = lambda p: f[[n for n in f.index if n.startswith(p)]].idxmax()
    return list(dict.fromkeys([named, "popall", "pop|w=60", best("rp3"), best("ease")])), named


X = ctx()
RK, NAMED = rankers()
WS = sorted(f for f in X["S"] if X["stratum"][f] == "world")
OFF = {h: sorted(f for f in X["S"] if X["stratum"][f] == "off" + h) for h in ("5+", "2-4", "1")}


def run(args):
    kind, ci, name, N, fans, mins = args
    c = X[kind][ci]
    s = s_T(c.origin)
    adm = admissible_fans(c.origin, fans, s, *(mins or ()))
    G = graph_at(c.origin, adm)
    out = []
    for n, rr in score(G, [c], RK).items():
        hits = int((rr["rank"].astype(float) < 100).sum())
        out.append((kind, ci, c.origin, c.tag, name, N, len(adm), n, hits, len(rr), float(rr.in_universe.mean())))
    return out


def breadth():
    todo = []
    for kind in ("cart", "quarter"):
        for ci, _ in enumerate(X[kind]):
            for sub in range(20):
                o = sorted(WS, key=lambda f: hashlib.md5(f"r2cc-ws{sub}:{f}".encode()).hexdigest())
                todo += [(kind, ci, f"h{sub}", N, o[:N], None) for N in (200, 400, 700)]
            acc = list(WS)
            todo.append((kind, ci, "world", len(WS), list(acc), None))
            for h in ("5+", "2-4", "1"):
                acc += OFF[h]
                todo.append((kind, ci, f"+off{h}", len(acc), list(acc), None))
    rows = []
    with ProcessPoolExecutor(4, mp_context=mp.get_context("fork")) as ex:
        for k, r in enumerate(ex.map(run, todo, chunksize=4)):
            rows += r
            if k % 100 == 0:
                print(k, len(todo), flush=True)
    pd.DataFrame(rows, columns=["kind", "ci", "origin", "tag", "set", "N", "n_adm", "ranker", "hits", "targets", "ceil"]).to_csv(os.path.join(OUT, "e4-breadth.csv"), index=False)


def nextpop(tag="pin"):
    """H23 on the clean universe: admissibility s_T >= 5 for every fan; off 5+ = the sampled off-world fans of the 5+
    cells (on an exploration snapshot the 1,200 next-5+ pages join them through world.py's sample)."""
    global RK
    RK = [r for r in RK if not r.startswith("ease")]   # E5 is read on the named ranker; EASE dropped for time
    if os.environ.get("RK"):                            # amendment 1 (D5): the co-named set's other members, a second pass
        RK = os.environ["RK"].split(";")
    todo = []
    off5 = OFF["5+"]
    for kind in ("cart", "quarter"):
        for ci, c in enumerate(X[kind]):
            s = s_T(c.origin)
            o5 = [f for f in off5 if s.get(f, 0) >= 5]
            w5 = [f for f in WS if s.get(f, 0) >= 5]
            m = len(o5)
            todo.append((kind, ci, "A", m, w5, (5, 5)))
            todo.append((kind, ci, "alone_off", m, o5, (5, 5)))
            for d in range(20):
                R = set(np.random.default_rng(1000 * ci + d + (0 if kind == "cart" else 10 ** 6)).choice(w5, min(m, len(w5)), replace=False))
                base = [f for f in w5 if f not in R]
                todo += [(kind, ci, f"base{d}", m, base, (5, 5)), (kind, ci, f"B{d}", m, base + o5, (5, 5)), (kind, ci, f"alone_ws{d}", m, sorted(R), (5, 5))]
    rows = []
    with ProcessPoolExecutor(4, mp_context=mp.get_context("fork")) as ex:
        for k, r in enumerate(ex.map(run, todo, chunksize=4)):
            rows += r
            if k % 100 == 0:
                print(k, len(todo), flush=True)
    pd.DataFrame(rows, columns=["kind", "ci", "origin", "tag", "set", "N", "n_adm", "ranker", "hits", "targets", "ceil"]).to_csv(os.path.join(OUT, f"e5-nextpop-{tag}.csv"), index=False)


if __name__ == "__main__":
    print("rankers", RK, "named", NAMED, "world", len(WS), {h: len(v) for h, v in OFF.items()}, flush=True)
    {"breadth": breadth, "nextpop": lambda: nextpop(*[a for a in sys.argv[2:] if not a.startswith("--")])}[sys.argv[1]]()
