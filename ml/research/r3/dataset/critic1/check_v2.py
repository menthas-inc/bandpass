"""Critic 1: (1) v2 RH cases against the harness's pin cases; (2) lists='all' target leak: hidden page edges whose own
buyer-list membership survives under a different entity string. 0 calls."""
import pickle, sys, gc
sys.path.insert(0, "/work/dataset")
import numpy as np, pandas as pd, bench
O = "/work/research/r3/dataset/out/"
H = pickle.load(open(O + "harness_cases.pkl", "rb"))
hc = {c[0]: c for c in H["RH"][3]}
del H; gc.collect()
D = bench.load("/work/data/dataset/v2", verify=False)
s = D.split("RH")
L = {r.fan: r for r in s.cases.itertuples()}
common = set(hc) & set(L)
same = np.mean([set(hc[f][2]) == set(L[f].targets) for f in common])
print("v2 vs harness(pin) RH: harness", len(hc), "v2", len(L), "common", len(common), "identical targets", round(float(same), 4))
# which differ because the fan's page changed between the pin and v2?
held = {(r.fan, e) for r in s.cases.itertuples() for e in r.targets}
fans = set(L)
del s; gc.collect()
# (2) leak check under lists='all'
c = D.t("collection"); c = c[~c.is_person & c.purchased.notna() & c.fan_id.isin(fans)]
to = D.unit_map("album")
C = pd.DataFrame({"fan": c.fan_id.astype("int64").values, "item_type": c.item_type.values, "item_id": c.item_id.astype("int64").values, "pent": to(c).values})
m = D.t("memberships"); m = m[m.fan_id.isin(fans) & m.mod_date.notna()]
r = D.t("releases").set_index(["item_type", "item_id"])
meta = r.reindex(pd.MultiIndex.from_frame(m[["item_type", "item_id"]]))
mm = pd.DataFrame({"item_type": m.item_type.values, "item_id": m.item_id.values, "album": meta.album.values, "band_id": meta.band_id.values, "label_id": meta.label_id.values})
M = pd.DataFrame({"fan": m.fan_id.astype("int64").values, "item_type": m.item_type.values, "item_id": m.item_id.astype("int64").values, "lent": to(mm).values})
J = C.merge(M, on=["fan", "item_type", "item_id"])
J["hidden"] = [(f, e) in held for f, e in zip(J.fan, J.pent)]
J["lent_hidden"] = [(f, e) in held for f, e in zip(J.fan, J.lent)]
leak = J[J.hidden & ~J.lent_hidden]
print("population fans", len(fans), "page-list pairs", len(J), "of hidden targets", int(J.hidden.sum()), "surviving under another ent", len(leak), "fans", leak.fan.nunique())
# a fan's list membership of a track/album whose page key differs (album on page, track on list) is a sibling, not the same key
m2 = M.merge(C[["fan", "pent"]], left_on=["fan", "lent"], right_on=["fan", "pent"], how="left")
print("hidden targets total", len(held), "with any list membership of the same release key", int(J.hidden.sum()))
# sibling leak: list memberships of tracks of a hidden album, folding to the album id via releases
