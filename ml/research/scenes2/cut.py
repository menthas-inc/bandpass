"""A fan's ten as a cut of the scene tree (scenes round, task 1; PLAN.md "The idea").

The tree: `parent[n]` for every node, leaves first (0..L-1), -1 at a root; `pop[leaf]` everyone's purchases there.
A fan's cut starts at the top scenes (the root's children, or the roots when there are several) that hold their
purchases, and splits a node only where the fan's purchases inside it spread over its children differently from
everyone's: a G-test (likelihood ratio) at `alpha`, on a node holding at least `min_n` of the fan's purchases. The most
significant split goes first; at most `k` nodes. A split that would pass `k` takes out the fan's biggest children
that fit and leaves the parent standing as "the rest of it". A leaf maps to its nearest ancestor in the cut."""
from __future__ import annotations
import numpy as np
from scipy.stats import chi2


class Tree:
    def __init__(self, parent, pop):
        self.parent = np.asarray(parent, dtype=np.int64)
        self.L = len(pop)
        self.children: dict[int, list[int]] = {}
        for n, p in enumerate(self.parent):
            if p >= 0: self.children.setdefault(int(p), []).append(n)
        roots = [int(n) for n in np.flatnonzero(self.parent == -1)]
        self.top = self.children.get(roots[0], roots) if len(roots) == 1 else roots   # one root is "everything": start below it
        self.pop = self.totals(np.asarray(pop, dtype=np.float64))

    def totals(self, by_leaf) -> np.ndarray:
        """Every node's sum over its leaves."""
        out = np.zeros(len(self.parent)); out[:self.L] = by_leaf
        for leaf in np.flatnonzero(by_leaf):
            n = self.parent[leaf]
            while n >= 0: out[n] += by_leaf[leaf]; n = self.parent[n]
        return out

    def count(self, fan, node) -> float:
        return float(self.totals(np.asarray(fan, dtype=np.float64))[node])

    def above(self, node, ancestor) -> bool:
        n = self.parent[node]
        while n >= 0:
            if n == ancestor: return True
            n = self.parent[n]
        return False


def cut(tree: Tree, fan, k: int = 10, alpha: float = 1e-3, min_n: int = 8) -> list[int]:
    c = tree.totals(np.asarray(fan, dtype=np.float64))
    front = sorted((n for n in tree.top if c[n] > 0), key=lambda n: -c[n])[:k]

    own = lambda n: own_count(tree, c, front, n)

    def test(n):  # p of the fan's spread over n's remaining children against everyone's
        ch = [x for x in tree.children.get(n, []) if x not in front and tree.pop[x] > 0]
        if len(ch) < 2 or own(n) < min_n: return 1.0, ch
        obs = c[ch]; exp = tree.pop[ch] / tree.pop[ch].sum() * obs.sum()
        g = 2 * float(np.sum(np.where(obs > 0, obs * np.log(np.where(obs > 0, obs, 1) / exp), 0)))
        return float(chi2.sf(g, len(ch) - 1)), ch

    while True:
        tried = sorted(((p, n, ch) for n in front for p, ch in [test(n)] if p < alpha), key=lambda t: t[0])
        for _, n, ch in tried:
            held = sorted((x for x in ch if c[x] > 0), key=lambda x: -c[x])
            if len(front) - 1 + len(held) <= k:
                front = [x for x in front if x != n] + held          # split whole: only whole children are ever taken out
                break
            room = k - len(front)
            if room >= 1 and len(held) > 1:
                front = front + held[:room]                          # split partly: n stays as the rest of it
                if own(n) <= 0: front.remove(n)
                break
        else:
            break
    return sorted(front, key=lambda n: -own_count(tree, c, front, n))


def cut_share(tree: Tree, fan, k: int = 10, share: float = 0.3, min_n: int = 8) -> list[int]:
    """The person's rule (2026-12-05): start from every top scene that holds the fan's purchases, and split a node only
    where at least two of its children each hold `share` of the fan's purchases in it (70/30 splits, 80/20 does not);
    those children come out, the parent stays as the rest of it while it holds any. A node whose purchases all sit in
    one child moves down to it. Then the fan's `k` largest."""
    c = tree.totals(np.asarray(fan, dtype=np.float64))
    front = [n for n in tree.top if c[n] > 0]
    while True:
        own = {n: own_count(tree, c, front, n) for n in front}
        for n in sorted(front, key=lambda n: -own[n]):
            if own[n] < min_n: continue
            big = [x for x in tree.children.get(n, []) if x not in front and c[x] >= share * own[n]]
            if len(big) == 1 and c[big[0]] >= own[n]:            # all of it in one child: move down, nothing is lost
                front[front.index(n)] = big[0]
                break
            if len(big) >= 2:
                front += big
                if own_count(tree, c, front, n) <= 0: front.remove(n)
                break
        else:
            break
    return sorted(front, key=lambda n: -own_count(tree, c, front, n))[:k]


def own_count(tree: Tree, c, front, n) -> float:
    """The fan's purchases in n that no other node of the cut below it holds: each such node counted once, through its
    nearest ancestor in the cut (a grandchild under a child that stayed is the child's to subtract, not n's)."""
    s = set(int(x) for x in front)
    def nearest(d):
        a = int(tree.parent[d])
        while a >= 0 and a not in s: a = int(tree.parent[a])
        return a
    return c[n] - sum(c[d] for d in front if d != n and nearest(d) == n)


def assign(tree: Tree, nodes, leaf) -> int | None:
    """The node of the cut a leaf belongs to: its nearest ancestor in the cut (or itself), else None."""
    s = set(int(x) for x in nodes); n = int(leaf)
    while n >= 0:
        if n in s: return n
        n = int(tree.parent[n])
    return None
