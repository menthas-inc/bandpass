"""The scenes round's automatic measures (task 2; PLAN.md phase 1).

- `lift`: how much better a fan's cut predicts where their next purchases land than everyone's spread does: the mean
  log of P_fan(node) / P_pop(node) over the future purchases, with the ten plus "the rest" as the partition and the
  fan's shares smoothed toward everyone's (`a` purchases' worth). A cut holding everything scores 0; a purchase outside
  the ten scores the fan's (smoothed) rest against everyone's.
- `blob_share`, `largest_share`: two of the kill rules.
- `best_match`, `kept`: stability, per cluster, as best-match Jaccard (Hennig's reading: 0.75 stable, 0.5 dissolved)."""
from __future__ import annotations
import numpy as np
from cut import Tree, assign, own_count


def lift(tree: Tree, nodes, hist, future_leaves, a: float = 1.0) -> float:
    c = tree.totals(np.asarray(hist, dtype=np.float64)); n = c[:tree.L].sum(); total = tree.pop[:tree.L].sum()
    p_pop = {x: own_count(tree, tree.pop, nodes, x) / total for x in nodes}
    p_fan = {x: (own_count(tree, c, nodes, x) + a * p_pop[x]) / (n + a) for x in nodes}
    rest_pop = max(1.0 - sum(p_pop.values()), 0.0)
    rest_fan = (n - sum(own_count(tree, c, nodes, x) for x in nodes) + a * rest_pop) / (n + a)
    if not len(future_leaves): return 0.0
    out = []
    for leaf in future_leaves:
        x = assign(tree, nodes, leaf)
        out.append(np.log(p_fan[x] / p_pop[x]) if x is not None else np.log(rest_fan / rest_pop))
    return float(np.mean(out))


def _blobs(leaf_of_album, band_of_album, least, over):
    leaf = np.asarray(leaf_of_album); band = np.asarray(band_of_album)
    size = np.bincount(leaf)
    pairs, cnt = np.unique(np.stack([leaf, band]), axis=1, return_counts=True)
    top = np.zeros(len(size)); np.maximum.at(top, pairs[0], cnt)
    big = size >= least
    return size, big, (top > over * size) & big


def blob_share(leaf_of_album, band_of_album, least: int = 10, over: float = 0.5) -> float:
    """The share of leaves (of at least `least` albums) whose one band holds more than `over` of them."""
    _, big, blob = _blobs(leaf_of_album, band_of_album, least, over)
    return float(blob.sum() / max(big.sum(), 1))


def blob_albums(leaf_of_album, band_of_album, least: int = 10, over: float = 0.5) -> float:
    """The share of albums that sit in such a leaf: the kill rule's measure (a one-band leaf of 20 albums costs little)."""
    size, _, blob = _blobs(leaf_of_album, band_of_album, least, over)
    return float(size[blob].sum() / max(size.sum(), 1))


def largest_share(leaf_of_album) -> float:
    return float(np.bincount(np.asarray(leaf_of_album)).max() / len(leaf_of_album))


def best_match(a, b) -> np.ndarray:
    """For each cluster of `a` (ids at or above 0, in order), its best Jaccard with any cluster of `b`; -1 is no cluster."""
    a = np.asarray(a); b = np.asarray(b)
    ids, sa = np.unique(a[a >= 0], return_counts=True)
    bi, sb = np.unique(b[b >= 0], return_counts=True); size_b = dict(zip(bi.tolist(), sb.tolist()))
    both = (a >= 0) & (b >= 0)
    pairs, inter = np.unique(np.stack([a[both], b[both]]), axis=1, return_counts=True)
    best = dict.fromkeys(ids.tolist(), 0.0); size_a = dict(zip(ids.tolist(), sa.tolist()))
    for x, y, i in zip(pairs[0].tolist(), pairs[1].tolist(), inter.tolist()):
        best[x] = max(best[x], i / (size_a[x] + size_b[y] - i))
    return np.array([best[x] for x in ids.tolist()])


def kept(a, b, at: float = 0.75) -> int:
    return int((best_match(a, b) >= at).sum())
