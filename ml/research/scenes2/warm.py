"""Warm-started Leiden (experiment 2, the stability round: a warm start is the direct fix for a fragile partition,
LOG.md "Round B"). The same bisection as `arm.leiden`, but each try starts from a given initial membership (another
week's leaves, by album row) instead of from scratch. `two_stage` rebuilds a two-stage tree (arm.run's own pieces,
unchanged) on top of a warm-started leaves step, since arm.run itself only knows the cold one."""
from __future__ import annotations
import numpy as np
import leidenalg as la
import arm
from arm import TINY, next_gamma


def leiden_warm(g, target: int, initial, tries: int = 24, quiet: bool = False):
    initial = list(map(int, initial))
    best, points, x = None, [], 0.0
    small = TINY if g.vcount() > 50 * target else 1
    for _ in range(tries):
        gamma = 10 ** x
        m = np.array(la.find_partition(g, la.RBConfigurationVertexPartition, weights="weight", resolution_parameter=gamma,
                                        seed=0, initial_membership=initial).membership)
        n = int((np.bincount(m) >= small).sum())
        if not quiet: print(f"leiden(warm) nodes {g.vcount():,} gamma {gamma:.4g} clusters {n:,} (target {target:,})", flush=True)
        if best is None or abs(n - target) < abs(best[0] - target): best = (n, m)
        if abs(n - target) <= 0.1 * target: break
        points.append((x, n)); x = next_gamma(points, target)
        if x is None: break
    return best[1]


def two_stage(cfg, data, initial_leaf):
    """`cfg["graph"]`'s two-stage tree (leaves, then sub-leaves of about `cfg["sub"]`, then the linkage tree over
    them), with the leaves step warm-started from `initial_leaf` (another atlas's leaves, by album row) instead of
    cold Leiden. Everything below the leaves step is `arm.run`'s own, unchanged. Returns (parent, leaf, unplaced)."""
    g = arm.album_graph(data, cfg["graph"], cfg["k"])
    raw = leiden_warm(g, cfg["leaves"], initial_leaf)
    placed = np.asarray(g.degree()) > 0
    coarse = np.full(len(raw), -1, np.int64); coarse[placed] = np.unique(raw[placed], return_inverse=True)[1]
    h = arm.contract(g.induced_subgraph(np.flatnonzero(placed)), coarse[placed])
    parent = arm.tree_linkage(h, cfg.get("flat", 2.0))
    fine, up = arm.subleaves(g, coarse, cfg["sub"])
    F = len(up)
    parent = np.concatenate([F + up, np.where(np.asarray(parent) >= 0, np.asarray(parent) + F, -1)])
    return parent, fine, int((~placed).sum())


if __name__ == "__main__":
    # python warm.py '<cfg json>' <data> <out> <initial leaf .npy path>: two_stage in its own process (app.py's
    # warm_two_stage). Leiden holds the interpreter for minutes; Modal's heartbeat, in the parent, must get through
    # (the first real arm was killed for it, 2026-12-05, arm.py's own fix: "arms now run in a child process").
    import json, os, sys
    cfg_, data_, out_, initial_path_ = json.loads(sys.argv[1]), sys.argv[2], sys.argv[3], sys.argv[4]
    parent_, fine_, unplaced_ = two_stage(cfg_, data_, np.load(initial_path_))
    os.makedirs(out_, exist_ok=True)
    np.savez(os.path.join(out_, "tree.npz.tmp.npz"), parent=parent_, leaf=fine_)
    os.replace(os.path.join(out_, "tree.npz.tmp.npz"), os.path.join(out_, "tree.npz"))
    json.dump({"unplaced": unplaced_}, open(os.path.join(out_, "result.json.tmp"), "w"))
    os.replace(os.path.join(out_, "result.json.tmp"), os.path.join(out_, "result.json"))
