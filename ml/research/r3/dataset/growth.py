"""D4: what 1,000 calls of each crawl source buy, at the current state (prereg D4), and the dataset's growth curve. 0 calls.

    ml/bin/py research/r3/dataset/growth.py <release dir> <parts dir> [draws]

Each response is one call, attributed to the first job that holds it. For each source (requester x endpoint) with at least
1,000 calls, 1,000 of its calls are removed at random (seeded draws) and the loss is measured:
  (a) usable RH cases: design fans with a pi (train and val buckets) with at least 5 page albums not the person's;
  (b) reachable RH targets: those fans' RH-hidden albums (bench's seeds) held by at least one other fan's page;
  (c) the 10-core of the page graph; (d) the 10-core of pages plus buyer memberships.
An edge is lost only when every response that carried it is removed.
"""
import os, sys, time
sys.path.insert(0, "/work/dataset")
import numpy as np, pandas as pd
import bench
from build import kcore

t0 = time.time(); log = lambda *a: print(f"[{time.time() - t0:5.0f}s]", *a, flush=True)
REL, PARTS = sys.argv[1], sys.argv[2]
DRAWS = int(sys.argv[3]) if len(sys.argv) > 3 else 20
OUT = "/work/research/r3/dataset/out/"; os.makedirs(OUT, exist_ok=True)
D = bench.load(REL, verify=False)
top = D.manifest["max_response_id"]; person = D.person_id
resp = D.t("responses")
src = (resp.requester + ":" + resp.endpoint.str.replace("collection_items", "pages").str.replace("collectors", "lists")).values
NR = int(resp.rid.max()) + 1
rel = D.t("releases")
t2a_a = rel[rel.item_type == "a"].set_index("item_id").album
t2a_t = rel[rel.item_type == "t"].set_index("item_id").album


def ent_code(ty, iid):
    """Album id when the item folds to an album, else minus the track id (album and track ids never mix)."""
    iid = pd.Series(np.asarray(iid, dtype="int64"))
    ty = np.asarray(ty)
    a = np.where(ty == "a", iid.values, iid.map(t2a_t).fillna(-1).astype("int64").values)
    return np.where(a > 0, a, -iid.values)


def parts(name, cols):
    fs = sorted(os.listdir(os.path.join(PARTS, name)))
    df = pd.concat([pd.read_parquet(os.path.join(PARTS, name, f), columns=cols) for f in fs], ignore_index=True)
    return df[df.rid <= top]


def edge_table(rid, f, e):
    """rows (rid, edge) and the distinct edges (f, e) with codes; e is an int entity code."""
    key = pd.MultiIndex.from_arrays([f, e])
    eid, uniq = pd.factorize(key)
    return pd.DataFrame({"rid": rid, "edge": eid}), pd.DataFrame({"f": uniq.get_level_values(0), "e": uniq.get_level_values(1)})


c = parts("coll", ["rid", "fan_id", "tralbum_type", "tralbum_id", "purchased"]).dropna()
c = c[c.tralbum_type.isin(["a", "t"]) & (c.fan_id != person)]
P, PE = edge_table(c.rid.values, c.fan_id.astype("int64").values, ent_code(c.tralbum_type.values, c.tralbum_id.values)); del c
m = parts("members", ["rid", "item_type", "item_id", "fan_id"]).dropna()
m = m[m.fan_id != person]
M, ME = edge_table(m.rid.values, m.fan_id.astype("int64").values, ent_code(m.item_type.values, m.item_id.values)); del m
log("page edges", len(PE), "rows", len(P), "membership edges", len(ME), "rows", len(M))
# one code space for fans and entities across both graphs
fcode = pd.Index(pd.unique(np.r_[PE.f.values, ME.f.values]))
ecode = pd.Index(pd.unique(np.r_[PE.e.values, ME.e.values]))
for X in (PE, ME):
    X["fi"] = fcode.get_indexer(X.f.values); X["ei"] = ecode.get_indexer(X.e.values)
NE = len(ecode)
U = pd.concat([PE[["fi", "ei"]].assign(kind=0, k=np.arange(len(PE))), ME[["fi", "ei"]].assign(kind=1, k=np.arange(len(ME)))], ignore_index=True)
UK0 = U.kind.values == 0
ukey = U.fi.values.astype(np.int64) * NE + U.ei.values

# design fans (train and val; never locked) and their RH hidden targets, drawn once on the full data with bench's seeds
_, _, mine = D.mine("album")
des = D.t("designs"); des = des[des.unit == "fan"].drop_duplicates("id")
dfans = np.array(sorted({int(f) for f in des.id if bench.bucket(f) in ("train", "val") and f != person}))
name = lambda e: f"a{e}" if e > 0 else f"t{-e}"
mine_codes = {int(x[1:]) if x[0] == "a" else -int(x[1:]) for x in mine}
PEd = PE[PE.f.isin(dfans) & ~PE.e.isin(mine_codes)]
hid = []
for f, g in PEd.groupby("f"):
    es = sorted({name(e) for e in g.e})
    k = max(2, int(round(0.2 * len(es))))
    if len(es) - k < 3:
        continue
    for e in bench._seed("rh", int(f)).choice(es, k, replace=False):
        hid.append((int(f), int(e[1:]) if e[0] == "a" else -int(e[1:])))
H = pd.DataFrame(hid, columns=["f", "e"])
H["fi"] = fcode.get_indexer(H.f.values); H["ei"] = ecode.get_indexer(H.e.values)
hkey = H.fi.values.astype(np.int64) * NE + H.ei.values
pkey = PE.fi.values.astype(np.int64) * NE + PE.ei.values
d_mask = PE.f.isin(dfans).values & ~PE.e.isin(mine_codes).values
log("design fans", len(dfans), "with RH cases", H.f.nunique(), "hidden targets", len(H))


def metrics(removed: np.ndarray) -> dict:
    pa = np.bincount(P.edge.values, weights=~removed[P.rid.values], minlength=len(PE)) > 0
    ma = np.bincount(M.edge.values, weights=~removed[M.rid.values], minlength=len(ME)) > 0
    n = np.bincount(PE.fi.values[pa & d_mask], minlength=len(fcode))
    ok_f = n >= 5
    deg = np.bincount(PE.ei.values[pa], minlength=NE)
    hk = H[ok_f[H.fi.values]]
    own = np.isin(hk.fi.values.astype(np.int64) * NE + hk.ei.values, pkey[pa])
    reach = int((deg[hk.ei.values] - own > 0).sum())
    k1 = kcore(PE.fi.values[pa], PE.ei.values[pa], 10)
    ua = np.empty(len(U), bool); ua[UK0] = pa[U.k.values[UK0]]; ua[~UK0] = ma[U.k.values[~UK0]]
    _, first = np.unique(ukey[ua], return_index=True)
    uf, ue = U.fi.values[ua][first], U.ei.values[ua][first]
    k2 = kcore(uf, ue, 10)
    return {"cases": int(ok_f.sum()), "reach": reach, "targets": len(hk), "page_edges": int(pa.sum()),
            "core10_fans": int(np.unique(PE.fi.values[pa][k1]).size), "core10_albums": int(np.unique(PE.ei.values[pa][k1]).size), "core10_edges": int(k1.sum()),
            "ucore10_fans": int(np.unique(uf[k2]).size), "ucore10_albums": int(np.unique(ue[k2]).size), "ucore10_edges": int(k2.sum())}


full = metrics(np.zeros(NR, bool)); log("full", full)
rows = [{"source": "full", "draw": -1, "calls": len(resp), **full}]
for cut in list(range(5000, top, 5000)) + [top]:
    rm = np.zeros(NR, bool); rm[cut + 1:] = True
    r = metrics(rm); rows.append({"source": "prefix", "draw": cut, "calls": int((resp.rid <= cut).sum()), **r}); log("prefix", cut, r)
pd.DataFrame(rows).to_csv(OUT + "growth.csv", index=False)
counts = pd.Series(src).value_counts()
log("sources", counts.to_dict())
for s, n in counts.items():
    if n < 1000:
        continue
    rids = resp.rid.values[src == s]
    for d in range(DRAWS):
        rm = np.zeros(NR, bool)
        rm[np.random.default_rng(d).choice(rids, 1000, replace=False)] = True
        rows.append({"source": s, "draw": d, "calls": int(n), **metrics(rm)})
    log(s, n, "done", rows[-1])
    pd.DataFrame(rows).to_csv(OUT + "growth.csv", index=False)
log("done")
