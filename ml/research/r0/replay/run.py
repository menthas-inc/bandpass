"""Replay experiments. ml/bin/py research/r0/replay/run.py <world: export|snapshot> <stage: probe|main|control|nested> [seeds]

Writes rows to research/r0/replay/out/<world>-<stage>.csv and the inclusion log to out/<world>-inclusion.csv.gz.
"""
from __future__ import annotations
import datetime as dt, os, sys, time
from concurrent.futures import ProcessPoolExecutor
sys.path.insert(0, "/work"); sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pandas as pd
import sim

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
SHIP_MS = int(dt.datetime(2026, 9, 11, tzinfo=dt.timezone.utc).timestamp() * 1000)
FAN_T = 202609  # global fan cutoff: page items before Sept 2026 are history, Sept-Oct targets
FAN_T_MS = int(dt.datetime(2026, 9, 1, tzinfo=dt.timezone.utc).timestamp() * 1000)
W = None  # set per process


def ms(y, m):
    return int(dt.datetime(y, m, 1, tzinfo=dt.timezone.utc).timestamp() * 1000)


def origins():
    """Quarterly origins over the two years the pages reach, plus the shipping date (reported apart)."""
    return [ms(y, m) for y in (2024, 2025, 2026) for m in (1, 4, 7, 10) if ms(2024, 7) <= ms(y, m) <= ms(2026, 7)] + [SHIP_MS]


def eval_fans(world):
    """Close fans in the evaluation bucket: shared >= 3. The bucket: evalkit's validation bucket once the testbed ships it."""
    import lib.evalkit as ek
    inval = getattr(ek, "in_validation", None) or (lambda f: sim.h(f"r0-replay-eval:{f}") % 5 == 0)
    return sorted(f for f in world.pages if inval(f) and world.shared.get(f, 0) >= 3)


def load(world_name):
    if world_name == "export":
        return sim.world_from_export()
    import snapworld
    return snapworld.world_from_snapshot(os.environ.get("SNAP"), depth=int(world_name[4:]))


def ego_cases(world_name):
    """Out-of-ego fans (r0-replay random buyers of random discover releases): their 100-item pages, never world pages."""
    if world_name == "export":
        return []
    import snapworld
    from lib.bpdata import snapshot
    pages = snapworld.first_pages(snapshot(os.environ.get("SNAP")), "r0-replay")
    import csv
    design = os.path.join(OUT, "ego-out-design.csv")
    ids = {int(r["fan_id"]) for r in csv.DictReader(open(design))} if os.path.exists(design) else set()
    W = sim.World({f: [(f"{i['tralbum_type']}{i['tralbum_id']}", sim.month_of(snapworld.ts(i["purchased"])) if i.get("purchased") else 0) for i in its] for f, its in pages.items() if f in ids}, {}, CTX_FOLD[0], 0, [])
    return sim.fan_cases(W, list(W.pages), FAN_T)


CTX_FOLD = [None]


def _init(world_name, variant):
    global W, CTX
    W = load(world_name)
    ev = eval_fans(W)
    fan_cs = sim.fan_cases(W, ev, FAN_T)
    CTX_FOLD[0] = W.fold
    eg = [c for c in ego_cases(world_name) if c.fan not in W.pages]
    Wr = W.without(ev)
    if variant.startswith("shuffled"):
        Wr = Wr.shuffled(int(variant[8:] or 0))
    elif variant.startswith("sub"):
        Wr = Wr.subsample(0.5, variant)
    people = sim.person_cases(Wr, origins(), ship_ms=SHIP_MS)
    CTX = {"W": Wr, "people": people, "fan_cases": fan_cs, "ego_cases": eg, "U": {}}


def job(args):
    policy, seed, ctx = args
    Wr = CTX["W"]
    rows, inc = [], []
    runs = [("person", T, seeds, {"person": [case]}) for T, seeds, case in CTX["people"]]
    gseeds = [k for k, t in sorted(Wr.owned, key=lambda x: -x[1]) if t < FAN_T_MS]
    runs.append(("fans", FAN_T_MS, gseeds, {"fans": CTX["fan_cases"], "ego-out": CTX["ego_cases"]}))
    for kind, T, seeds, sets in runs:
        mT = sim.month_of(T)
        U = CTX["U"].setdefault(mT, sim.universe(Wr, mT))
        log, cps = sim.replay(Wr, policy, seeds, rng_seed=seed, as_of_ms=T)
        for b, cp in cps.items():
            idx = sim.graph_at(Wr, log, cp, mT, T)
            for pop, cases in sets.items():
                for r in sim.score_cases(idx, cases, U):
                    rows.append({"pop": pop, "T": T, "policy": policy, "seed": seed, "budget": b, "lists": cp[0], "pages": cp[1], **r})
        pop = kind
        if pop == "fans":
            inc += [{"policy": policy, "seed": seed, "call": c, "kind": k, "target": t, "reason": why, "via": v, "shared": s} for c, k, t, why, v, s in log]
    return rows, inc


def main(world_name, stage, n_seeds):
    os.makedirs(OUT, exist_ok=True)
    variants = {"main": ["full"], "control": ["shuffled1", "shuffled2"], "nested": ["sub1", "sub2", "sub3", "sub4"], "probe": ["full"]}[stage]
    pols = sim.POLICIES if stage != "probe" else ("shipped", "uniform")
    allrows, allinc = [], []
    for variant in variants:
        t0 = time.time()
        with ProcessPoolExecutor(10, initializer=_init, initargs=(world_name, variant)) as ex:
            for rows, inc in ex.map(job, [(p, s, None) for p in pols for s in range(n_seeds)]):
                for r in rows:
                    r["variant"] = variant
                allrows += rows
                if variant == "full":
                    allinc += inc
        print(variant, f"{time.time() - t0:.0f}s", flush=True)
    pd.DataFrame(allrows).to_csv(os.path.join(OUT, f"{world_name}-{stage}.csv"), index=False)
    if allinc:
        pd.DataFrame(allinc).to_csv(os.path.join(OUT, f"{world_name}-{stage}-calls.csv.gz"), index=False)


if __name__ == "__main__":
    world_name, stage = sys.argv[1], sys.argv[2]
    main(world_name, stage, int(sys.argv[3]) if len(sys.argv) > 3 else 8)
