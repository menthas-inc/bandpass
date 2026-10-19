"""Critic 2: the fixed 012 (no appended targets) on H4's R0 holdout carts at three recent cutoffs, against pop60m. 0 calls."""
import pickle, sys
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r2/pop-ship"); sys.path.insert(0, "/work/research/r2/pop-ship/r2b")
import numpy as np, pandas as pd
from lib import evalkit as ek
from lib.port012 import Port012, TRAIN_CANDIDATES
import pops, carts
W = pickle.load(open("/work/research/r2/pop-ship/world.pkl", "rb"))
ST = carts.strata(W, "/work/data/snapshots/crawl-20261017T222218.db", ("R0",))
fans = {f for f in ST if ek.bucket(f) == "val"}
C = carts.fan_carts(W, fans); to = ek.unit_of(W, "album"); mine = {to(k) for k in W.owned}
rows = []
for T in [ek.ms(t) for t in ("2026-05-01", "2026-07-01", "2026-09-01")]:
    G = ek.as_of(W, T, "album", strict=True); G.excluded = {G.ent_index[e] for e in mine if e in G.ent_index}
    cs = carts.cases_at(W, G, fans, C, to, mine)
    H = G.hist([c.history for c in cs]); sv = [c.self_row for c in cs]
    rows.append(ek.evaluate(G, cs, pops.scores("pop60m", W, G, H, sv), "pop60m").assign(T=T))
    m = Port012(W, G, W.follows, served=True, split="bucket")
    m.train_rows = [(m._rows(f, h, w, TRAIN_CANDIDATES, [], None), tgt, wt) for f, h, w, tgt, wt in m.cases]
    m.fit(0.01, 120); m.wish = []; m.social_ent = np.zeros_like(m.social_ent)
    print(pd.Timestamp(T, unit="ms").date(), len(cs), "carts; nofill w", dict(zip(m.names, np.round(m.w, 2))), flush=True)
    for k in range(0, len(cs), 50):
        rows.append(ek.evaluate(G, cs[k:k + 50], m.scores(cs[k:k + 50]), "012s-nofill").assign(T=T))
R = pd.concat(rows); R.to_parquet("/work/research/r2/pop-ship/out/critic2_nofill_h4.parquet")
M = pd.DataFrame({n: ek.case_metrics(g).set_index(["fan", "origin"])["recall@100"] for n, g in R.groupby("ranker")}).dropna()
fan = M.index.get_level_values(0).values; fc, fi = pd.factorize(fan); d = (M["pop60m"] - M["012s-nofill"]).values
rng = np.random.default_rng(0); B = []
for _ in range(2000):
    k = np.bincount(rng.integers(0, len(fi), len(fi)), minlength=len(fi))[fc]; B.append(100 * (d * k).sum() / k.sum())
print(f"R0 holdout, {len(fi)} fans {len(M)} carts: pop60m {100*M.pop60m.mean():.2f}, 012s-nofill {100*M['012s-nofill'].mean():.2f}; pop60m - nofill {100*d.mean():+.2f} [{np.quantile(B,.025):+.2f}, {np.quantile(B,.975):+.2f}]")
