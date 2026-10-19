"""The crawl replay scored with the testbed's protocol (lib/evalkit.py): every reported snapshot-world number comes from here.

World: the round0-pages100 fans (a hash-random 1,000 of the overlap crawl's 5,000) with their 100-item pages (or cut to their
newest 20: depth=20) and the round0-buyers dated lists. Validation-bucket fans are never fetchable; they are the fan task.
Each policy prefix gives an edge subset; evalkit.as_of builds the graph at T from it; rankers score the frozen cases.

    ml/bin/py research/r0/replay/replay_ek.py <depth 100|20> <variant full|sub1..|shuffled> [seeds]
    SNAP=<snapshot> to pin a snapshot (default: newest)
"""
from __future__ import annotations
import os, sys, time
from concurrent.futures import ProcessPoolExecutor
sys.path.insert(0, "/work"); sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np, pandas as pd
import lib.evalkit as ek
import lib.baselines as bl
import sim

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
T_FAN = ek.ms("2026-07-01")   # the testbed's fan-task cutoff
UNIT = os.environ.get("UNIT", "album")
STRICT = os.environ.get("STRICT") == "1"   # amendment 3: selection-consistent fans (as_of strict, min_shared = 9)
# amendment 3: the testbed's best configuration per family on the fan-task validation bucket (its equal 12-config grid)
TUNED = {"album": dict(pop=60, rp3=(0.5, 0.0), ease=1e4), "track": dict(pop=120, rp3=(0.5, 0.0), ease=1e5)} if os.environ.get("TUNED") == "1" else None
CTX = {}


def requester_fans(snap, requester):
    import sqlite3, json
    conn = sqlite3.connect(f"file:{snap}?mode=ro", uri=True)
    q = "select r.params from jobs j join responses r on r.id = j.response_id where r.endpoint = 'collection_items' and j.requester = ? and r.outcome = 'ok'"
    return {int(json.loads(p)["fan_id"]) for (p,) in conn.execute(q, (requester,))}


def build(depth: int, variant: str):
    snap = os.environ.get("SNAP") or max(__import__("glob").glob("/work/data/snapshots/crawl-*.db"), key=os.path.getmtime)
    W = ek.load_world(snap)
    if STRICT:
        W.min_shared = 9
    world_fans = requester_fans(snap, "round0-pages100") - {W.person}
    mine = requester_fans(snap, "r0-replay")
    e = W.edges
    pages_e = e[(e.src == "p100") & e.fan.isin(world_fans)].sort_values("t", ascending=False)
    if depth < 100:
        pages_e = pages_e.groupby("fan").head(depth)
    lists_e = e[e.src == "list"]
    evalf = {f for f in world_fans if ek.bucket(f) == "val"}
    locked = {f for f in world_fans if ek.bucket(f) == "locked"}
    fetchable = world_fans - evalf - locked   # the locked bucket stays out of everything
    if variant.startswith("sub"):
        fetchable = {f for f in fetchable if sim.h(f"{variant}:{f}") % 1000 < 500}
    # Replay world (sim.World): pages by fan, lists newest first. The person's lists only (round0-buyers).
    pages = {int(f): list(g.key) for f, g in pages_e[pages_e.fan.isin(fetchable)].groupby("fan")}
    lists = {k: list(zip(g.fan.astype(int), g.t)) for k, g in lists_e.sort_values("t", ascending=False).groupby("key")}
    RW = sim.World({f: [(k, 0) for k in v] for f, v in pages.items()}, lists, lambda k: k, W.person, sorted(W.owned.items(), key=lambda x: -x[1]))
    # Fixed reference cases, built on the full world (every page) so every policy is scored on the same targets.
    full_e = pd.concat([pages_e, lists_e, e[(e.src == "p100") & e.fan.isin(mine)]])
    person = ek.person_cases(W, UNIT, edges=pd.concat([pages_e, lists_e]), strict=STRICT)
    Gf = ek.as_of(W, T_FAN, UNIT, pd.concat([pages_e, lists_e]), strict=STRICT)
    fan_cases = [c for c in ek.fan_cases(W, Gf) if c.fan in evalf]
    for c in fan_cases:
        c.self_row = -1          # never in a policy's graph: their pages are not fetchable
    ego = ego_cases(W, e, mine)
    return dict(W=W, RW=RW, pages_e=pages_e, lists_e=lists_e, person=[(G.T, c) for G, c in person], fan_cases=fan_cases, ego=ego,
                U={G.T: set(G.ents) for G, _ in person} | {T_FAN: set(Gf.ents)}, snap=snap)


def ego_cases(W, e, mine):
    """Out-of-ego and off-world fans (r0-replay pages): history before T_FAN, targets in the next 90 days."""
    import csv
    groups = {}
    for name, label in (("ego-out-design.csv", "ego-out"), ("offworld-design.csv", "offworld")):
        p = os.path.join(OUT, name)
        if os.path.exists(p):
            for r in csv.DictReader(open(p)):
                groups[int(r["fan_id"])] = label
    to = ek.unit_of(W, UNIT)
    mineT = {to(k) for k in W.owned}
    x = e[(e.src == "p100") & e.fan.isin(mine)]
    out = {"ego-out": [], "offworld": []}
    for f, g in x.groupby("fan"):
        if int(f) not in groups:
            continue
        hist = sorted({to(k) for k, t in zip(g.key, g.t) if t < T_FAN})
        tg = sorted({to(k) for k, t in zip(g.key, g.t) if T_FAN <= t < T_FAN + ek.HORIZON} - set(hist) - mineT)
        if len(hist) >= 3 and tg:
            out[groups[int(f)]].append(ek.Case(int(f), hist, tg, -1, T_FAN, groups[int(f)]))
    return out


def _init(depth, variant):
    CTX.update(build(depth, variant))
    CTX["variant"] = variant
    # admissible(W, t) depends on t only (it reads the full world): memoised per process, evalkit itself untouched
    adm, cache = ek.admissible, {}
    ek.admissible = lambda W, *a: cache[a] if a in cache else cache.setdefault(a, adm(W, *a))
    unit, ucache = ek.unit_of, {}
    ek.unit_of = lambda W, *a: ucache[a] if a in ucache else ucache.setdefault(a, unit(W, *a))


def subset(log, cp):
    """Edges a crawl prefix fetched: the fetched fans' pages, and the fetched lists' memberships of fetched fans."""
    n_lists, n_pages = cp
    lists = [r[2] for r in log if r[1] == "list"][:n_lists]
    fans = [r[2] for r in log if r[1] == "page"][:n_pages]
    pe, le = CTX["pages_e"], CTX["lists_e"]
    return pd.concat([pe[pe.fan.isin(fans)], le[le.key.isin(lists) & le.fan.isin(fans)]])


def score(G, cases, shuffled=False):
    if not cases:
        return {}
    to = set(G.ent_index)
    H = G.hist([c.history for c in cases])
    selves = [-1] * len(cases)
    X = ek.shuffle_X(G, 0) if shuffled else None
    out = {}
    if TUNED:
        t = TUNED[UNIT]
        rk = [("pop", lambda: bl.popularity(G, H, selves, t["pop"])), ("rp3", lambda: bl.rp3beta(G, H, selves, *t["rp3"], X=X))]
        if not shuffled:
            rk.append(("ease", lambda: bl.EASE(G).scores(H, t["ease"])))
        else:
            rk.append(("rp3-real", lambda: bl.rp3beta(G, H, selves, *t["rp3"])))
    else:
        rk = [("pop", lambda: bl.popularity(G, H, selves)), ("rp3", lambda: bl.rp3beta(G, H, selves, 1.0, 0.5, X=X))]
    for name, f in rk:
        try:
            out[name] = ek.evaluate(G, cases, f(), name)
        except Exception as err:   # EASE on a near-empty early graph
            print("skip", name, G.X.shape, err, flush=True)
    return out


def job(args):
    policy, seed = args
    W, RW = CTX["W"], CTX["RW"]
    shuffled = CTX["variant"] == "shuffled"
    to = ek.unit_of(W, UNIT)
    mine = {to(k) for k in W.owned}
    rows, calls = [], []
    runs = [(T, [c], "person") for T, c in CTX["person"]] + [(ek.ms("2026-07-01"), None, "fans")]
    for T, cases, kind in runs:
        seeds = [k for k, t in RW.owned if t < T]
        log, cps = sim.replay(RW, policy, seeds, rng_seed=seed, as_of_ms=T)
        if kind == "fans":
            calls += [(policy, seed, c, k, str(t), why, v, s) for c, k, t, why, v, s in log]
        for b, cp in cps.items():
            if shuffled and TUNED and b != 2000:
                continue   # the tuned chance control runs at 2,000 calls only
            G = ek.as_of(W, T, UNIT, subset(log, cp), strict=STRICT)
            sets = {"person": cases} if kind == "person" else {"fans": CTX["fan_cases"], **CTX["ego"]}
            if kind == "fans":
                G.excluded = {G.ent_index[e] for e in mine if e in G.ent_index}
            for pop, cs in sets.items():
                for name, r in score(G, cs, shuffled).items():
                    r["pop"], r["policy"], r["seed"], r["budget"], r["lists"], r["pages"] = pop, policy, seed, b, cp[0], cp[1]
                    r["in_U"] = [t in CTX["U"][T] for t in r.target]
                    rows.append(r)
    return pd.concat(rows), calls


def main(depth, variant, n_seeds):
    os.makedirs(OUT, exist_ok=True)
    t0 = time.time()
    pols = [p for p in sim.POLICIES if not (variant == "shuffled" and p not in ("shipped", "pages-first", "null-pages", "uniform"))]
    if TUNED:
        pols = ["shipped"] if variant == "shuffled" else ["shipped", "pages-first", "null-pages", "lists150"]
    _init(depth, variant)   # once in the parent; forked workers inherit it
    import multiprocessing as mp
    with ProcessPoolExecutor(10, mp_context=mp.get_context("fork")) as ex:
        res = list(ex.map(job, [(p, s) for p in pols for s in range(n_seeds)]))
    rows = pd.concat([r for r, _ in res])
    tag = f"ek{depth}-{variant}" + (f"-tuned-{UNIT}" if TUNED else "") + ("-strict" if STRICT else "")
    rows.to_csv(os.path.join(OUT, f"{tag}.csv.gz"), index=False)
    if variant == "full":
        pd.DataFrame([c for _, cs in res for c in cs], columns=["policy", "seed", "call", "kind", "target", "reason", "via", "shared"]).to_csv(os.path.join(OUT, f"{tag}-calls.csv.gz"), index=False)
    print(tag, f"{time.time() - t0:.0f}s", len(rows), "rows", flush=True)


if __name__ == "__main__":
    main(int(sys.argv[1]), sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 8)
