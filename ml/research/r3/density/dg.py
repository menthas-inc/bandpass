"""r3-density shared pieces: edge table, RH-d cases, graphs, rankers, R@100, density measures. 0 calls.

    import dg
    E, cases = dg.world()          # E: fan, ent (int), t (ms), src (p1 | pd | list), rid, req; cases: list of Case
    g = dg.graph(E_sub, cases)     # csr fans x ents, case rows = their histories exactly
    rows = dg.score(g, cases, ("pop", "pop60", "RP3*", "rp3"))  -> per case R@100 per ranker
"""
from __future__ import annotations
import glob, hashlib, os, sys
from dataclasses import dataclass
import numpy as np, pandas as pd, scipy.sparse as sp

sys.path.insert(0, "/work")
OUT = "/work/research/r3/density/out/"
PERSON = 9000001
DAY = 86_400_000
md5 = lambda s: int(hashlib.md5(s.encode()).hexdigest()[:12], 16) / 16 ** 12


def bucket(f):
    h = int(hashlib.md5(f"bandpass-r0-bucket:{int(f)}".encode()).hexdigest(), 16) % 100
    return "train" if h < 60 else "val" if h < 80 else "locked"


@dataclass
class Case:
    fan: int
    hist: np.ndarray      # ent ids
    tgt: np.ndarray       # ent ids
    deep: np.ndarray = None   # second-page ents (hidden removed), for H3b


def load():
    cat = lambda n: pd.concat([pd.read_parquet(f) for f in sorted(glob.glob(OUT + f"{n}-*.parquet"))], ignore_index=True)
    R, P, L = cat("resp"), cat("pitems"), cat("lmem")
    P["t"] *= 1000; L["t"] *= 1000            # extract.py's parse came out in seconds
    assert P.t.min() > 10 ** 12 and L.t.min() > 10 ** 12
    fold = dict(zip(P.key.values, P.album.values))
    L["album"] = L.key.map(fold).fillna(L.key)
    return R, P, L


def world(seed_tag="r3-density", buckets=("val",), mode="rh"):
    """E (every edge, hidden case pairs removed), cases (uniform holdout fans in `buckets` with a first page), meta.
    mode rhc: whole 72 h carts (gaps over 72 h between the page's purchase times) are hidden until 20% is reached."""
    p = OUT + f"world-{'-'.join(buckets)}{'' if mode == 'rh' else '-' + mode}.pkl"
    if os.path.exists(p):
        return pd.read_pickle(p)
    R, P, L = load()
    req = dict(zip(R.rid, R.requester)); deep = dict(zip(R.rid, R.deep))
    from lib.bpdata import load_export
    x = load_export()
    fold = dict(zip(P.key.values, P.album.values))
    mine = {fold.get(k, k) for k in list(x.owned.key) + list(x.wished)}
    P = P[P.fan != PERSON]
    L = L[L.fan != PERSON]
    ents, codes = np.unique(np.concatenate([P.album.values, L.album.values]), return_inverse=True)
    E = pd.DataFrame({"fan": np.concatenate([P.fan.values, L.fan.values]).astype(np.int64), "ent": codes.astype(np.int32),
                      "t": np.concatenate([P.t.values, L.t.values]).astype(np.int64),
                      "src": np.concatenate([np.where(P.rid.map(deep), "pd", "p1"), np.full(len(L), "list")]),
                      "rid": np.concatenate([P.rid.values, L.rid.values]).astype(np.int64)})
    E["req"] = E.rid.map(req).fillna("")
    E["src"] = E.src.astype("category"); E["req"] = E.req.astype("category")
    eid = {e: i for i, e in enumerate(ents)}
    mine_ids = np.array(sorted(eid[m] for m in mine if m in eid))
    H = pd.read_csv("/work/data/holdout/holdout-2026-10-18-5000.csv")
    uni = set(H.fan_id.astype(int))
    # each case's newest first page
    first = E[(E.src == "p1") & E.fan.isin([f for f in uni if bucket(f) in buckets])]
    newest = first.groupby("fan").rid.max()
    first = first[first.rid.values == newest.reindex(first.fan).values]
    hidden, cases = set(), []
    mset = set(mine_ids.tolist())
    for f, g in first.groupby("fan"):
        ents_f = sorted(set(g.ent.tolist()) - mset)
        k = max(2, int(round(0.2 * len(ents_f))))
        if len(ents_f) - k < 3:
            continue
        rng = np.random.default_rng(int(hashlib.md5(f"{seed_tag}:{f}".encode()).hexdigest()[:8], 16))
        if mode == "rh":
            hid = set(rng.choice(ents_f, k, replace=False).tolist())
        else:
            gs = g.sort_values("t"); cart = np.cumsum(np.r_[True, np.diff(gs.t.values) > 72 * 3_600_000])
            carts = [sorted(set(x.tolist()) - mset) for _, x in gs.groupby(cart).ent]
            hid = set()
            for j in rng.permutation(len(carts)):
                if len(hid) >= k:
                    break
                hid |= set(carts[j])
            if len(ents_f) - len(hid) < 3 or len(hid) < 2:
                continue
        cases.append(Case(int(f), np.array(sorted(set(ents_f) - hid)), np.array(sorted(hid))))
        hidden |= {(int(f), e) for e in hid}
    key = E.fan.values * 10 ** 7 + E.ent.values
    hk = np.array([f * 10 ** 7 + e for f, e in hidden], np.int64)
    E = E[~np.isin(key, hk)].reset_index(drop=True)
    cf = {c.fan for c in cases}
    dp = E[(E.src == "pd") & E.fan.isin(cf)].groupby("fan").ent.apply(lambda s: np.unique(s.values))
    for c in cases:
        if c.fan in dp.index:
            c.deep = np.setdiff1d(dp[c.fan], np.concatenate([c.hist, c.tgt]))
    W = {"E": E, "cases": cases, "ents": ents, "mine": mine_ids, "uni": uni, "NOW": int(E.t[E.src != "list"].max()) + 1}
    pd.to_pickle(W, p)
    return W


def graph(E, cases, n_ents, deep_hist=False, min_list=2):
    """fans x ents csr from edges E (non-case fans) plus the cases' own rows = their histories exactly. List-only fans
    with fewer than min_list memberships are dropped (they add degree and no path)."""
    cf = np.array([c.fan for c in cases])
    e = E[~E.fan.isin(cf)]
    if (e.src == "list").any():
        paged = set(e.fan[e.src != "list"].unique())
        nl = e[e.src == "list"].groupby("fan").size()
        keep_lo = set(nl.index[nl >= min_list])
        e = e[(e.src != "list") | e.fan.isin(paged) | e.fan.isin(keep_lo)]
    d = e[["fan", "ent"]].drop_duplicates()
    fans, r = np.unique(d.fan.values, return_inverse=True)
    rows = [r]; cols = [d.ent.values]; nf = len(fans)
    case_row = np.arange(nf, nf + len(cases))
    for i, c in enumerate(cases):
        h = np.union1d(c.hist, c.deep) if deep_hist and c.deep is not None else c.hist
        rows.append(np.full(len(h), nf + i)); cols.append(h)
    rows, cols = np.concatenate(rows), np.concatenate(cols)
    X = sp.csr_matrix((np.ones(len(rows), np.float32), (rows, cols)), shape=(nf + len(cases), n_ents))
    X.data[:] = 1
    t60 = {}
    return {"X": X, "fans": fans, "case_row": case_row, "deep_hist": deep_hist, "E": e}


def pop60(g, NOW, days=60):
    e = g["E"]
    e = e[e.t >= NOW - days * DAY][["fan", "ent"]].drop_duplicates()
    v = np.bincount(e.ent.values, minlength=g["X"].shape[1]).astype(np.float32)
    # the cases' own visible edges count too when recent: negligible; left out (shortcut: cases are 1/40 of fans)
    return v


def rp3(g, rows, alpha=0.5, beta=0.25):
    """RP3beta (bl.rp3beta's form): history -> its holders (own row zeroed, degree one less) -> their ents / pop^beta."""
    X = g["X"]
    if "XT" not in g:
        g["deg"] = np.asarray(X.sum(0)).ravel()
        fdeg = np.asarray(X.sum(1)).ravel()
        g["Pui"] = (sp.diags(np.where(fdeg > 0, 1 / np.maximum(fdeg, 1) ** alpha, 0)) @ X).tocsr()
        g["XT"] = X.T.tocsr()
    deg = g["deg"]
    H = X[rows]
    hs = np.asarray(H.sum(1)).ravel()
    Hn = sp.diags(1 / np.maximum(hs, 1)) @ H
    d = deg - 1
    w = np.where(d > 0, 1 / np.maximum(d, 1) ** alpha, 0)
    S1 = (Hn @ sp.diags(w) @ g["XT"]).tocsr().toarray()
    S1[np.arange(len(rows)), rows] = 0
    out = np.asarray((g["Pui"].T @ S1.T).T)
    return out / np.maximum(deg, 1) ** beta


def recall100(g, cases, S, idx, excl, sub=None):
    """R@100 per case for score rows S (cases idx); history, the person's albums masked; score <= 0 unranked. With sub (bool
    over ents) also the recall over the case's targets inside sub (nan when none)."""
    X = g["X"]; out = np.zeros(len(idx)); os_ = np.full(len(idx), np.nan)
    for j, i in enumerate(idx):
        s = np.array(S[j], dtype=np.float64)
        s[X[g["case_row"][i]].indices] = -np.inf
        s[excl] = -np.inf
        top = np.argpartition(-s, 100)[:100]
        top = top[s[top] > 0]
        hit = np.isin(cases[i].tgt, top)
        out[j] = hit.mean()
        if sub is not None and sub[cases[i].tgt].any():
            os_[j] = hit[sub[cases[i].tgt]].mean()
    return out, os_


def reach(g, cases):
    deg = np.asarray(g["X"].sum(0)).ravel()
    return np.array([(deg[c.tgt] > 0).mean() for c in cases])


def score(g, cases, NOW, mine, rankers=("pop", "pop60", "RP3*", "rp3"), chunk=32, sub=None, cand=None):
    """cand (bool over ents): a frozen candidate universe; everything outside it is never ranked."""
    n = len(cases); res = {r: np.zeros(n) for r in rankers}
    excl = mine if cand is None else np.union1d(mine, np.flatnonzero(~cand))
    if sub is not None:
        res |= {r + "_sub": np.zeros(n) for r in rankers}
    X = g["X"]; deg = np.asarray(X.sum(0)).ravel().astype(np.float32)
    p60 = pop60(g, NOW) if "pop60" in rankers else None
    for k in range(0, n, chunk):
        idx = np.arange(k, min(n, k + chunk)); rows = g["case_row"][idx]
        for r in rankers:
            if r == "pop":
                S = np.broadcast_to(deg, (len(idx), len(deg)))
            elif r == "pop60":
                S = np.broadcast_to(p60, (len(idx), len(deg)))
            elif r == "RP3*":
                S = rp3(g, rows, 0.5, 0.25)
            elif r == "rp3":
                S = rp3(g, rows, 0.5, 0.0)
            a, b = recall100(g, cases, S, idx, excl, sub)
            res[r][idx] = a
            if sub is not None:
                res[r + "_sub"][idx] = b
    df = pd.DataFrame(res); df["fan"] = [c.fan for c in cases]; df["reach"] = reach(g, cases)
    return df


def kcore(X, k):
    X = X.tocsr(); fk = np.ones(X.shape[0], bool); ek = np.ones(X.shape[1], bool)
    while True:
        Xs = sp.diags(fk.astype(np.float32)) @ X @ sp.diags(ek.astype(np.float32))
        fd = np.asarray(Xs.sum(1)).ravel(); ed = np.asarray(Xs.sum(0)).ravel()
        nf, ne = fk & (fd >= k), ek & (ed >= k)
        if (nf == fk).all() and (ne == ek).all():
            return fk, ek, int(Xs.sum())
        fk, ek = nf, ne


def density(X):
    X = X.tocsr(); ed = np.asarray(X.sum(0)).ravel(); fd = np.asarray(X.sum(1)).ravel()
    nf, ne, m = int((fd > 0).sum()), int((ed > 0).sum()), int(X.sum())
    out = {"fans": nf, "ents": ne, "edges": m, "edges_per_node": m / max(nf + ne, 1), "deg1_share": float((ed == 1).sum() / max(ne, 1)),
           "mean_ent_deg": m / max(ne, 1)}
    for k in (2, 3, 5, 10):
        fk, ek, mk = kcore(X, k)
        out |= {f"k{k}_fans": int(fk.sum()), f"k{k}_ents": int(ek.sum()), f"k{k}_edges": mk}
    return out


def boot_mean(v, B=2000, seed=0):
    v = np.asarray(v); rng = np.random.default_rng(seed)
    bs = v[rng.integers(0, len(v), (B, len(v)))].mean(1)
    return float(v.mean()), float(np.percentile(bs, 2.5)), float(np.percentile(bs, 97.5))


def fmt(t, s=100):
    return f"{t[0] * s:+.2f} [{t[1] * s:+.2f}, {t[2] * s:+.2f}]"
