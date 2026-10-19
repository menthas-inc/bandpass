"""H8 (prereg addendum 2): TC at six global cutoffs for the finalist policies at the late base, val fans, and the person
as a diagnostic. 0 calls.  ml/bin/py research/r3/density/tc.py"""
import sys, glob, time; sys.path.insert(0, "/work/research/r3/density")
import numpy as np, pandas as pd, dg
from late import pools

t0 = time.time(); log = lambda *a: print(f"[{time.time()-t0:5.0f}s]", *a, flush=True)
W = dg.world(); E, NOW, mine, ents = W["E"], W["NOW"], W["mine"], W["ents"]
base, draws, _ = pools(W)
cf = [c.fan for c in W["cases"]]
eid = lambda a: (lambda i: np.where((i < len(ents)) & (ents[np.minimum(i, len(ents) - 1)] == a), i, -1))(np.searchsorted(ents, a))

# the val fans' newest first page, dated
p1 = E[(E.src == "p1") & E.fan.isin(cf)].groupby("fan").rid.max()
P = pd.concat([pd.read_parquet(f, columns=["rid", "fan", "album", "t"], filters=[("rid", "in", p1.tolist())]) for f in sorted(glob.glob(dg.OUT + "pitems-*.parquet"))])
P["t"] *= 1000; P["ent"] = eid(P.album.values.astype(str)); P = P[P.ent >= 0]
mset = set(mine.tolist())
P = P[~P.ent.isin(mset)]

# the person, folded as the extension's export folds them
from lib.bpdata import load_export, album_of
x = load_export(); fold = album_of(x.items)
own = x.owned.dropna(subset=["purchased_at"]).assign(album=lambda d: d.key.map(fold))
own["ent"] = eid(own.album.values.astype(str))
log("val fans with a dated first page", P.fan.nunique(), "person purchases", len(own), "in the graph's albums", int((own.ent >= 0).sum()))

POL = ["uniform", "design-v3", "overlap-first", "ring-pages", "v0"]
DR = int(sys.argv[1]) if len(sys.argv) > 1 else 0   # not preregistered past draw 0: a robustness read of K8
if DR:
    POL = POL + ["ring-lists"]
SUF = f"_d{DR}" if DR else ""
rows, prow = [], []
for d in (90, 120, 150, 180, 210, 240):
    T = NOW - d * dg.DAY; T1 = T + 90 * dg.DAY
    cases = []
    for f, g in P.groupby("fan"):
        h = np.unique(g.ent[g.t < T].values); tg = np.setdiff1d(np.unique(g.ent[(g.t >= T) & (g.t < T1)].values), h)
        if len(h) >= 3 and len(tg) >= 1:
            cases.append(dg.Case(int(f), h, tg))
    ph = np.unique(own.ent[(own.purchased_at < T) & (own.ent >= 0)].values)
    pt_all = own[(own.purchased_at >= T) & (own.purchased_at < T1)]
    pt = np.setdiff1d(np.unique(pt_all.ent[pt_all.ent >= 0].values), ph)
    later = np.unique(own.ent[(own.purchased_at >= T) & (own.ent >= 0)].values)
    person = dg.Case(dg.PERSON, ph, pt) if len(pt) and len(ph) else None
    log(f"T = NOW - {d} d: {len(cases)} val cases, person hist {len(ph)}, targets {len(pt)} of {len(pt_all)} bought")
    allc = cases + ([person] if person else [])
    for p in ["base"] + POL:
        add = draws[p][DR] if p != "base" else []
        e = pd.concat([base, E[E.rid.isin(set(add))]])
        e = e[(e.t < T) & ~((e.src == "list") & e.ent.isin(later))]
        g = dg.graph(e, allc, len(ents))
        s = dg.score(g, cases, T, mine, rankers=("pop", "pop60", "RP3*")).assign(policy=p, cut=d)
        rows.append(s)
        if person:
            i = np.array([len(cases)]); none = np.array([], dtype=np.int64)
            deg = np.asarray(g["X"].sum(0)).ravel().astype(np.float32)
            r = {k: dg.recall100(g, allc, S, i, none)[0][0] for k, S in
                 (("pop", deg[None]), ("pop60", dg.pop60(g, T)[None]), ("RP3*", dg.rp3(g, g["case_row"][i], 0.5, 0.25)))}
            prow.append(r | {"policy": p, "cut": d, "targets": len(pt), "reach": float((deg[pt] > 0).mean())})
        log(" ", p, len(add), s[["pop", "pop60", "RP3*", "reach"]].mean().round(4).to_dict(), "person", {k: round(v, 3) for k, v in prow[-1].items() if k in ("pop", "pop60", "RP3*", "reach")} if person else "-")
        pd.concat(rows).to_parquet(dg.OUT + f"tc{SUF}.parquet"); pd.DataFrame(prow).to_parquet(dg.OUT + f"tc_person{SUF}.parquet")
log("done")
