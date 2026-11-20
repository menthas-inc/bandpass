"""Does the graph ranker still gain from more fans at 200k paged fans? r3-density measured +1.48 per doubling (RH) and
+0.33 (TC) between 3,300 and 39,000 fans; the crawl has since paged about 200,000. 0 calls.

Nested hash fractions of every paged fan (ego=False), case fans always kept; RP3* (alpha 0.5, beta 0.25) minus the
better of all-time and 60-day popularity, R@100. Plus two graphs at full size: each fan's newest 100 purchases only (a
first-page proxy: what depth adds) and fans with a purchase in the year before the origin only (what dormant fans add).

    ml/bin/py --heavy research/lead/slope/run.py [RH|TC]
"""
import sys, time, hashlib
import numpy as np, pandas as pd, scipy.sparse as sp
sys.path.insert(0, "/work/data/dataset/v18"); import bench

t0 = time.time(); log = lambda *a: print(f"[{time.time()-t0:5.0f}s]", *a, flush=True)
OUT = "/work/research/lead/slope/out/"
DAY = 86_400_000
FRACS = (1 / 64, 1 / 32, 1 / 16, 1 / 8, 1 / 4, 1 / 2, 1)
h = lambda f: int(hashlib.md5(f"lead-slope:{f}".encode()).hexdigest()[:12], 16) / 16 ** 12


def rp3(X, Pui, XT, deg, rows, alpha=0.5, beta=0.25):
    """RP3beta as r3-density's dg.rp3: history -> its holders (degree one less) -> their ents / pop^beta."""
    H = X[rows]
    Hn = sp.diags(1 / np.maximum(np.asarray(H.sum(1)).ravel(), 1)) @ H
    d = deg - 1
    S1 = (Hn @ sp.diags(np.where(d > 0, 1 / np.maximum(d, 1) ** alpha, 0)) @ XT).tocsr().toarray()
    S1[np.arange(len(rows)), rows] = 0
    return np.asarray((Pui.T @ S1.T).T) / np.maximum(deg, 1) ** beta


def score(G, cases, origin, excl, tag):
    """R@100 per case for pop, pop60, RP3* on graph edges G (fan, ent, t); cases' rows are their own edges in G."""
    fi, fans = pd.factorize(G.fan, sort=True)
    X = sp.csr_matrix((np.ones(len(fi), np.float32), (fi, G.ent.values)), shape=(len(fans), NE)); X.data[:] = 1
    deg = np.asarray(X.sum(0)).ravel()
    fdeg = np.asarray(X.sum(1)).ravel()
    Pui = (sp.diags(np.where(fdeg > 0, 1 / np.maximum(fdeg, 1) ** 0.5, 0)) @ X).tocsr(); XT = X.T.tocsr()
    p60 = np.bincount(G.ent.values[G.t.values >= origin - 60 * DAY], minlength=NE).astype(np.float32)
    row = pd.Series(np.arange(len(fans)), index=fans)
    out = []
    for k in range(0, len(cases), 32):
        c = cases.iloc[k:k + 32]
        rows = row.reindex(c.fan.values).values
        ok = ~np.isnan(rows); c, rows = c[ok], rows[ok].astype(int)
        if not len(rows):
            continue
        R = rp3(X, Pui, XT, deg, rows)
        for j, (f, tg) in enumerate(zip(c.fan.values, c.targets.values)):
            seen = np.union1d(X[rows[j]].indices, excl)
            r = {"fan": f, "origin": c.origin.values[j]}
            for name, s in (("pop", deg), ("pop60", p60), ("RP3*", R[j])):
                s = np.array(s, dtype=np.float64); s[seen] = -np.inf
                top = np.argpartition(-s, 100)[:100]; top = top[s[top] > 0]
                r[name] = np.isin(tg, top).mean()
            out.append(r)
    df = pd.DataFrame(out).assign(graph=tag, fans=len(fans), edges=len(G))
    log(tag, len(fans), "fans", len(G), "edges", df[["pop", "pop60", "RP3*"]].mean().round(4).to_dict())
    return df


proto = sys.argv[1] if len(sys.argv) > 1 else "RH"
D = bench.load("/work/data/dataset/v18", verify=False)
ents = pd.factorize(D.edges().ent, sort=True)[1]
NE = len(ents)
eid = pd.Series(np.arange(NE), index=ents)
splits = [D.split("RH", "uniform", "val", ego=False)] if proto == "RH" else \
         [D.split("TC", "uniform", ("train", "val"), T=T, ego=False) for T in ("2026-05-01", "2026-07-01", "2026-09-01")]
rows = []
for s in splits:
    G = s.train.assign(ent=lambda d: eid.reindex(d.ent.values).values)
    cases = s.cases.assign(targets=lambda d: d.targets.map(lambda t: eid.reindex(t).dropna().astype(int).values))
    cases = cases[cases.targets.map(len) > 0]
    excl = eid.reindex(list(s.excluded)).dropna().astype(int).values
    cf = set(cases.fan)
    hv = G.fan.drop_duplicates().map(h); hv = dict(zip(G.fan.drop_duplicates(), hv))
    log(proto, s.origin, "cases", len(cases), "graph fans", len(hv))
    for fr in FRACS:
        keep = {f for f, v in hv.items() if v < fr} | cf
        rows.append(score(G[G.fan.isin(keep)], cases, s.origin, excl, f"frac {fr:.4f}"))
    newest = G.sort_values("t", ascending=False).groupby("fan").head(100)
    newest = pd.concat([newest[~newest.fan.isin(cf)], G[G.fan.isin(cf)]])
    rows.append(score(newest, cases, s.origin, excl, "newest100"))
    last = G.groupby("fan").t.max()
    active = set(last.index[last >= s.origin - 365 * DAY]) | cf
    rows.append(score(G[G.fan.isin(active)], cases, s.origin, excl, "active1y"))
    pd.concat(rows).to_parquet(OUT + f"{proto}.parquet")
log("done")
