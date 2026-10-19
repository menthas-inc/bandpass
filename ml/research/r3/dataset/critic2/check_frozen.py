"""Critic 2: is the frozen RH case really frozen across releases? (1) case-fan graph rows beyond frozen history;
(2) entity fold drift of frozen targets/history v1p -> v2; (3) fan-paired live-vs-live comparator; (4) paired delta with
history query (case fan's own new list edges out). 0 calls."""
import gc, json, sys
sys.path.insert(0, "/work/dataset"); sys.path.insert(0, "/work/research/r3/dataset")
import numpy as np, pandas as pd, bench
from rank import rp3_recall, boot, fmt
FZ = "/work/data/dataset/frozen/r3-v1p-RH.parquet"
F = pd.read_parquet(FZ); F["history"] = F.history.map(list); F["targets"] = F.targets.map(list)
res = {}

def extra_rows(s):
    h = {int(f): set(x) for f, x in zip(F.fan, F.history)}
    g = s.train[s.train.fan.isin(set(h))]
    ext = g[[e not in h[int(f)] for f, e in zip(g.fan, g.ent)]]
    return {"case_fans_with_extra": int(ext.fan.nunique()), "extra_ents": len(ext)}

def keymap(D):
    E = D.edges("album", "person"); P = E[E.src == "page"].drop_duplicates("key")
    return pd.Series(P.ent.values, index=P.key.values)

A = bench.load("/work/data/dataset/v1p", verify=False)
sa = A.split(frozen=FZ)
res["v1p_extra"] = extra_rows(sa)
ra_row = rp3_recall(sa); ra_his = rp3_recall(sa, query="history")
entsA = set(sa.train.ent); kmA = keymap(A)
live_a_targets = None
del A, sa; gc.collect()
B = bench.load("/work/data/dataset/v2", verify=False)
sb = B.split(frozen=FZ)
res["v2_extra"] = extra_rows(sb)
rb_row = rp3_recall(sb); rb_his = rp3_recall(sb, query="history")
entsB = set(sb.train.ent)
T = [e for t in F.targets for e in t]; H = [e for h in F.history for e in h]
res["targets_in_graph"] = {"v1p": float(np.mean([e in entsA for e in T])), "v2": float(np.mean([e in entsB for e in T]))}
res["history_in_graph"] = {"v1p": float(np.mean([e in entsA for e in H])), "v2": float(np.mean([e in entsB for e in H]))}
kmB = keymap(B); com = kmA.index.intersection(kmB.index)
res["fold_drift_keys"] = {"common_keys": len(com), "ent_changed": int((kmA[com].values != kmB[com].values).sum())}
del sb; gc.collect()
lb = B.split("RH", population="uniform", bucket="val")
rc = rp3_recall(lb)
# fan-paired live comparison (same fans, redrawn targets)
la = dict(zip(F.fan.astype(int), ra_row)); lc = dict(zip(lb.cases.fan.astype(int), rc))
fans = sorted(set(la) & set(lc))
res["live_fan_paired"] = boot(np.array([lc[f] - la[f] for f in fans])); res["live_fan_paired_n"] = len(fans)
res["frozen_paired_row"] = boot(rb_row - ra_row)
res["frozen_paired_history"] = boot(rb_his - ra_his)
res["means"] = {"v1p_row": float(np.nanmean(ra_row)), "v1p_hist": float(np.nanmean(ra_his)), "v2_row": float(np.nanmean(rb_row)),
                "v2_hist": float(np.nanmean(rb_his)), "v2_live": float(np.nanmean(rc))}
print(json.dumps(res, indent=1))
json.dump(res, open("/work/research/r3/dataset/critic2/check_frozen.json", "w"), indent=1)
