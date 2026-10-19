"""D3: the dataset loader's cases against the shared harness's (r2/synthesis/rescore.py RH and RHC, carts.cases_at for TC),
both on the round-3 pin, same population definition (uniform-5000, val bucket, a dated page). 0 calls.

    ml/bin/py --heavy research/r3/dataset/parity.py <W.pkl> <release> harness   # evalkit's cases -> out/harness_*.pkl
    ml/bin/py research/r3/dataset/parity.py <W.pkl> <release> aux                # population and the export's owned set
    ml/bin/py research/r3/dataset/parity.py <W.pkl> <release> compare|export-owned
export-owned: the loader with the export's owned and wishlist in place of the release's (a diagnostic: the pin's crawl of
the person is truncated). W.pkl is evalkit.load_world(pin) unchanged (r3/embed/world.py wrote it).
"""
import csv, dataclasses, gc, hashlib, json, os, pickle, sys, time
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/dataset"); sys.path.insert(0, "/work/research/r2/pop-ship/r2b")
import numpy as np, pandas as pd
from lib import evalkit as ek
import carts, bench

t0 = time.time(); log = lambda *a: print(f"[{time.time() - t0:5.0f}s]", *a, flush=True)
O = "/work/research/r3/dataset/out/"
MODE = sys.argv[3]
out = {}
if MODE in ("harness", "aux"):
    W = pickle.load(open(sys.argv[1], "rb"))
    assert W.name.endswith("crawl-20261018T183556.db"), W.name
    # Lists of releases the person never had are never read by as_of or admissible: dropped to fit memory (same cases).
    keep = (W.edges.src != "list") | W.edges.key.isin(set(W.owned) | set(W.wished))
    W = dataclasses.replace(W, edges=W.edges[keep].reset_index(drop=True)); del keep; gc.collect()
    to = ek.unit_of(W, "album"); mine = {to(k) for k in W.owned}
    U = {int(r["fan_id"]) for r in csv.DictReader(open("/work/data/holdout/holdout-2026-10-18-5000.csv"))}
    fans = {f for f in U if ek.bucket(f) == "val" and f in W.pages100 and f != W.person}
    pickle.dump((fans, dict(W.owned), {k: v for k, v in W.wished.items() if v > 0}), open(O + "harness_aux.pkl", "wb"))
    log("aux saved: population", len(fans), "owned", len(W.owned))


def harness_rh(mode):
    """rescore.py's RH / RHC case construction, verbatim but for the fan set."""
    E0 = W.edges.assign(ent=W.edges.key.map(to))
    P = E0[(E0.src == "p100") & E0.fan.isin(fans)]
    held, cases_spec = set(), []
    CC = carts.fan_carts(W, fans) if mode == "rhc" else {}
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
        cases_spec.append((int(f), sorted(set(g.ent) - set(hid)), hid)); held |= {(int(f), e) for e in hid}
    drop = pd.MultiIndex.from_arrays([E0.fan.astype(int).values, E0.ent.values]).isin(list(held))
    W2 = dataclasses.replace(W, edges=W.edges[~drop].reset_index(drop=True))
    NOW = int(W.edges.t.max()) + 1
    G = ek.as_of(W2, NOW, "album")
    cs = [(f, h, t) for f, h, t in cases_spec if sum(e in G.ent_index for e in h) >= 3]
    return G, cs


def harness_tc(T):
    G = ek.as_of(W, T, "album", strict=True)
    G.excluded = {G.ent_index[e] for e in mine if e in G.ent_index}
    C = carts.fan_carts(W, fans)
    return G, [(c.fan, c.history, c.targets, c.origin) for c in carts.cases_at(W, G, fans, C, to, mine)]


def compare(name, G, hc, s):
    key = (lambda c: (c[0], c[3])) if name.startswith("TC") else (lambda c: c[0])
    H = {key(c): c for c in hc}
    L = {(r.fan, r.origin) if name.startswith("TC") else r.fan: (r.fan, r.history, r.targets) for r in s.cases.itertuples()}
    common = set(H) & set(L)
    same_t = np.mean([set(H[k][2]) == set(L[k][2]) for k in common]) if common else np.nan
    jac = [len(set(H[k][1]) & set(L[k][1])) / max(1, len(set(H[k][1]) | set(L[k][1]))) for k in common]
    gf, lf = set(G.fans), set(s.train.fan)
    ge, le = set(G.ents), set(s.train.ent)
    r = {"harness_cases": len(H), "loader_cases": len(L), "common": len(common),
         "harness_in_loader": len(common) / max(1, len(H)), "loader_in_harness": len(common) / max(1, len(L)),
         "same_targets": float(same_t), "history_jaccard_median": float(np.median(jac)) if jac else None,
         "history_jaccard_mean": float(np.mean(jac)) if jac else None,
         "graph_fans": [len(gf), len(lf), len(gf & lf)], "graph_ents": [len(ge), len(le), len(ge & le)],
         "graph_edges": [int(G.X.nnz), len(s.train)]}
    log(name, json.dumps(r))
    out[name] = r


if MODE == "harness":
    H = {}
    G, hc = harness_rh("rh"); H["RH"] = (set(G.fans), set(G.ents), int(G.X.nnz), hc); del G
    G, hc = harness_rh("rhc"); H["RHC"] = (set(G.fans), set(G.ents), int(G.X.nnz), hc); del G
    for T in ("2026-03-01", "2026-07-01"):
        G, hc = harness_tc(ek.ms(T)); H[f"TC {T}"] = (set(G.fans), set(G.ents), int(G.X.nnz), hc); del G
    pickle.dump(H, open(O + "harness_cases.pkl", "wb"))
    log("harness saved")
elif MODE in ("compare", "export-owned"):
    fans, OWNED, WISHED = pickle.load(open(O + "harness_aux.pkl", "rb"))
    H = pickle.load(open(O + "harness_cases.pkl", "rb"))
    D = bench.load(sys.argv[2])
    if MODE == "export-owned":
        rel = D.t("releases").set_index(["item_type", "item_id"]).album
        def fold(k):
            a = rel.get((k[0], int(k[1:])), pd.NA) if k[0] == "t" else pd.NA
            return f"a{int(a)}" if pd.notna(a) else k
        D.mine = lambda unit="album": (OWNED, WISHED, {fold(k) for k in OWNED})
        P_ = pd.DataFrame({"item_type": [k[0] for k in OWNED], "item_id": [int(k[1:]) for k in OWNED], "purchased": list(OWNED.values())})
        D.person = lambda: P_   # the person's lists (the ego graph's door) from the export's owned set too
    for name, (gf, ge, nnz, hc) in H.items():
        p, T = name.split(" ") if " " in name else (name, None)
        s = D.split(p, population="uniform", bucket="val", T=T)
        G = type("G", (), {"fans": list(gf), "ents": list(ge), "X": type("X", (), {"nnz": nnz})})
        compare(f"{name} [{MODE}]", G, hc, s)
        del s; gc.collect()
    json.dump(out, open(O + f"parity-{MODE}-{os.path.basename(sys.argv[2].rstrip('/'))}.json", "w"), indent=1)
log("done")
