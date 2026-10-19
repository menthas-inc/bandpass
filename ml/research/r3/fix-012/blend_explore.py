"""POST HOC, EXPLORATORY (written after D1 and D3 were read; not a test): does RP3 (alpha 0.5, b 0.2) plus 012's
own-band term recover 012's top-20 lead without its RHC loss? Val uniform only; the train bucket stays clean for a
registered test in round 4.   ml/bin/py research/r3/fix-012/blend_explore.py      -> out/blend_<mode>.parquet

score = log1p(1e4 * rp3 / max rp3) + w * log1p(history albums by the candidate's band), the form of 012's walk and
ownBand features; w in WS. Candidates: what RP3 reaches plus every album of the history's bands (012's pool rule
without its 30-a-band cap)."""
import pickle, sys
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from lib import evalkit as ek, baselines as bl
D = "/work/research/r3/fix-012/out/"
WS = (0.0, 0.5, 1.0, 2.0, 4.0)
S = pd.read_parquet(D + "strata.parquet")
val = set(S[(S.bucket == "val") & (S.stratum == "uniform")].fan)
for mode in sys.argv[1:] or ["rh", "rhc"]:
    G, cs = pickle.load(open(D + f"{mode}_Gcs.pkl", "rb"))
    cs = [c for c in cs if c.fan in val]
    band = pd.factorize(G.attrs["band"].values)[0]
    pop = np.maximum(G.pop, 1).astype(np.float32)
    H = G.hist([c.history for c in cs]); rows = []
    for k in range(0, len(cs), 50):
        ck, Hk = cs[k:k + 50], H[k:k + 50]
        r = np.asarray(bl.rp3beta(G, Hk, [c.self_row for c in ck], 0.5, 0.0)) / pop ** 0.2
        r = np.log1p(1e4 * r / np.maximum(r.max(1, keepdims=True), 1e-30))
        nb = np.zeros_like(r)
        for i in range(len(ck)):
            cnt = np.bincount(band[Hk[i].indices], minlength=band.max() + 1)
            nb[i] = np.log1p(cnt[band])
        for w in WS:
            s = r + w * nb
            s[(r <= 0) & (nb <= 0)] = 0
            rows.append(ek.evaluate(G, ck, s, f"rp3b.2+band{w}"))
    R = pd.concat(rows); R.to_parquet(D + f"blend_{mode}.parquet")
    M = pd.concat({n: ek.case_metrics(g).set_index(["fan", "origin"])[["recall@100", "recall@20", "ndcg@20"]] for n, g in R.groupby("ranker")}, axis=1)
    fans = M.index.get_level_values(0).values; fc, fi = pd.factorize(fans); rng = np.random.default_rng(0)
    K = [np.bincount(rng.integers(0, len(fi), len(fi)), minlength=len(fi))[fc] for _ in range(2000)]
    print(f"\n{mode} val uniform, {len(M)} cases (exploratory)")
    for w in WS:
        n = f"rp3b.2+band{w}"; out = []
        for m in ("recall@100", "recall@20", "ndcg@20"):
            d = 100 * (M[(n, m)] - M[("rp3b.2+band0.0", m)]).values; B = [(d * q).sum() / q.sum() for q in K]
            out.append(f"{m} {100 * M[(n, m)].mean():.2f} ({d.mean():+.2f} [{np.quantile(B, .025):+.2f}, {np.quantile(B, .975):+.2f}])")
        print(f"- w {w}: " + "; ".join(out), flush=True)
