"""Size of a crawl that fetches exactly what each rule picks at chosen origins (crawl proposal, after critique-1).
ml/bin/py research/r0/replay/crawlsize.py"""
import os, pickle, sqlite3, json, sys
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
res = pickle.load(open(os.path.join(OUT, "designval-album-replays.pkl"), "rb"))
conn = sqlite3.connect("file:/work/data/snapshots/crawl-20261017T161037.db?mode=ro", uri=True)
have = {int(json.loads(p)["fan_id"]) for (p,) in conn.execute("select params from responses where endpoint = 'collection_items' and outcome = 'ok'")}
for origins in ([7, 8, 9], [5, 6, 7, 8, 9], list(range(10))):
    for b in (1000, 2000):
        u = {}
        for rule, seed, i, by in res:
            if seed == 0 and i in origins:
                u.setdefault(rule, set()).update(by[b][1])
        allf = set().union(*u.values())
        print(f"origins {origins} budget {b}: union {len(allf)}, new {len(allf - have)}; per rule new " + ", ".join(f"{r} {len(s - have)}" for r, s in u.items()))
