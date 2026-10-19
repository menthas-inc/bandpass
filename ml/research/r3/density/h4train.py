"""H4-train: the deciding comparison at 1,500 calls on train-bucket uniform cases (confirmation, nothing fitted). From H4-v1: ring1 (v1) replayed like H4 (75% uniform ring-1 pages in hash order, 25% second pages in hash order). H4:
replay of logged crawl orders at equal budgets from a common base B0, pages plus list memberships (prereg.md).
0 calls.  ml/bin/py h4.py"""
import sys, csv; sys.path.insert(0, "/work/research/r3/density")
import numpy as np, pandas as pd, time, glob
import dg
t0 = time.time(); log = lambda *a: print(f"[{time.time()-t0:5.0f}s]", *a, flush=True)
W = dg.world(buckets=("train",)); E, cases, NOW, mine = W["E"], W["cases"], W["NOW"], W["mine"]
cf = {c.fan for c in cases}
R = pd.concat([pd.read_parquet(f) for f in sorted(glob.glob(dg.OUT + "resp-*.parquet"))])
ringR = R[R.requester == "bg-ring"]
page_rid = dict(zip(ringR.fan[ringR.endpoint == "collection_items"], ringR.rid[ringR.endpoint == "collection_items"]))
list_rid = dict(zip(ringR.key[ringR.endpoint == "collectors"], ringR.rid[ringR.endpoint == "collectors"]))
v0 = []
for row in csv.DictReader(open("/work/data/policies/ring/log.csv")):
    rid = page_rid.get(int(row["key"])) if row["kind"] == "page" else list_rid.get(row["key"])
    if rid is not None:
        v0.append((rid, row["kind"]))
v0 = list(dict.fromkeys(v0))
uni_nonval = R[(R.requester == "holdout") & ~R.fan.isin(cf) & (R.endpoint == "collection_items")]
pol = {
    "v0": [r for r, _ in v0],
    "ring-pages": [r for r, k in v0 if k == "page"],
    "ring-lists": [r for r, k in v0 if k == "list"],
    "overlap-first": R[R.requester == "bg-round0"].sort_values("rid").rid.tolist(),
    "design-v3": R[(R.requester == "synthesis-r2") & (R.endpoint == "collection_items")].sort_values("rid").rid.tolist(),
    "uniform": [r for _, r in sorted((dg.md5(f"r3-density-uni:{f}"), r) for f, r in zip(uni_nonval.fan, uni_nonval.rid))],
    "depth": R[R.deep & (R.endpoint == "collection_items") & ~R.fan.isin(cf) & (R.fan != dg.PERSON)].sort_values("rid").rid.tolist(),
}
pool = set().union(*map(set, pol.values()))
B0 = E[~E.rid.isin(pool)]
log({k: len(v) for k, v in pol.items()}, "B0 edges", len(B0), "fans with a page", B0.fan[B0.src != "list"].nunique())
_, U10, _ = dg.kcore(dg.graph(E[E.src != "list"], cases, len(W["ents"]))["X"], 10)
gb = dg.graph(B0, cases, len(W["ents"]))
bf = set(gb["fans"].tolist()); bdeg = np.asarray(gb["X"].sum(0)).ravel()
bkey = np.unique(gb["E"].fan.values.astype(np.int64) * 10 ** 7 + gb["E"].ent.values)
rows, dens = [], []
def run(name, b, e):
    g = dg.graph(e, cases, len(W["ents"]))
    d = dg.density(g["X"]) | {"policy": name, "budget": b}
    if b:
        add = g["E"][["fan", "ent"]].drop_duplicates()
        add = add[~np.isin(add.fan.values.astype(np.int64) * 10 ** 7 + add.ent.values, bkey)]
        old_f = add.fan.isin(bf).values; old_e = bdeg[add.ent.values] > 0
        d |= {"added_edges": len(add), "closed_share": float((old_f & old_e).mean()), "new_ent_share": float((~old_e).mean()),
              "added_mean_base_deg": float(bdeg[add.ent.values].mean())}
    dens.append(d)
    s = dg.score(g, cases, NOW, mine, rankers=("pop", "pop60", "RP3*"), sub=U10).assign(policy=name, budget=b)
    rows.append(s); log(name, b, {k: round(v, 3) if isinstance(v, float) else v for k, v in d.items() if k in ("fans", "edges", "k10_edges", "deg1_share", "closed_share", "added_mean_base_deg")}, s[["pop", "pop60", "RP3*", "reach"]].mean().round(4).to_dict())
dpool = [r for _, r in sorted((dg.md5(f"ring1-depth:{r}"), r) for r in R[R.requester == "depth-probe"].rid if r in set(pol["depth"]))]
run("base", 0, B0)
for name, order in {k: pol[k] for k in ("v0", "ring-pages", "overlap-first", "design-v3", "uniform")}.items():
    for b in (1500,):
        if b > len(order):
            if b == 1000 and len(order) > 500:
                b = len(order)
            else:
                continue
        run(name, b, pd.concat([B0, E[E.rid.isin(set(order[:b]))]]))
for b in (1500,):
    nd = min(round(0.25 * b), len(dpool))
    run("v1", b, pd.concat([B0, E[E.rid.isin(set(pol["uniform"][:b - nd]) | set(dpool[:nd]))]]))
pd.concat(rows).to_parquet(dg.OUT + "h4train.parquet"); pd.DataFrame(dens).to_csv(dg.OUT + "h4train_density.csv", index=False)
log("done")
