"""Addendum 2, H1-H3: pop2, rp3, EASE and the frozen blends on the random fan holdout (val primary, train replication).
Snapshot crawl-20261018T004154, 0 calls. Monthly T, horizon 30 days, album unit. Rows per T in fanparts/.
    ml/bin/py research/r2/attack-pop/fan.py      -> rows_fan.parquet"""
import csv, glob, json, os, pickle, sqlite3, sys, time
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r1/supply"); sys.path.insert(0, "/work/research/r2/attack-pop")
import numpy as np, pandas as pd
from lib import evalkit as ek, baselines as bl
from lib.bpdata import responses
import supply as SU
from run_lib import pop2, LowEASE

SNAP = "/work/data/snapshots/crawl-20261018T004154.db"
D = "/work/research/r2/attack-pop/"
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
        if rd:
            try:
                rel.setdefault(f"{q['tralbum_type']}{q['tralbum_id']}", int(rd) * 1000 if str(rd).isdigit() else ek.ms(pd.Timestamp(rd)))
            except Exception:
                pass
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


W, rel, req = load()
uni = {int(r["fan_id"]) for r in csv.DictReader(open("/work/data/holdout/holdout-2026-10-18.csv"))}
ooe_pi = {int(r["fan_id"]): float(r["pi"]) for r in csv.DictReader(open("/work/research/r0/replay/out/ego-out-design.csv"))}
RAW = {"uniform": uni, "R0": req.get("round0-pages100", set()), "ooe": set(ooe_pi)}
fanstr = {}
for s, fs in RAW.items():  # a fan in two strata counts in the first (uniform, then R0, then ooe)
    for f in fs:
        if f in W.pages100 and ek.bucket(f) in ("val", "train"):
            fanstr.setdefault(f, s)
log("fans with pages:", pd.Series(fanstr).value_counts().to_dict(), "by bucket", pd.Series({f: ek.bucket(f) for f in fanstr}).value_counts().to_dict())
to = ek.unit_of(W, "album")
reld = {}
for k, d in rel.items():
    a = to(k); reld[a] = min(reld.get(a, np.inf), d)
P100 = W.edges[(W.edges.src == "p100") & W.edges.fan.isin(set(fanstr))].assign(ent=lambda d: d.key.map(to))
mine = {to(k) for k in W.owned}
H30, TOP = 30 * ek.DAY, 150   # shortcut: blends merge the parents' top 150 only; R@100 is exact, AUC of the blends is not
PD = D + "fanparts/"; os.makedirs(PD, exist_ok=True)
for T in [ek.ms(t) for t in pd.date_range("2025-10-01", "2026-09-01", freq="MS", tz="UTC")]:
    if os.path.exists(f"{PD}{T}.parquet"):
        continue
    G = ek.as_of(W, T, "album")
    G.excluded = {G.ent_index[e] for e in mine if e in G.ent_index}
    N = len(G.ents)
    cases = []
    for f, g in P100.groupby("fan"):
        hist = sorted(set(g.ent[g.t < T]))
        tg = sorted(set(g.ent[(g.t >= T) & (g.t < T + H30)]) - set(hist) - mine)
        if len(hist) >= 3 and tg:
            cases.append(ek.Case(int(f), hist, tg, G.fan_index.get(int(f), -1), T, fanstr[int(f)]))
    if not cases:
        continue
    log("as_of", pd.Timestamp(T, unit="ms").date(), "fans", len(G.fans), "ents", N, "cases", len(cases))
    Tm = G.Tm.tocoo(); r30 = np.bincount(Tm.col[Tm.data >= T - H30], minlength=N)
    H = G.hist([c.history for c in cases]); selves = [c.self_row for c in cases]
    P2 = pop2(G)[0]; P60 = np.asarray(bl.popularity(G, H, selves, 60))
    o2 = SU.order(P2)
    rows = []
    ev = lambda n, s, cs: rows.append(ek.evaluate(G, cs, np.asarray(s), n))
    ev("pop2", np.broadcast_to(P2[None, :], (len(cases), N)), cases); ev("pop|w=60", P60, cases)
    E = LowEASE(G, drop_rows=[s for s in selves if s >= 0]); log("ease fitted, fans", len(G.fans), "core", len(E.core))
    for k in range(0, len(cases), 50):
        cs = cases[k:k + 50]; Hk = H[k:k + 50]; sk = selves[k:k + 50]
        R3 = np.asarray(bl.rp3beta(G, Hk, sk, 0.5, 0.0)); EA = np.asarray(E.scores(Hk, 3000))
        ev("rp3", R3, cs); ev("ease", EA, cs); ev("ctl|random", ek.random_scores(G, Hk, sk), cs)
        MX = np.zeros_like(R3, dtype=np.float32); ME = np.zeros_like(MX)
        for i, c in enumerate(cs):
            mask = set(Hk[i].indices) | G.excluded
            top = lambda o: [j for j in o[:TOP + len(mask)] if j not in mask][:TOP]
            MX[i] = SU.merge([top(o2), top(SU.order(R3[i]))], [], N)
            ME[i] = SU.merge([top(o2), top(SU.order(EA[i]))], [], N)
        ev("mix|pop2+rp3", MX, cs); ev("mix|pop2+ease", ME, cs)
    del E
    R = pd.concat(rows)
    j = R.target.map(G.ent_index)
    R["R30"] = [bool(x == x and r30[int(x)] > 0) for x in j]
    rd = R.target.map(reld)
    R["N"] = (rd >= T - 90 * ek.DAY) & (rd < T + H30)
    R["rel_known"] = rd.notna()
    R["bucket"] = R.fan.map(ek.bucket); R["stratum"] = R.tag
    R["w"] = [1 / ooe_pi[f] if s == "ooe" else 1.0 for f, s in zip(R.fan, R.stratum)]
    R.to_parquet(f"{PD}{T}.parquet")
    log(pd.Timestamp(T, unit="ms").date(), "ents", N, "fans", len(G.fans), "cases", len(cases),
        R[R.ranker == "pop2"].groupby(["stratum", "bucket"]).fan.nunique().to_dict())
R = pd.concat([pd.read_parquet(p) for p in sorted(glob.glob(PD + "*.parquet"))]); R.to_parquet(D + "rows_fan.parquet"); log("done", len(R))
