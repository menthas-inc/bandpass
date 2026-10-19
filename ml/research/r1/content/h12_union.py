"""Exploratory, not registered: does H12's slot add hits that popularity's next 100 slots would not? Union of pop top-100 and the
slot's top-100, against pop top-200, per pre-ship origin, origin-level bootstrap."""
import sys, runpy
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
src = open("/work/research/r1/content/h12.py").read().replace("top = set(lst[:100]); tg = set(c.targets)", "top = set(lst[:100]); tg = set(c.targets); SLOT[c.origin] = top")
g = {"SLOT": {}, "__name__": "h12"}
exec(compile(src, "h12.py", "exec"), g)
P, SLOT = g["P"], g["SLOT"]
rows = []
for o, x in P.groupby("origin"):
    tg = set(x.target); p100 = set(x.target[x["rank"] < 100]); p200 = set(x.target[x["rank"] < 200])
    s = SLOT[o] & tg
    rows.append((o, len(tg), len(p100), len(s), len(s & p100), len(p100 | s), len(p200)))
X = pd.DataFrame(rows, columns=["origin", "n", "pop100", "slot", "overlap", "union", "pop200"])
print(X.to_string(index=False))
d = ((X.union - X.pop200) / X.n).values
bs = np.random.default_rng(0).choice(d, (10000, len(d))).mean(1)
print(f"union(pop100, slot100) - pop200: {100 * d.mean():.2f} [{100 * np.quantile(bs, .025):.2f}, {100 * np.quantile(bs, .975):.2f}] points of R; hits {X.union.sum()} vs {X.pop200.sum()}; slot hits {X.slot.sum()}, of them in pop top-100 {X.overlap.sum()}")
