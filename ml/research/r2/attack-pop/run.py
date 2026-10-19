"""Person carts since 2021 (pre-ship), album, frozen rankers, on one graph variant. Rows per cart, resumable.
    ml/bin/py research/r2/attack-pop/run.py full|K|K2 [noport]
full: the pin, strict. K: known-pi 100-item pages only, non-strict. K2: bg-round0-only fans back on their 20-item
pages, strict. Writes rows_<variant>.parquet (evaluate rows, default tie-break and tie_seed=0)."""
import sys, os, time, dataclasses, csv
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r2/attack-pop")
import numpy as np, pandas as pd, scipy.sparse as sp
from lib import evalkit as ek, baselines as bl
from lib.port012 import Port012
from lib.bpdata import load_export
from world import load, D
from run_lib import ease32
V = sys.argv[1]; PORT = "noport" not in sys.argv
t0 = time.time(); log = lambda *a: print(f"[{time.time()-t0:6.0f}s]", *a, flush=True)
W, fb, rel, prov = load()
KREQ = {"round0-pages100", "r0-replay"}
design = {int(r["id"]): r for r in csv.DictReader(open("/work/research/r0/synthesis/design-r0.csv")) if r["stratum"].startswith("offworld")}
bg_only = {f for f, r in prov.items() if r == {"bg-round0"}}
Kfans = {f for f, r in prov.items() if r & KREQ} | (set(design) & {f for f, r in prov.items() if "synthesis-r0" in r})
e = W.edges
if V == "full":
    W2, strict = W, True
elif V == "K":
    W2 = dataclasses.replace(W, edges=e[(e.src == "list") | ((e.src == "p100") & e.fan.isin(Kfans))].reset_index(drop=True)); strict = False
elif V == "K2":
    x = load_export()
    back = x.edges[x.edges.fan_id.isin(bg_only) & x.edges.month.notna() & (x.edges.month > 0)]
    p20 = pd.DataFrame({"fan": back.fan_id.astype(int).values, "key": back.key.values, "t": [ek._month_end(m) for m in back.month], "src": "p20"})
    W2 = dataclasses.replace(W, edges=pd.concat([e[~((e.src == "p100") & e.fan.isin(bg_only))], p20]).reset_index(drop=True)); strict = True
elif V == "fullns":
    W2, strict = W, False
log(V, "edges", len(W2.edges), W2.edges.src.value_counts().to_dict(), "Kfans", len(Kfans), "bg_only", len(bg_only))
pi = {f: 1000 / 5001 for f, r in prov.items() if "round0-pages100" in r}
pi.update({f: float(r["pi"]) for f, r in design.items()})

def pop2(G, w=30, g=0.5, wt=None):
    X = G.X if wt is None else sp.diags(wt) @ G.X
    pall = np.asarray(X.sum(0)).ravel()
    Tm = G.Tm.tocoo(); m = Tm.data >= G.T - w * ek.DAY
    rw = np.ones(m.sum()) if wt is None else wt[Tm.row[m]]
    pw = np.bincount(Tm.col[m], weights=rw, minlength=len(G.ents))
    med = np.median(pall[pall > 0]) if (pall > 0).any() else 1
    return (np.log1p(pw) + g * np.log1p(pall / med)).astype(np.float32)[None, :]

OUT = f"{D}rows_{V}.parquet"; PART = OUT + ".part"
rows = [pd.read_parquet(PART)] if os.path.exists(PART) else []
done = set(rows[0].origin) if rows else set()
org = ek.cart_origins(W, since="2021-01-01")
def cases():  # one as-of graph at a time (person_cases builds all 55 at once: OOM in the shared 7.75 GB)
    for i, o in enumerate(org):
        if o in done or o >= ek.SHIP:
            continue
        yield from ek.person_cases(W2, "album", origins=org[i:i + 2], strict=strict, post_ship=False)[:1]
for G, c in cases():
    if c.origin in done or c.tag != "pre" or c.origin != G.T:
        continue
    H = G.hist([c.history]); S = {}
    S["pop2|w=30,g=0.5"] = pop2(G)
    S["pop|w=60"] = np.asarray(bl.popularity(G, H, [-1], 60))
    S["rp3|a=0.5,b=0"] = bl.rp3beta(G, H, [-1], 0.5, 0.0)
    try:
        S["ease|l=3000"] = ease32(G, H, 3000)
    except Exception as ex:
        log("EASE failed", ex)
    if PORT:
        S["012"] = Port012(W2, G, W2.follows).fit(0.01, 120).scores([c])
    S["ctl|own"] = bl.own_items(G, H, [-1]); S["ctl|random"] = ek.random_scores(G, H, [-1])
    if V == "K":
        wt = np.array([1 / pi.get(f, 1.0) for f in G.fans])
        S["htpop2"] = pop2(G, wt=wt)
    for n, s in S.items():
        for ts in (None, 0):
            rows.append(ek.evaluate(G, [c], np.asarray(s), n, tie_seed=ts).assign(tie="idx" if ts is None else "seed0", fans=len(G.fans), ents=len(G.ents)))
    pd.concat(rows).to_parquet(PART)
    log(pd.Timestamp(c.origin, unit="ms").date(), "targets", len(c.targets), "fans", len(G.fans), "ents", len(G.ents))
R = pd.concat(rows); R.to_parquet(OUT); os.remove(PART); log("done", len(R))
