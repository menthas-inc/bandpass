"""C2 (prereg addendum 2): the release-age split on the fan holdout. Exploration snapshot, 0 calls.
    ml/bin/py research/r2/beyond-feed/fan.py      -> rows_C2.parquet"""
import csv, json, os, pickle, sqlite3, sys, time
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r1/supply")
import numpy as np, pandas as pd
from lib import evalkit as ek, baselines as bl
from lib.bpdata import responses
import supply as SU

SNAP = "/work/data/snapshots/crawl-20261018T024118.db"
D = "/work/research/r2/beyond-feed/"
t0 = time.time(); log = lambda *a: print(f"[{time.time() - t0:6.0f}s]", *a, flush=True)


def load():
    p = D + "fanW.pkl"
    if os.path.exists(p):
        return pickle.load(open(p, "rb"))
    W = ek.load_world(SNAP)
    con = sqlite3.connect(f"file:{SNAP}?mode=ro", uri=True)
    rel = {}
    for q, b, _ in responses(con, "tralbum_details"):
        rd = b.get("release_date") if isinstance(b, dict) else None
        if rd and str(rd).isdigit():
            rel.setdefault(f"{q['tralbum_type']}{q['tralbum_id']}", int(rd) * 1000)
    for q, b, _ in responses(con, "band_details"):
        for d in (b.get("discography") or []) if isinstance(b, dict) else []:
            if d.get("release_date") and d.get("item_id"):
                try:
                    rel.setdefault(f"{'a' if d.get('item_type') == 'album' else 't'}{d['item_id']}", ek.ms(pd.Timestamp(d["release_date"])))
                except Exception:
                    pass
    req = {}
    for r, params in con.execute("select requester, params from jobs where endpoint='collection_items' and state='done'"):
        req.setdefault(r, set()).add(int(json.loads(params)["fan_id"]))
    out = (W, rel, req); pickle.dump(out, open(p, "wb")); return out


class EASE:
    """lib's EASE^R (deg-2 core, dual form, case rows dropped), without the dense core x fans matrix V = Xc' Q: the
    exploration graph has 13,500 fans and V would not fit the shared VM. eigh in float32; same formula otherwise."""
    def __init__(self, G, drop_rows=(), min_deg=2):
        import torch
        keep = np.ones(G.X.shape[0], bool); keep[list(drop_rows)] = False
        Xk = G.X[keep]
        self.core = np.flatnonzero(np.asarray(Xk.sum(0)).ravel() >= min_deg)
        Xc = Xk[:, self.core].tocsr(); Xc = Xc[np.asarray(Xc.sum(1)).ravel() > 0].astype(np.float32)
        assert Xc.shape[0] < Xc.shape[1]
        lam, Q = torch.linalg.eigh(torch.from_numpy((Xc @ Xc.T).toarray()))
        self.s, self.Q, self.Xc, self.n, self.den = lam.numpy().clip(min=0), Q.numpy(), Xc, len(G.ents), None

    def scores(self, H, lam):
        d = (1 / (lam + self.s)).astype(np.float32)
        if self.den is None:   # diag(V diag(d) V'), V rows in chunks
            XT = self.Xc.T.tocsr()
            self.den = 1 - np.concatenate([((XT[i:i + 2048] @ self.Q) ** 2) @ d for i in range(0, XT.shape[0], 2048)])
        x = H[:, self.core].toarray().astype(np.float32)
        xV = (self.Xc @ x.T).T @ self.Q                       # x V
        num = x - np.asarray(self.Xc.T @ ((xV * d) @ self.Q.T).T).T
        s = x - num / self.den; s = s - s.min(1, keepdims=True) + 1e-6
        out = np.zeros((H.shape[0], self.n), np.float32); out[:, self.core] = s
        return out


W, rel, req = load()
uni = {int(r["fan_id"]) for r in csv.DictReader(open("/work/data/holdout/holdout-2026-10-18.csv"))}
ooe = {int(r["fan_id"]) for r in csv.DictReader(open("/work/research/r0/replay/out/ego-out-design.csv"))}
STRATA = {"uniform": uni, "R0": req.get("round0-pages100", set()), "ooe": ooe}
STRATA = {k: {f for f in v if f in W.pages100 and ek.bucket(f) == "val"} for k, v in STRATA.items()}
log("fans with pages, val bucket:", {k: len(v) for k, v in STRATA.items()}, "release dates", len(rel))
to = ek.unit_of(W, "album")
reld = {}
for k, d in rel.items():
    a = to(k); reld[a] = min(reld.get(a, np.inf), d)
P100 = W.edges[(W.edges.src == "p100") & W.edges.fan.isin(set().union(*STRATA.values()))].assign(ent=lambda d: d.key.map(to))
stratum = {f: s for s, fs in STRATA.items() for f in fs}
mine = {to(k) for k in W.owned}
H30 = 30 * ek.DAY
import glob
PD = D + "C2parts/"; os.makedirs(PD, exist_ok=True)
for T in [ek.ms(t) for t in pd.date_range("2025-10-01", "2026-09-01", freq="MS", tz="UTC")]:
    if os.path.exists(f"{PD}{T}.parquet"):
        continue
    rows = []
    G = ek.as_of(W, T, "album")
    G.excluded = {G.ent_index[e] for e in mine if e in G.ent_index}
    cases, tinfo = [], []
    for f, g in P100.groupby("fan"):
        hist = sorted(set(g.ent[g.t < T]))
        fut = g[(g.t >= T) & (g.t < T + H30)].groupby("ent").t.min()
        tg = sorted(set(fut.index) - set(hist) - mine)
        if len(hist) < 3 or not tg:
            continue
        cases.append(ek.Case(int(f), hist, tg, G.fan_index.get(int(f), -1), T, stratum[int(f)]))
        for t in tg:
            rd = reld.get(t, np.nan)
            tinfo.append((int(f), t, (fut[t] - rd) / ek.DAY if rd == rd else np.nan, bool(rd < T) if rd == rd else None))
    if not cases:
        continue
    N = len(G.ents)
    H = G.hist([c.history for c in cases]); selves = [c.self_row for c in cases]
    P60 = np.asarray(bl.popularity(G, H, selves, 60))
    ti = pd.DataFrame(tinfo, columns=["fan", "target", "age_d", "rel_before_T"])
    log("graph", N, "ents", len(G.fans), "fans", len(cases), "cases")
    ev = lambda n, s, cs=cases: rows.append(ek.evaluate(G, cs, np.asarray(s), n).merge(ti, on=["fan", "target"]))
    ev("pop|w=60", P60); ev("pop|w=120", bl.popularity(G, H, selves, 120))
    dr = [s for s in selves if s >= 0]
    try:
        E = EASE(G, drop_rows=dr)
    except AssertionError:   # fewer core entities than fans: lib's primal form is small
        E = bl.EASE(G, drop_rows=dr)
    log("ease fitted")
    for k in range(0, len(cases), 50):  # chunks: dense n x N score blocks
        cs = cases[k:k + 50]; Hk = H[k:k + 50]; sk = selves[k:k + 50]
        ev("rp3", bl.rp3beta(G, Hk, sk, 0.5, 0.0), cs); ev("ease", E.scores(Hk, 3000), cs)
    del E; log("rp3 ease done")
    # own-new: G entities of the fan's history bands with a release date before T, newest first (one case at a time: memory)
    band = G.attrs.band.reindex(G.ents).values
    rd_e = np.array([reld.get(e, np.nan) for e in G.ents])
    by_band = pd.Series(np.arange(N)).groupby(band).apply(list).to_dict()
    pord = SU.order(P60[0])
    for i, c in enumerate(cases):
        hb = {band[G.ent_index[e]] for e in c.history if e in G.ent_index} - {""}
        js = [j for b in hb for j in by_band.get(b, []) if rd_e[j] < T]
        s = np.zeros(N, np.float32); s[js] = 1 + rd_e[js] / 1e13
        so = s.copy(); so[rd_e >= T - 14 * ek.DAY] = 0
        mask = list(H[i].indices)
        G1 = [c]
        for n, v in (("own-new", s), ("own-new-mix", SU.merge([SU.order(s), pord], mask, N)), ("ownold-mix", SU.merge([SU.order(so), pord], mask, N))):
            rows.append(ek.evaluate(G, G1, v[None, :], n).merge(ti, on=["fan", "target"]))
    pd.concat(rows).to_parquet(f"{PD}{T}.parquet")
    log(pd.Timestamp(T, unit="ms").date(), "cases", len(cases), {k: sum(c.tag == k for c in cases) for k in STRATA}, "targets", len(ti),
        "dated", int(ti.age_d.notna().sum()))
R = pd.concat([pd.read_parquet(p) for p in sorted(glob.glob(PD + "*.parquet"))]); R.to_parquet(D + "rows_C2.parquet"); log("done", len(R))
