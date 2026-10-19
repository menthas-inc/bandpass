"""H2 under TC (not preregistered; the critic's "TC untested for every density result"): nested fan fractions of the
pages graph, as-of six cutoffs, val fans' next 90 days. 0 calls.  ml/bin/py research/r3/density/h2tc.py"""
import sys, glob, time; sys.path.insert(0, "/work/research/r3/density")
import numpy as np, pandas as pd, dg

t0 = time.time(); log = lambda *a: print(f"[{time.time()-t0:5.0f}s]", *a, flush=True)
W = dg.world(); E, NOW, mine, ents = W["E"], W["NOW"], W["mine"], W["ents"]
cf = [c.fan for c in W["cases"]]
eid = lambda a: (lambda i: np.where((i < len(ents)) & (ents[np.minimum(i, len(ents) - 1)] == a), i, -1))(np.searchsorted(ents, a))
p1 = E[(E.src == "p1") & E.fan.isin(cf)].groupby("fan").rid.max()
P = pd.concat([pd.read_parquet(f, columns=["rid", "fan", "album", "t"], filters=[("rid", "in", p1.tolist())]) for f in sorted(glob.glob(dg.OUT + "pitems-*.parquet"))])
P["t"] *= 1000; P["ent"] = eid(P.album.values.astype(str)); P = P[(P.ent >= 0) & ~P.ent.isin(set(mine.tolist()))]
EP = E[E.src != "list"]
h = {f: dg.md5(f"r3-density-h2:{f}") for f in EP.fan.unique()}
rows = []
for d in (90, 120, 150, 180, 210, 240):
    T = NOW - d * dg.DAY; T1 = T + 90 * dg.DAY
    cases = []
    for f, g in P.groupby("fan"):
        hh = np.unique(g.ent[g.t < T].values); tg = np.setdiff1d(np.unique(g.ent[(g.t >= T) & (g.t < T1)].values), hh)
        if len(hh) >= 3 and len(tg) >= 1:
            cases.append(dg.Case(int(f), hh, tg))
    ccf = {c.fan for c in cases}
    for frac in (1 / 16, 1 / 8, 1 / 4, 1 / 2, 1):
        e = EP[(EP.t < T) & EP.fan.isin({f for f, v in h.items() if v < frac} | ccf)]
        g = dg.graph(e, cases, len(ents))
        s = dg.score(g, cases, T, mine, rankers=("pop", "pop60", "RP3*")).assign(cut=d, frac=frac, fans=len(g["fans"]))
        rows.append(s); log(d, frac, len(g["fans"]), s[["pop", "pop60", "RP3*", "reach"]].mean().round(4).to_dict())
        pd.concat(rows).to_parquet(dg.OUT + "h2tc.parquet")
X = pd.concat(rows).sort_values(["cut", "frac", "fan"])
rng = np.random.default_rng(0)
def slopes(idx=None):
    out = []
    for c, dc in X.groupby("cut"):
        fr = sorted(dc.frac.unique()); x = np.log2([dc[dc.frac == f].fans.iloc[0] for f in fr])
        D = np.stack([(lambda q: q["RP3*"].values - q[max(("pop", "pop60"), key=lambda k: q[k].mean())].values)(dc[dc.frac == f]) for f in fr])
        if idx is not None:
            D = D[:, idx[c]]
        out.append(np.polyfit(x, D.mean(1), 1)[0])
    return np.array(out)
pt = slopes()
n = {c: (X.cut == c).sum() // 5 for c in X.cut.unique()}
bs = np.array([slopes({c: rng.integers(0, n[c], n[c]) for c in n}).mean() for _ in range(1000)])
lines = ["# H2 under TC (not preregistered)\n", "RP3* minus the better popularity, points of R@100, by cutoff and nested fan fraction:\n",
         X.groupby(["cut", "frac"]).apply(lambda q: pd.Series({"fans": q.fans.iloc[0], "cases": len(q), "RP3*": q["RP3*"].mean() * 100, "pop": q["pop"].mean() * 100,
                                                                "pop60": q["pop60"].mean() * 100, "reach": q.reach.mean() * 100})).round(2).to_string(),
         f"\nSlope per doubling of fans, per cutoff: {', '.join(f'{v * 100:+.2f}' for v in pt)}; mean {pt.mean() * 100:+.2f} [{np.percentile(bs, 2.5) * 100:+.2f}, {np.percentile(bs, 97.5) * 100:+.2f}] "
         f"(cases resampled within each cutoff). RH (H2): +1.48 [+1.28, +1.70]."]
txt = "\n".join(lines); print(txt); open(dg.OUT + "h2tc.md", "w").write(txt + "\n")
log("done")
