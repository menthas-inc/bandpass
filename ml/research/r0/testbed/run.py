"""Round 0's baseline grid: every configuration on the fan task (validation, T = 2026-07-01) and the person's origins,
at every unit. Writes one parquet of rows per (task, unit) to the output folder; analyse.py makes the tables.

    ml/bin/py research/r0/testbed/run.py data/snapshots/<pinned>.db research/r0/testbed/out [units...]
"""
import os, sys, time
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from lib import evalkit as ek, baselines as bl
from lib.port012 import Port012

snap, out = sys.argv[1], sys.argv[2]
units = sys.argv[3:] or list(ek.UNITS)
os.makedirs(out, exist_ok=True)
T = ek.ms(os.environ.get("T", "2026-07-01"))   # a second global cutoff checks the fan task's answer
FAN_ONLY = os.environ.get("FAN_ONLY") == "1"
STRICT = os.environ.get("STRICT") == "1"   # sensitivity: selection-consistent fans only (evalkit.admissible strict)
WINDOWS = [30, 60, 90, 120, 180, 270, 365, 540, 730, 1095, 1825, None]
RP3 = [(a, b) for a in (0.5, 0.75, 1.0) for b in (0.0, 0.25, 0.5, 0.75)]
LAMS = [0.3, 1, 3, 10, 30, 100, 300, 1000, 3000, 1e4, 3e4, 1e5]
P012 = [(l2, st) for l2 in (0.001, 0.01, 0.1, 1.0) for st in (60, 120, 240)]
t0 = time.time()
log = lambda *a: print(f"[{time.time() - t0:7.0f}s]", *a, flush=True)
W = ek.load_world(snap)
log("world", len(W.edges), W.edges.src.value_counts().to_dict(), "pages100", len(W.pages100))


def grid(G, cases, drop_rows, unit):
    H = G.hist([c.history for c in cases])
    selves = [c.self_row for c in cases]
    rows = {}
    ev = lambda name, S: rows.__setitem__(name, ek.evaluate(G, cases, S, name))
    for w in WINDOWS:
        ev(f"pop|w={w}", bl.popularity(G, H, selves, w))
    for a, b in RP3:
        ev(f"rp3|a={a},b={b}", bl.rp3beta(G, H, selves, a, b))
    try:
        ease = bl.EASE(G, drop_rows)
        for lam in LAMS:
            ev(f"ease|l={lam:g}", ease.scores(H, lam))
    except MemoryError:
        log("EASE out of memory", unit)
    if unit in ("album", "label"):
        m = Port012(W, G, W.follows)
        pools = {}
        for l2, st in P012:
            ev(f"012|l2={l2:g},steps={st}", m.fit(l2, st).scores(cases, pools))
    ev("ctl|random", ek.random_scores(G, H, selves))
    ev("ctl|own", bl.own_items(G, H, selves))
    Xs = ek.shuffle_X(G, 0)
    for a, b in RP3:
        ev(f"shuf-rp3|a={a},b={b}", bl.rp3beta(G, H, selves, a, b, X=Xs))
    return rows


for unit in units:
  if not os.path.exists(f"{out}/fan_{unit}.parquet"):  # resumable: a finished part is kept
    G = ek.as_of(W, T, unit, strict=STRICT)
    cases = ek.fan_cases(W, G)
    log(unit, "fan task: graph", G.X.shape, "core", int((G.pop >= 2).sum()), "val cases", len(cases), "targets", sum(len(c.targets) for c in cases))
    rows = grid(G, cases, [c.self_row for c in cases], unit)
    pd.concat(rows.values()).assign(unit=unit, task="fan").to_parquet(f"{out}/fan_{unit}.parquet")
    log(unit, "fan task done")
  if not FAN_ONLY and not os.path.exists(f"{out}/person_{unit}.parquet"):
    prow = []
    for Gp, c in ek.person_cases(W, unit, strict=STRICT):
        log(unit, "origin", pd.Timestamp(c.origin, unit="ms").date(), c.tag, "graph", Gp.X.shape, "hist", len(c.history), "targets", len(c.targets))
        r = grid(Gp, [c], [], unit)
        prow += list(r.values())
    pd.concat(prow).assign(unit=unit, task="person").to_parquet(f"{out}/person_{unit}.parquet")
    log(unit, "person done")
