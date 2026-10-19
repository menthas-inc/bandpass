"""Critic 1 (POST HOC, review only): is fix-012's new-band gap a ranking-quality gap or a slot-allocation artefact?
Both 012f and RP3 scored with every album of a history band masked out (discovery list), against new-band targets only;
plus the unmasked lists on new-band targets (reproduces fix-012's split) and the number of known-band albums each puts
in its top 100. Train-bucket uniform fans, RH or RHC, 0 calls.
    ml/bin/py research/r3/fix-012/critic1/restricted.py rh|rhc   -> critic1/restricted_<mode>.parquet"""
import dataclasses, gc, pickle, sys
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r3/fix-012")
sys.path.insert(0, "/work/research/r2/pop-ship"); sys.path.insert(0, "/work/research/r2/pop-ship/r2b")
import numpy as np, pandas as pd
from lib import evalkit as ek, baselines as bl
import score as SC

mode = sys.argv[1]
W = pickle.load(open(SC.WPKL, "rb")); ST, design = SC.strata(W)
fans = {f for f, v in ST.items() if ek.bucket(f) == "val" or (ek.bucket(f) == "train" and any(s == "uniform" for s, _ in v))}
to = ek.unit_of(W, "album"); mine = {to(k) for k in W.owned}
spec, drop = SC.rh_cases(W, fans, mode, to, mine)
W2 = dataclasses.replace(W, edges=W.edges[~drop].reset_index(drop=True)); NOW = int(W.edges.t.max()) + 1
del W, drop; gc.collect()
G = ek.as_of(W2, NOW, "album"); G.excluded = {G.ent_index[e] for e in mine if e in G.ent_index}
cs = [ek.Case(f, h, t, G.fan_index.get(f, -1), NOW, "") for f, h, t in spec if sum(e in G.ent_index for e in h) >= 3]
tr = {f for f, v in ST.items() if ek.bucket(f) == "train" and any(s == "uniform" for s, _ in v)}
cs = [c for c in cs if c.fan in tr]
print(mode, "train-uniform cases", len(cs), flush=True)
m = SC.fit012(W2, G, design); print("012f w", np.round(m.w, 3), flush=True)
m.train_rows = None
band = pd.factorize(G.attrs["band"].values)[0]
bandv = G.attrs["band"].values
pop = np.maximum(G.pop, 1).astype(np.float32)
H = G.hist([c.history for c in cs])
rows, slots = [], []
for k in range(0, len(cs), 50):
    ck, Hk = cs[k:k + 50], H[k:k + 50]
    S = {"012f": m.scores(ck, {})}
    r0 = np.asarray(bl.rp3beta(G, Hk, [c.self_row for c in ck], 0.5, 0.0))
    S["rp3b0.25"], S["rp3b0.2"] = r0 / pop ** 0.25, r0 / pop ** 0.2
    del r0
    hb = [set(band[Hk[i].indices].tolist()) for i in range(len(ck))]
    known = np.stack([np.isin(band, list(b)) for b in hb])
    newc = [dataclasses.replace(c, targets=[t for t in c.targets if t in G.ent_index and band[G.ent_index[t]] not in hb[i]]) for i, c in enumerate(ck)]
    keep = [i for i, c in enumerate(newc) if c.targets]
    for name, s in S.items():
        s = np.asarray(s, np.float32)
        # known-band albums in the top 100 of the unmasked list (history and the person's items excluded, as evaluate does)
        for i, c in enumerate(ck):
            v = s[i].astype(np.float64).copy(); v[Hk[i].indices] = -np.inf; v[list(G.excluded)] = -np.inf
            top = np.argsort(-v, kind="stable")[:100]; top = top[v[top] > 0]
            slots.append((name, c.fan, len(top), int(known[i, top].sum())))
        if keep:
            sub = [newc[i] for i in keep]
            rows.append(ek.evaluate(G, sub, s[keep], name).assign(list="unmasked"))
            sm = s[keep].copy(); sm[known[keep]] = 0
            rows.append(ek.evaluate(G, sub, sm, name).assign(list="masked"))
    if k % 500 == 0:
        print("cases", k + len(ck), flush=True)
pd.concat(rows).to_parquet(f"/work/research/r3/fix-012/critic1/restricted_{mode}.parquet")
pd.DataFrame(slots, columns=["ranker", "fan", "top_n", "known_in_top"]).to_parquet(f"/work/research/r3/fix-012/critic1/slots_{mode}.parquet")
print("done", flush=True)
