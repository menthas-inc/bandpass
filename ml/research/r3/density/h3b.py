"""H3b (prereg): a case's own second page as extra history; pages-only graph; paired on cases with a second page."""
import sys; sys.path.insert(0, "/work/research/r3/density")
import numpy as np, pandas as pd, dg
W = dg.world(); E, cases, NOW, mine = W["E"], W["cases"], W["NOW"], W["mine"]
eid = {e: i for i, e in enumerate(W["ents"])}
PI = pd.read_parquet(dg.OUT + "probe_items.parquet")
pr = PI.assign(ent=PI.album.map(eid)).dropna(subset=["ent"]).groupby("fan").ent.apply(lambda s: np.unique(s.values.astype(int)))
src = {}
for c in cases:
    if c.deep is None and c.fan in pr.index:
        c.deep = np.setdiff1d(pr[c.fan], np.concatenate([c.hist, c.tgt])); src[c.fan] = "r3-density probe"
    elif c.deep is not None:
        src[c.fan] = "pin"
dc = [c for c in cases if c.deep is not None and len(c.deep)]
print("cases with a second page", len(dc), pd.Series(src).value_counts().to_dict(), "mean extra albums", round(np.mean([len(c.deep) for c in dc]), 1), "mean history", round(np.mean([len(c.hist) for c in dc]), 1))
EP = E[E.src != "list"]
out = []
for deep in (False, True):
    g = dg.graph(EP, dc, len(W["ents"]), deep_hist=deep)
    out.append(dg.score(g, dc, NOW, mine, rankers=("pop", "RP3*", "rp3")).assign(deep=deep))
A, B = out[0].set_index("fan"), out[1].set_index("fan").loc[out[0].fan]
for r in ("RP3*", "rp3", "pop"):
    d = (B[r] - A[r]).values
    print(f"{r}: first page only {A[r].mean()*100:.2f}, with the second page {B[r].mean()*100:.2f}, paired {dg.fmt(dg.boot_mean(d))}")
d = ((B["RP3*"] - B["pop"]) - (A["RP3*"] - A["pop"])).values
print("delta(RP3* - pop) change", dg.fmt(dg.boot_mean(d)), " per 10 extra history albums", round(d.mean() * 100 / np.mean([len(c.deep) for c in dc]) * 10, 3))
pd.concat(out).to_parquet(dg.OUT + "h3b.parquet")
