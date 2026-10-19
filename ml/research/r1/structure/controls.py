"""Prereg addendum 1: the controls for blend and rrp3 on the same cases as run.py.
pop2|w,g (two-window popularity), shufblend|w,g (blend with RP3 on the shuffled graph), shufrrp3|w,a (first step on the
shuffled graph, last step the real recent edges). Writes <out>/ctl_<task>_<unit>.parquet.

    ml/bin/py research/r1/structure/controls.py T=2026-07-01 STRICT=1 <out_dir> fan|person [units...]
"""
import os, sys
sys.path.insert(0, "/work")
src = open("/work/research/r1/structure/run.py").read()
# reuse run.py's loader, rp3_two, recent_X and blend, without its main loop
exec(src.split("def grid(")[0])
exec("def covariates(" + src.split("def covariates(")[1].split("for unit in units:")[0])


def ctl_grid(G, cases, unit):
    H = G.hist([c.history for c in cases])
    selves = [c.self_row for c in cases]
    rows = {}
    ev = lambda name, S: rows.__setitem__(name, ek.evaluate(G, cases, S, name))
    pall = np.asarray(bl.popularity(G, H, selves, None))[0]
    m = np.median(pall[pall > 0]) if (pall > 0).any() else 1
    Xs = ek.shuffle_X(G, 0)
    sh = bl.rp3beta(G, H, selves, 0.5, 0.0, X=Xs)
    for w, g in BLEND:
        pw = np.asarray(bl.popularity(G, H, selves, w))
        ev(f"pop2|w={w},g={g}", np.broadcast_to((np.log1p(pw[0]) + g * np.log1p(pall / m)).astype(np.float32), pw.shape))
        ev(f"shufblend|w={w},g={g}", blend(pw, sh)(g))
    for w, a in RRP3:
        ev(f"shufrrp3|w={w},a={a}", rp3_two(G, H, selves, a, Xs, recent_X(G, w)))
    return rows


for unit in units:
    p = f"{out}/ctl_{task}_{unit}.parquet"
    if os.path.exists(p):
        continue
    if task == "fan":
        G = ek.as_of(W, T, unit, strict=STRICT)
        cases = ek.fan_cases(W, G)
        rows = list(ctl_grid(G, cases, unit).values())
    else:
        rows = []
        for Gp, c in ek.person_cases(W, unit, strict=STRICT):
            rows += list(ctl_grid(Gp, [c], unit).values())
    pd.concat(rows).assign(unit=unit, task=task).to_parquet(p)
    log(unit, task, "controls done")
