"""Prereg addendum 1, H5: BLEND = RP3 (alpha 0.5, b 0.2) + 1.0 x own-band, fixed, on train-bucket uniform fans (and val
uniform beside it) under RH and RHC (the dumped graphs) and TC (the six strict cutoffs). 0 calls.
    ml/bin/py research/r3/fix-012/blend_test.py rh|rhc|tc    -> out/<mode>_blend.parquet, out/tc_<T>_blend.parquet
Rows align with score.py's by (fan, origin, target); analyse.py reads them as ranker "blend"."""
import os, pickle, sys
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r3/fix-012")
import numpy as np, pandas as pd
from lib import evalkit as ek, baselines as bl
D = "/work/research/r3/fix-012/out/"
W_BAND, B = 1.0, 0.2
S = pd.read_parquet(D + "strata.parquet")
keep = set(S[S.stratum == "uniform"].fan)


def blend_rows(G, cs):
    band = pd.factorize(G.attrs["band"].values)[0]
    pop = np.maximum(G.pop, 1).astype(np.float32)
    H = G.hist([c.history for c in cs]); rows = []
    for k in range(0, len(cs), 50):
        ck, Hk = cs[k:k + 50], H[k:k + 50]
        r = np.asarray(bl.rp3beta(G, Hk, [c.self_row for c in ck], 0.5, 0.0)) / pop ** B
        r = np.log1p(1e4 * r / np.maximum(r.max(1, keepdims=True), 1e-30))
        nb = np.zeros_like(r)
        for i in range(len(ck)):
            nb[i] = np.log1p(np.bincount(band[Hk[i].indices], minlength=band.max() + 1)[band])
        s = r + W_BAND * nb; s[(r <= 0) & (nb <= 0)] = 0
        rows.append(ek.evaluate(G, ck, s, "blend"))
    return pd.concat(rows)


mode = sys.argv[1]
if mode in ("rh", "rhc"):
    G, cs = pickle.load(open(D + f"{mode}_Gcs.pkl", "rb"))
    blend_rows(G, [c for c in cs if c.fan in keep]).to_parquet(D + f"{mode}_blend.parquet")
else:
    import score as SC, carts
    W = pickle.load(open(SC.WPKL, "rb")); ST, design = SC.strata(W)
    fans = {f for f, v in ST.items() if ek.bucket(f) == "val" or (ek.bucket(f) == "train" and any(s == "uniform" for s, _ in v))}
    to = ek.unit_of(W, "album"); mine = {to(k) for k in W.owned}
    C = carts.fan_carts(W, fans)
    for T in SC.TC_T:
        p = D + f"tc_{T}_blend.parquet"
        if os.path.exists(p):
            continue
        G = ek.as_of(W, T, "album", strict=True); G.excluded = {G.ent_index[e] for e in mine if e in G.ent_index}
        cs = [c for c in carts.cases_at(W, G, fans, C, to, mine) if c.fan in keep]
        blend_rows(G, cs).assign(T=T).to_parquet(p); print("tc", T, len(cs), flush=True)
print("done", flush=True)
