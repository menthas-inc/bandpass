"""H2: nested fan samples (1/16 .. 1), cases fixed, pages only; plus H1-post (k-cores with a frozen candidate universe).
    ml/bin/py h2.py [h2|h1post]"""
import sys; sys.path.insert(0, "/work/research/r3/density")
import numpy as np, pandas as pd, scipy.sparse as sp, time
import dg
t0 = time.time(); log = lambda *a: print(f"[{time.time()-t0:5.0f}s]", *a, flush=True)
MODE = sys.argv[2] if len(sys.argv) > 2 else "rh"
W = dg.world(mode="rh", buckets=("train",)) if MODE == "train" else dg.world(mode=MODE); E, cases, NOW, mine = W["E"], W["cases"], W["NOW"], W["mine"]
EP = E[E.src != "list"]
g0 = dg.graph(EP, cases, len(W["ents"]))
_, U10, _ = dg.kcore(g0["X"], 10)          # the frozen reference universe: the full pages graph's 10-core albums
what = sys.argv[1] if len(sys.argv) > 1 else "h2"
out, dens = [], []
if what == "h1post":
    for k in (1, 2, 3, 5, 10):
        g = g0
        if k > 1:
            fk, ek, _ = dg.kcore(g0["X"], k); fk[g0["case_row"]] = True
            X = (sp.diags(fk.astype(np.float32)) @ g0["X"] @ sp.diags(ek.astype(np.float32))).tocsr(); X.eliminate_zeros()
            keepf = set(g0["fans"][fk[:len(g0["fans"])]].tolist()); e = g0["E"]; e = e[e.fan.isin(keepf) & ek[e.ent.values]]
            g = {"X": X, "fans": g0["fans"], "case_row": g0["case_row"], "E": e}
        s = dg.score(g, cases, NOW, mine, cand=U10).assign(k=k); out.append(s)
        log("k", k, s.drop(columns="fan").mean().round(4).to_dict())
    pd.concat(out).to_parquet(dg.OUT + "h1post.parquet"); sys.exit()
cf = {c.fan for c in cases}
h = {f: dg.md5(f"r3-density-h2:{f}") for f in EP.fan.unique()}
for frac in (1 / 16, 1 / 8, 1 / 4, 1 / 2, 1):
    keep = {f for f, v in h.items() if v < frac or f in cf}
    g = dg.graph(EP[EP.fan.isin(keep)], cases, len(W["ents"]))
    d = dg.density(g["X"]); d["frac"] = frac; d["U10_reach"] = float(np.mean([ (np.asarray(g["X"].sum(0)).ravel()[c.tgt[U10[c.tgt]]] > 0).mean() if U10[c.tgt].any() else np.nan for c in cases])); dens.append(d)
    log("frac", frac, d)
    a = dg.score(g, cases, NOW, mine, sub=U10).assign(frac=frac, cand="all")
    b = a if MODE == "train" else dg.score(g, cases, NOW, mine, cand=U10).assign(frac=frac, cand="U10")
    out += [a] if MODE == "train" else [a, b]
    log("frac", frac, a.drop(columns=["fan", "cand"]).mean().round(4).to_dict(), "" if MODE == "train" else b.drop(columns=["fan", "cand"]).mean().round(4).to_dict())
pd.concat(out).to_parquet(dg.OUT + f"h2{'' if MODE == 'rh' else '_' + MODE}.parquet"); pd.DataFrame(dens).to_csv(dg.OUT + f"h2_density{'' if MODE == 'rh' else '_' + MODE}.csv", index=False)
log("done")
