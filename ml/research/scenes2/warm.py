"""Warm-started Leiden (experiment 2, the stability round: a warm start is the direct fix for a fragile partition,
LOG.md "Round B"). The same bisection as `arm.leiden`, but each try starts from a given initial membership (another
week's leaves, by album row) instead of from scratch."""
from __future__ import annotations
import numpy as np
import leidenalg as la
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
