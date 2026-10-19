"""D7 (prereg addendum 1): (a) sibling leak under lists="all"; (b) RP3* R@100 lists="all" minus "person", paired on the
frozen v1p RH val cases and TC 2026-07-01. 0 calls."""
import json, sys, time
sys.path.insert(0, "/work/dataset"); sys.path.insert(0, "/work/research/r3/dataset")
import numpy as np, pandas as pd, bench
from rank import rp3_recall, boot, fmt

t0 = time.time(); log = lambda *a: print(f"[{time.time() - t0:5.0f}s]", *a, flush=True)
FZ = "/work/data/dataset/frozen/r3-v1p-"
D = bench.load("/work/data/dataset/v1p", verify=False)
res = {}
# (a) sibling leak: a hidden album target aX, and a surviving list membership of the same fan on a track whose album is X
# in the tracks table but whose entity is not aX (it does not fold), or a hidden unfolded track tY with a membership of Y's album
F = pd.read_parquet(FZ + "RH.parquet")
held = {(int(f), e) for f, t in zip(F.fan, F.targets) for e in t}
E = D.edges("album", "all")
L = E[(E.src == "list") & E.fan.isin(set(F.fan))]
L = L[~pd.MultiIndex.from_arrays([L.fan.values, L.ent.values]).isin(pd.MultiIndex.from_tuples(list(held)))]   # what survives
t2a = D.t("tracks").set_index("track_id").album_id
tk = L.key.str[0] == "t"
sib_alb = ("a" + L.key[tk].str[1:].astype("int64").map(t2a).astype("Int64").astype(str))
s1 = {(f, a) for f, a, e in zip(L.fan[tk], sib_alb, L.ent[tk]) if a != "a<NA>" and a != e} & held
hidden_t = [(f, e) for f, e in held if e[0] == "t"]
ya = {(f, "a" + str(int(t2a[int(e[1:])]))) for f, e in hidden_t if int(e[1:]) in t2a.index}
memb = set(zip(L.fan, L.key))
s2 = {x for x in ya if x in memb}
res["D7a"] = {"hidden_targets": len(held), "album_targets_with_unfolded_track_membership": len(s1),
              "track_targets": len(hidden_t), "track_targets_whose_album_is_a_membership": len(s2),
              "leak_share": (len(s1) + len(s2)) / len(held)}
log("D7a", res["D7a"])
del L, E; D._edges.pop(("album", "all"), None)
# (b) the knob, paired on the same frozen cases
for name in ("RH", "TC-2026-07-01"):
    a = rp3_recall(D.split(frozen=FZ + f"{name}.parquet", lists="person"))
    D._edges.clear()
    sb = D.split(frozen=FZ + f"{name}.parquet", lists="all")
    b = rp3_recall(sb)
    D._edges.clear()
    res[f"D7b {name}"] = {"person": float(np.nanmean(a)), "all": float(np.nanmean(b)), "all_minus_person": boot(b - a),
                          "graph_edges_all": len(sb.train), "cases": int(np.isfinite(a).sum())}
    log("D7b", name, "person", np.nanmean(a), "all", np.nanmean(b), "all - person", fmt(boot(b - a)))
    del sb
json.dump(res, open("/work/research/r3/dataset/out/d7.json", "w"), indent=1)
log("done")
