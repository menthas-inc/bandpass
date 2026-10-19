"""H14a (prereg.md): the thinned-sample downstream test. Each rule's picks thinned to the 1,000 round0-pages100 fans,
graph = their pages + their memberships in the rule's fetched lists, as of each origin; the person's album R@100.
Also the volume null (same count of admissible world-sample fans, uniform) and the chance control. 0 calls.

    ml/bin/py research/r1/crawl/h14a.py
"""
import sys, pickle, time
from concurrent.futures import ProcessPoolExecutor
import multiprocessing as mp
sys.path.insert(0, "/work/research/r1/crawl")
from common import *

S = {}


def init():
    S.update(setup())
    S["world_s"] = requester_fans(SNAP, "round0-pages100") - {S["W"].person}
    W = S["W"]
    S["adm"] = [sorted(ek.admissible(W, c.origin) & S["world_s"]) for c in S["cases"]]


def job(a):
    rule, seed, i, by = a
    c = S["cases"][i]
    out = []
    for b, (nl, P) in by.items():
        F = [f for f in P if f in S["world_s"]]
        L = fetched_lists(rule, seed, S["seeds"][i], nl)
        rng = np.random.default_rng(int(__import__("hashlib").md5(f"{rule}:{seed}:{i}:{b}".encode()).hexdigest()[:8], 16))
        pool = S["adm"][i]
        null = list(rng.choice(pool, min(len(F), len(pool)), replace=False)) if F else []
        for variant, fans in (("rule", F), ("null", null)):
            G = graph(S, i, fans, L)
            rr = rank_rows(G, c)
            for k, r in rr.items():
                hit = 0 if r is None else int((r["rank"].astype(float) < 100).sum())
                ceil = 0 if r is None else int(r.in_universe.sum())
                out.append((rule, seed, i, c.tag, b, variant, k, hit, ceil, len(c.targets), len(fans), len(G.ents) if G.ents else 0))
            if variant == "rule" and rule == "shipped" and b == 2000 and seed == 0:
                X = ek.shuffle_X(G, 0)
                H = G.hist([c.history])
                for k, s in (("pop60", bl.popularity(G, H, [-1], 60)), ("rp3", bl.rp3beta(G, H, [-1], 0.5, 0.0, X=X))):
                    r = ek.evaluate(G, [c], s, k)
                    out.append((rule, seed, i, c.tag, b, "shuffled", k, int((r["rank"].astype(float) < 100).sum()), int(r.in_universe.sum()), len(c.targets), len(fans), len(G.ents)))
    return out


def main():
    t0 = time.time()
    res = pickle.load(open(PKL, "rb"))
    init()
    with ProcessPoolExecutor(8, mp_context=mp.get_context("fork")) as ex:
        rows = [r for part in ex.map(job, res) for r in part]
    d = pd.DataFrame(rows, columns=["rule", "seed", "i", "tag", "b", "variant", "ranker", "hits100", "ceil", "ntg", "nfans", "ents"])
    d.to_csv(os.path.join(OUT, "h14a-rows.csv"), index=False)
    print(f"done {time.time() - t0:.0f}s, {len(d)} rows")


if __name__ == "__main__":
    main()
