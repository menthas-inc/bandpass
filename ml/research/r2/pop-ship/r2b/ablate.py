"""H6 (prereg addendum 3): which served input collapses 012s, and the supporter-total gap. 0 calls.
    ml/bin/py research/r2/pop-ship/r2b/ablate.py fan|person   -> out/h6_<which>.parquet, out/h6_<which>_fits.json
Person: the 55 pre-ship carts since 2021, strict, graph universe, wished-before-T never ranked (as H2). Fan: R0 T1 val, 90 d."""
import json, os, pickle, sqlite3, sys, time
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r2/pop-ship"); sys.path.insert(0, "/work/research/r2/pop-ship/r2b")
import numpy as np, pandas as pd
from lib import evalkit as ek
from lib.port012 import Port012, SERVED
import pops, extra
which = sys.argv[1]
D = "/work/research/r2/pop-ship/out/"
t0 = time.time(); log = lambda *a: print(f"[{time.time() - t0:6.0f}s]", *a, flush=True)
W = pickle.load(open("/work/research/r2/pop-ship/world.pkl", "rb"))
sup, _ = extra.load(W)
split = "bucket" if which == "fan" else "hash"
V = {"012p": dict(served=False), "012s": dict(served=True, split=split)}
for k in ("wish", "prow", "pageonly", "socialcut"):
    V[f"012s-no{k}"] = dict(served=SERVED - {k}, split=split)
if which == "person":
    V["012s-bucket"] = dict(served=True, split="bucket")
V["012s-sup"] = dict(served=True, split=split, sup=False)
V["012s-supT"] = dict(served=True, split=split, sup=True)


def fit(G, kw):
    kw = dict(kw); s = kw.pop("sup", None)
    pop = None if s is None else extra.ent_sup(W, G, sup, asof=s)
    return Port012(W, G, W.follows, pop=pop, **kw).fit(0.01, 120)


rows, fits = [], []
if which == "fan":
    con = sqlite3.connect("file:/work/data/snapshots/crawl-20261017T222218.db?mode=ro", uri=True)
    R0 = {int(f) for (f,) in con.execute("select json_extract(r.params,'$.fan_id') from responses r join jobs j on j.response_id = r.id where j.requester = 'round0-pages100' and r.outcome = 'ok' and r.endpoint='collection_items'")}
    G = ek.as_of(W, ek.ms("2026-07-01"), "album", strict=True)
    cs = [c for c in ek.fan_cases(W, G) if c.fan in R0]
    H = G.hist([c.history for c in cs]); sv = [c.self_row for c in cs]
    rows.append(ek.evaluate(G, cs, pops.scores("pop60m", W, G, H, sv), "pop60m"))
    for n, kw in V.items():
        m = fit(G, kw)
        rows.append(ek.evaluate(G, cs, m.scores(cs, {}), n))
        fits.append({"v": n, "T": G.T, "cases": len(m.cases), "person_case": any(c[0] == -1 for c in m.cases), "w": dict(zip(m.names, map(float, m.w)))})
        log(n, fits[-1]["cases"])
else:
    part = D + "h6_person.parquet.part"
    if os.path.exists(part):
        rows = [pd.read_parquet(part)]; fits = json.load(open(part + ".json"))
    done = set(rows[0].origin) if rows else set()
    for G, c in ek.person_cases(W, "album", origins=ek.cart_origins(W, "2021-01-01"), strict=True, post_ship=False):
        if c.origin in done:
            continue
        to = ek.unit_of(W, "album")
        wi = [G.ent_index[to(k)] for k, at in W.wished.items() if 0 < at < c.origin and to(k) in G.ent_index]
        H = G.hist([c.history])
        sc = {"pop60m": np.array(pops.scores("pop60m", W, G, H, [-1]))}
        for n, kw in V.items():
            m = fit(G, kw)
            sc[n] = m.scores([c])
            fits.append({"v": n, "T": c.origin, "cases": len(m.cases), "person_case": any(x[0] == -1 for x in m.cases), "w": dict(zip(m.names, map(float, m.w)))})
        for n, s in sc.items():
            s = np.array(s); s[:, wi] = 0
            rows.append(ek.evaluate(G, [c], s, n))
        pd.concat(rows).to_parquet(part); json.dump(fits, open(part + ".json", "w"))
        log(pd.Timestamp(c.origin, unit="ms").date(), len(c.targets))
pd.concat(rows).to_parquet(D + f"h6_{which}.parquet"); json.dump(fits, open(D + f"h6_{which}_fits.json", "w"))
log("done")
