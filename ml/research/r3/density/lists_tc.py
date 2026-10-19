"""H7 under TC (not preregistered): every bg-ring list's memberships of paged fans on top of the full pages graph, as-of
six cutoffs, RP3 at beta 0 / 0.25 / 0.5, val fans' next 90 days. 0 calls.  ml/bin/py research/r3/density/lists_tc.py"""
import sys, glob, time; sys.path.insert(0, "/work/research/r3/density")
import numpy as np, pandas as pd, dg

t0 = time.time(); log = lambda *a: print(f"[{time.time()-t0:5.0f}s]", *a, flush=True)
W = dg.world(); E, NOW, mine, ents = W["E"], W["NOW"], W["mine"], W["ents"]
cf = [c.fan for c in W["cases"]]
eid = lambda a: (lambda i: np.where((i < len(ents)) & (ents[np.minimum(i, len(ents) - 1)] == a), i, -1))(np.searchsorted(ents, a))
p1 = E[(E.src == "p1") & E.fan.isin(cf)].groupby("fan").rid.max()
P = pd.concat([pd.read_parquet(f, columns=["rid", "fan", "album", "t"], filters=[("rid", "in", p1.tolist())]) for f in sorted(glob.glob(dg.OUT + "pitems-*.parquet"))])
P["t"] *= 1000; P["ent"] = eid(P.album.values.astype(str)); P = P[(P.ent >= 0) & ~P.ent.isin(set(mine.tolist()))]
R = pd.concat([pd.read_parquet(f) for f in sorted(glob.glob(dg.OUT + "resp-*.parquet"))])
ring_lists = set(R.rid[(R.requester == "bg-ring") & (R.endpoint == "collectors")])
BETAS = (0.0, 0.25, 0.5)
res = {}
for d in (90, 120, 150, 180, 210, 240):
    T = NOW - d * dg.DAY; T1 = T + 90 * dg.DAY
    cases = []
    for f, g in P.groupby("fan"):
        hh = np.unique(g.ent[g.t < T].values); tg = np.setdiff1d(np.unique(g.ent[(g.t >= T) & (g.t < T1)].values), hh)
        if len(hh) >= 3 and len(tg) >= 1:
            cases.append(dg.Case(int(f), hh, tg))
    for name, e in (("pages", E[E.src != "list"]), ("pages+lists", E[(E.src != "list") | E.rid.isin(ring_lists)])):
        g = dg.graph(e[e.t < T], cases, len(ents), min_list=10 ** 9)
        deg = np.asarray(g["X"].sum(0)).ravel().astype(np.float32); p60 = dg.pop60(g, T)
        r = {k: np.zeros(len(cases)) for k in ("pop", "pop60") + BETAS}
        for k in range(0, len(cases), 32):
            idx = np.arange(k, min(len(cases), k + 32)); n = len(idx)
            r["pop"][idx] = dg.recall100(g, cases, np.broadcast_to(deg, (n, len(deg))), idx, mine)[0]
            r["pop60"][idx] = dg.recall100(g, cases, np.broadcast_to(p60, (n, len(deg))), idx, mine)[0]
            S0 = dg.rp3(g, g["case_row"][idx], 0.5, 0.0)
            for b in BETAS:
                r[b][idx] = dg.recall100(g, cases, S0 / np.maximum(g["deg"], 1) ** b, idx, mine)[0]
        bp = max(("pop", "pop60"), key=lambda k: r[k].mean())
        res[(d, name)] = {b: r[b] - r[bp] for b in BETAS}
        log(d, name, len(cases), {k: round(v.mean() * 100, 2) for k, v in r.items()})
rng = np.random.default_rng(0); cuts = sorted({d for d, _ in res})
lines = ["# H7 under TC (not preregistered): lists minus pages, RP3 minus the better popularity, points of R@100\n", "| beta | " + " | ".join(f"T-{c}d" for c in cuts) + " | mean over cutoffs |", "| --- |" + " --- |" * (len(cuts) + 1)]
for b in BETAS:
    dd = [res[(c, "pages+lists")][b] - res[(c, "pages")][b] for c in cuts]
    bs = [np.mean([x[rng.integers(0, len(x), len(x))].mean() for x in dd]) for _ in range(1000)]
    lines.append(f"| {b} | " + " | ".join(f"{x.mean() * 100:+.2f}" for x in dd) + f" | {np.mean([x.mean() for x in dd]) * 100:+.2f} [{np.percentile(bs, 2.5) * 100:+.2f}, {np.percentile(bs, 97.5) * 100:+.2f}] |")
for name in ("pages", "pages+lists"):
    lines.append(f"\n{name}: mean RP3 minus pop by beta " + ", ".join(f"{b}: {np.mean([res[(c, name)][b].mean() for c in cuts]) * 100:+.2f}" for b in BETAS))
txt = "\n".join(lines); print(txt); open(dg.OUT + "lists_tc.md", "w").write(txt + "\n")
log("done")
