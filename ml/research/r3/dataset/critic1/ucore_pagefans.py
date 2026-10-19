"""D4(d) restated on the graph the loader can build: the union 10-core over fans WITH a page only (bench drops list-only
fans even with lists='all'). Loss per 1,000 calls for bg-ring lists vs bg-ring pages, 5 draws. 0 calls."""
import os, sys
sys.path.insert(0, "/work/dataset")
import numpy as np, pandas as pd, bench
from build import kcore
REL, PARTS = "/work/data/dataset/v1", "/work/data/dataset/parts"
D = bench.load(REL, verify=False); top = D.manifest["max_response_id"]; person = D.person_id
resp = D.t("responses")
src = (resp.requester + ":" + resp.endpoint.str.replace("collection_items", "pages").str.replace("collectors", "lists")).values
NR = int(resp.rid.max()) + 1
rel = D.t("releases"); t2a = rel[rel.item_type == "t"].set_index("item_id").album
def code(ty, iid):
    iid = pd.Series(np.asarray(iid, dtype="int64")); ty = np.asarray(ty)
    a = np.where(ty == "a", iid.values, iid.map(t2a).fillna(-1).astype("int64").values)
    return np.where(a > 0, a, -iid.values)
def parts(name, cols):
    fs = sorted(os.listdir(os.path.join(PARTS, name)))
    df = pd.concat([pd.read_parquet(os.path.join(PARTS, name, f), columns=cols) for f in fs], ignore_index=True)
    return df[df.rid <= top]
c = parts("coll", ["rid", "fan_id", "tralbum_type", "tralbum_id", "purchased"]).dropna()
c = c[c.tralbum_type.isin(["a", "t"]) & (c.fan_id != person)]
pf = np.unique(c.fan_id.astype("int64").values)
m = parts("members", ["rid", "item_type", "item_id", "fan_id"]).dropna(); m = m[m.fan_id != person]
R = pd.concat([pd.DataFrame({"rid": c.rid.values, "f": c.fan_id.astype("int64").values, "e": code(c.tralbum_type.values, c.tralbum_id.values), "k": 0}),
               pd.DataFrame({"rid": m.rid.values, "f": m.fan_id.astype("int64").values, "e": code(m.item_type.values, m.item_id.values), "k": 1})], ignore_index=True)
del c, m
R["page_fan"] = np.isin(R.f.values, pf)
fi, _ = pd.factorize(R.f); ei, _ = pd.factorize(R.e)
R["fi"], R["ei"] = fi, ei
eid, _ = pd.factorize(pd.MultiIndex.from_arrays([fi, ei])); R["edge"] = eid
NE = eid.max() + 1
first = R.drop_duplicates("edge")[["edge", "fi", "ei", "page_fan"]].set_index("edge").sort_index()
def core(removed, page_only):
    alive = np.bincount(R.edge.values, weights=~removed[R.rid.values], minlength=NE) > 0
    if page_only: alive &= first.page_fan.values
    return int(kcore(first.fi.values[alive], first.ei.values[alive], 10).sum())
full = {p: core(np.zeros(NR, bool), p) for p in (False, True)}
print("union 10-core edges, all fans", full[False], "page fans only", full[True], flush=True)
for s in ("bg-ring:lists", "bg-ring:pages", "round0-buyers:lists"):
    rids = resp.rid.values[src == s]
    L = {False: [], True: []}
    for d in range(5):
        rm = np.zeros(NR, bool); rm[np.random.default_rng(d).choice(rids, 1000, replace=False)] = True
        for p in (False, True): L[p].append(full[p] - core(rm, p))
    print(s, "loss per 1,000: all fans", np.mean(L[False]), [min(L[False]), max(L[False])], "| page fans only", np.mean(L[True]), [min(L[True]), max(L[True])], flush=True)
