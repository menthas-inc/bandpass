"""Does v0's page reward (held lists naming the fan, at pick time) predict what the page adds? Logged picks only."""
import sys, csv; sys.path.insert(0, "/work/research/r3/density")
import numpy as np, pandas as pd, dg
W = dg.world(); E = W["E"]; EP = E[E.src != "list"]
pair = EP[["fan", "ent"]].drop_duplicates(); hold = pair.groupby("ent").size()
lg = pd.read_csv("/work/data/policies/ring/log.csv"); lg = lg[lg.kind == "page"].drop_duplicates("key"); lg["fan"] = lg.key.astype(np.int64)
P = EP[EP.req == "bg-ring"].drop_duplicates(["fan", "ent"])
P = P.assign(h=hold.reindex(P.ent).values - 1)
v = P.groupby("fan").agg(edges=("ent", "size"), held2=("h", lambda s: (s >= 2).sum()), held10=("h", lambda s: (s >= 10).sum()), meanh=("h", "median"),
                          y26=("t", lambda s: (pd.to_datetime(s, unit="ms").dt.year == 2026).mean()))
m = lg.merge(v, left_on="fan", right_index=True)
m["bin"] = pd.qcut(m.reward.rank(method="first"), 5, labels=False)
print(m.groupby("bin").agg(reward=("reward", "median"), n=("fan", "size"), edges=("edges", "mean"), held2=("held2", "mean"), held10=("held10", "mean"), median_holders=("meanh", "mean"), share2026=("y26", "mean")).round(2).to_string())
print("spearman reward vs held2", round(m.reward.corr(m.held2, method="spearman"), 3), " vs edges", round(m.reward.corr(m.edges, method="spearman"), 3), " vs median holders", round(m.reward.corr(m.meanh, method="spearman"), 3))
