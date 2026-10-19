"""RH / RHC splits on the round-3 pin with every crawled fan as a row (training uses everything; the lead's review).
0 calls.  ml/bin/py --heavy research/r3/embed/split.py rh|rhc   -> out/split_<mode>.pkl

Differences from r2/synthesis/rescore.py, on purpose:
- the uniform stratum is the 5,000 holdout (pi 0.0345), not the 2,000 file;
- buckets val AND train are built (val selects, train-bucket confirms); locked never;
- G's rows are every fan with a page, not only fans on a buyer list of the person's items (the ring crawl's fans are
  training data), and every buyer-list membership of a crawled fan is an edge (as_of keeps only the person's items' lists).
Same as rescore: the hidden set per fan uses rescore's seed string, so a fan in both gets the same hidden albums; hidden
(fan, album) pairs are removed from every source; the person's albums are never hidden, never targets, never ranked.
"""
import csv, dataclasses, hashlib, os, pickle, sys, time
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r2/pop-ship/r2b")
import numpy as np, pandas as pd, scipy.sparse as sp
from lib import evalkit as ek
import carts

O = "/work/research/r3/embed/out/"
t0 = time.time(); log = lambda *a: print(f"[{time.time() - t0:6.0f}s]", *a, flush=True)


def strata(W):
    import sqlite3
    pin = os.environ.get("BP_PIN", "/work/data/snapshots/crawl-20261018T183556.db")
    con = sqlite3.connect(f"file:{pin}?mode=ro", uri=True)
    rd = lambda p, k: {int(r[k]): float(r["pi"]) for r in csv.DictReader(open(p))}
    S = {"uniform": rd("/work/data/holdout/holdout-2026-10-18-5000.csv", "fan_id"),
         "R0": {int(f): 0.2 for (f,) in con.execute("select json_extract(r.params,'$.fan_id') from responses r join jobs j on j.response_id = r.id where j.requester = 'round0-pages100' and r.outcome = 'ok' and r.endpoint = 'collection_items'")},
         "ooe": rd("/work/research/r0/replay/out/ego-out-design.csv", "fan_id")}
    out = {}
    for s, d in S.items():
        for f, pi in d.items():
            if f in W.pages100 and f != W.person:
                out.setdefault(f, []).append((s, pi))
    return out


def build(mode, W):
    ST = strata(W)
    fans = {f for f in ST if ek.bucket(f) in ("val", "train")}
    to = ek.unit_of(W, "album"); mine = {to(k) for k in W.owned}
    E0 = W.edges.assign(ent=W.edges.key.map(to))
    P = E0[(E0.src == "p100") & E0.fan.isin(fans)]
    CC = carts.fan_carts(W, fans) if mode == "rhc" else {}
    held, spec = set(), []
    for f, g in P.groupby("fan"):
        ents = sorted(set(g.ent) - mine)
        k = max(2, int(round(0.2 * len(ents))))
        if len(ents) - k < 3:
            continue
        rng = np.random.default_rng(int(hashlib.md5(f"synthesis-r2:{mode}:{f}".encode()).hexdigest()[:8], 16))
        if mode == "rh":
            hid = sorted(rng.choice(ents, k, replace=False).tolist())
        else:
            cs_ = [sorted({to(x) for x in keys} - mine) for _, keys in CC.get(int(f), [])]
            hid = set()
            for j in rng.permutation(len(cs_)):
                if len(hid) >= k:
                    break
                hid |= set(cs_[j])
            hid = sorted(hid)
            if len(ents) - len(hid) < 3 or len(hid) < 2:
                continue
        spec.append((int(f), sorted(set(g.ent) - set(hid)), hid)); held |= {(int(f), e) for e in hid}
    drop = pd.MultiIndex.from_arrays([E0.fan.astype(int).values, E0.ent.values]).isin(list(held))
    e = W.edges[~drop]
    crawled = set(e.fan[e.src != "list"].unique())
    e = e[e.fan.isin(crawled)].copy()
    e.loc[e.src == "list", "src"] = "L"           # as_of keeps "list" rows of the person's items only; "L" rows always
    W2 = dataclasses.replace(W, edges=e.reset_index(drop=True))
    NOW = int(W.edges.t.max()) + 1
    adm = ek.admissible
    ek.admissible = lambda W_, t, strict=False: crawled   # every crawled fan is a row
    G = ek.as_of(W2, NOW, "album"); ek.admissible = adm
    G.excluded = {G.ent_index[x] for x in mine if x in G.ent_index}
    cs = [ek.Case(f, h, t, G.fan_index.get(f, -1), NOW, ek.bucket(f)) for f, h, t in spec if sum(x in G.ent_index for x in h) >= 3]
    log(mode, "dropped", int(drop.sum()), "G fans", len(G.fans), "ents", len(G.ents), "edges", G.X.nnz, "cases", len(cs),
        {b: sum(c.tag == b for c in cs) for b in ("val", "train")}, "targets", sum(len(c.targets) for c in cs))
    return G, cs, ST, W2


if __name__ == "__main__":
    W = pickle.load(open(O + "W.pkl", "rb"))
    mode = sys.argv[1]
    G, cs, ST, W2 = build(mode, W)
    deg = np.asarray(G.X.sum(0)).ravel()
    log("albums deg>=2", int((deg >= 2).sum()), "deg>=5", int((deg >= 5).sum()), "deg>=10", int((deg >= 10).sum()))
    sys.path.insert(0, "/work/research/r2/pop-ship"); import pops
    Wp = dataclasses.replace(W2, edges=W2.edges[W2.edges.src != "L"])   # pop60m counts page edges only, as in rescore
    p60 = pops.page_count(Wp, G, 60)
    pickle.dump({"G": G, "cases": cs, "strata": ST, "pop60m": p60}, open(O + f"split_{mode}.pkl", "wb"), protocol=5)
    log("saved")
