"""D6 (prereg addendum 1): RP3* R@100 lost per 1,000 calls removed, by source, on v1p's frozen RH val cases and bench's
own ego graph (lists="person"); the page 10-core edge loss on the same draws. 0 calls.

An edge of the release dies only when every response that carried it is removed. The case fans' own edges are inputs,
never removed (their history is frozen), so only the training graph around them changes. Detail calls (tralbum_details,
band_details) are not ablated: they can only change folding, not edges."""
import json, os, sys, time
sys.path.insert(0, "/work/dataset"); sys.path.insert(0, "/work/research/r3/dataset")
import numpy as np, pandas as pd, bench
from build import kcore
from rank import rp3_recall, boot, fmt

t0 = time.time(); log = lambda *a: print(f"[{time.time() - t0:5.0f}s]", *a, flush=True)
REL, PARTS, FZ = "/work/data/dataset/v1p", "/work/data/dataset/parts", "/work/data/dataset/frozen/r3-v1p-RH.parquet"
DRAWS = int(sys.argv[1]) if len(sys.argv) > 1 else 5
OUT = "/work/research/r3/dataset/out/"
D = bench.load(REL, verify=False)
top, patch = D.manifest["max_response_id"], set(D.manifest.get("patch_response_ids", []))
person = D.person_id
resp = D.t("responses")
src = (resp.requester + ":" + resp.endpoint.str.replace("collection_items", "pages").str.replace("collectors", "lists")).values
NR = int(resp.rid.max()) + 1
F = pd.read_parquet(FZ); cfans = set(F.fan.astype("int64"))


def parts(name, cols):
    fs = sorted(os.listdir(os.path.join(PARTS, name)))
    df = pd.concat([pd.read_parquet(os.path.join(PARTS, name, f), columns=cols) for f in fs if f.endswith(".parquet")], ignore_index=True)
    return df[(df.rid <= top) | df.rid.isin(patch)]


E = D.edges("album", "person")
D.mine()  # warm, then keep only what split(frozen) still reads: 3 GB is the limit
D._t = {"collection": D.t("collection")[D.t("collection").is_person].reset_index(drop=True), "wishlist": D.t("wishlist"),
        "responses": resp}
import gc; gc.collect()
ekey = pd.MultiIndex.from_arrays([E.fan.values, E.key.values, (E.src == "list").values])
c = parts("coll", ["rid", "fan_id", "tralbum_type", "tralbum_id"]).dropna()
c = c[c.fan_id != person]
m = parts("members", ["rid", "item_type", "item_id", "fan_id"]).dropna()
m = m[m.fan_id != person]
rk = pd.MultiIndex.from_arrays([np.r_[c.fan_id.astype("int64").values, m.fan_id.astype("int64").values],
                                np.r_[(c.tralbum_type + c.tralbum_id.astype("int64").astype(str)).values, (m.item_type + m.item_id.astype("int64").astype(str)).values],
                                np.r_[np.zeros(len(c), bool), np.ones(len(m), bool)]])
rrid = np.r_[c.rid.values, m.rid.values].astype(np.int64)
del c, m
eid = ekey.get_indexer(rk)            # each parsed row -> its release edge (-1: not an edge of E)
keep = eid >= 0; eid, rrid = eid[keep], rrid[keep]; del rk, keep
missing = np.bincount(eid, minlength=len(E)) == 0
log("E rows", len(E), "parsed rows mapped", len(eid), "E rows with no carrying row", int(missing.sum()))
assert missing.mean() < 0.001, "provenance does not cover the release's edges"
fixed = E.fan.isin(cfans).values | missing   # case fans' edges are inputs; unmapped rows are never removed
pagef = (E.src == "page").values
fi, _ = pd.factorize(E.fan); ei, _ = pd.factorize(E.ent)


def run(removed):
    alive = fixed | (np.bincount(eid, weights=~removed[rrid], minlength=len(E)) > 0)
    D._edges[("album", "person")] = E[alive]
    s = D.split(frozen=FZ)
    r = rp3_recall(s)
    pa = alive & pagef
    k = kcore(fi[pa], ei[pa], 10)
    D._edges[("album", "person")] = E
    return r, {"graph_fans": int(s.train.fan.nunique()), "graph_edges": len(s.train), "evaluable": float((s.cases.row >= 0).mean()),
               "core10_edges": int(k.sum())}


full_r, full_m = run(np.zeros(NR, bool))
log("full", np.mean(full_r), full_m)
rows = [{"source": "full", "draw": -1, **full_m, "recall": float(np.mean(full_r))}]
per_case = {"full": full_r}
SOURCES = ["bg-ring:lists", "bg-ring:pages", "bg-round0:pages", "holdout:pages", "synthesis-r2:pages", "round0-buyers:lists",
           "synthesis-r1:pages", "synthesis-r0:pages", "round0-pages100:pages"]
for so in SOURCES:
    rids = resp.rid.values[src == so]
    for d in range(DRAWS if len(rids) > 1000 else 1):
        rm = np.zeros(NR, bool); rm[np.random.default_rng(d).choice(rids, 1000, replace=False)] = True
        r, mm = run(rm)
        per_case[f"{so}#{d}"] = r
        rows.append({"source": so, "draw": d, "calls": len(rids), **mm, "recall": float(np.mean(r))})
        log(so, d, rows[-1])
    pd.DataFrame(rows).to_csv(OUT + "d6.csv", index=False)
    np.savez(OUT + "d6_cases.npz", **{k.replace(":", "__").replace("#", "_"): v for k, v in per_case.items()})
log("done")
