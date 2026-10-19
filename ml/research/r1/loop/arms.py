"""A1 (prereg amendment 1): the arms as the extension would serve them, on round 0's protocol.
pop60 (day-dated, round 0) | pop60m (page months only, what the extension can compute) | rp3 a=0.5 b=0 | port012 shipped."""
import sys, pickle, sqlite3, json, time
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
import lib.evalkit as ek, lib.baselines as bl
from lib.port012 import Port012
SNAP = "/work/data/snapshots/crawl-20261017T184704.db"
W = pickle.load(open("/work/research/r1/loop/world.pkl", "rb"))
t0 = time.time(); log = lambda *a: print(f"[{time.time()-t0:6.0f}s]", *a, flush=True)
DAY = ek.DAY

PAGE = W.edges[W.edges.src != "list"].copy()
ts = pd.to_datetime(PAGE.t, unit="ms", utc=True).dt.tz_localize(None)
PAGE["m0"] = ts.dt.to_period("M").dt.start_time.astype("datetime64[ms]").astype("int64")
PAGE["m1"] = (ts.dt.to_period("M") + 1).dt.start_time.astype("datetime64[ms]").astype("int64")   # exclusive month end

def pop60m(G, H, selves, window_days=60):
    """Page edges existing before T whose calendar month overlaps [T - window, T): the extension stores page months only."""
    to = ek.unit_of(W, G.unit)
    e = PAGE[(PAGE.t < G.T) & (PAGE.m1 > G.T - window_days * DAY) & PAGE.fan.isin(G.fan_index)]
    ent = e.key.map(to)
    d = pd.DataFrame({"fan": e.fan.values, "ent": ent.values}).drop_duplicates()
    d = d[d.ent.isin(G.ent_index)]
    pop = np.bincount(d.ent.map(G.ent_index).values, minlength=len(G.ents)).astype(np.float32)
    return np.broadcast_to(pop, (H.shape[0], len(G.ents)))

def run(G, cases):
    H = G.hist([c.history for c in cases]); selves = [c.self_row for c in cases]
    out = {"pop60": ek.evaluate(G, cases, bl.popularity(G, H, selves, 60), "pop60"),
           "pop60m": ek.evaluate(G, cases, pop60m(G, H, selves), "pop60m"),
           "rp3": ek.evaluate(G, cases, bl.rp3beta(G, H, selves, 0.5, 0.0), "rp3")}
    m = Port012(W, G, W.follows)
    out["012"] = ek.evaluate(G, cases, m.fit(0.01, 120).scores(cases), "012")
    return out

# fan task: validation fans from the random round0-pages100 sample only (SYNTHESIS warning), T = 2026-07-01
conn = sqlite3.connect(f"file:{SNAP}?mode=ro", uri=True)
rnd_fans = {int(r[0]) for r in conn.execute("select json_extract(r.params,'$.fan_id') from responses r join jobs j on j.response_id = r.id where j.requester = 'round0-pages100' and r.outcome = 'ok'")}
G = ek.as_of(W, ek.ms("2026-07-01"), "album")
cases = [c for c in ek.fan_cases(W, G) if c.fan in rnd_fans]
log("fan cases", len(cases))
F = run(G, cases); log("fan done")
P = {k: [] for k in F}
for Gp, c in ek.person_cases(W, "album"):
    r = run(Gp, [c])
    for k in r: P[k].append(r[k])
    log("person origin", pd.Timestamp(c.origin, unit="ms").date(), c.tag, len(c.targets))
P = {k: pd.concat(v) for k, v in P.items()}
pickle.dump((F, P), open("/work/research/r1/loop/arms_rows.pkl", "wb"))

def fmt(t): return f"{100*t[0]:.2f} [{100*t[1]:.2f}, {100*t[2]:.2f}]"
for name, R in (("fan", F), ("person-pre", {k: v[v.tag == "pre"] for k, v in P.items()}), ("person-post", {k: v[v.tag == "post"] for k, v in P.items()})):
    print(f"\n== {name}")
    for k, v in R.items():
        s = ek.summary(v, boot=1000)
        print(f"  {k:7s} R@20 {fmt(s['recall@20'])}  R@100 {fmt(s['recall@100'])}  AUC {fmt(s['auc'])}  ceiling {100*s['ceiling'][0]:.1f}")
    for a, b in (("pop60m", "pop60"), ("012", "rp3"), ("012", "pop60m"), ("rp3", "pop60m"), ("012", "pop60")):
        for met in ("recall@20", "recall@100", "auc"):
            d = ek.paired(R[a], R[b], met, boot=2000)
            print(f"  {a}-{b} {met}: {100*d[0]:+.2f} [{100*d[1]:+.2f}, {100*d[2]:+.2f}]")
# self-check (pandas 3 start_time is datetime64[us]; the first run of this script scored pop60m as all zeros because of it)
assert PAGE.m1.min() > 10**12, "month bounds must be in ms"
