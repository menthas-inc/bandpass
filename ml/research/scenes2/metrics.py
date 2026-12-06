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


def stability(parent_a, leaf_a, nodes_a, parent_b, leaf_b, nodes_b) -> dict:
    """Two arms' trees (each its parent array, each album's leaf with -1 unplaced, and the person's cut): every leaf of
    a by its best match in b, and each of the person's nodes in a, as its set of albums, against the person's in b."""
    def person(parent, leaf, nodes):
        t = Tree(parent, np.bincount(leaf[leaf >= 0], minlength=int(leaf.max()) + 1))
        of = np.array([nodes.index(x) if (x := assign(t, nodes, l)) is not None else -1 for l in range(t.L)])
        return np.where(leaf >= 0, of[np.maximum(leaf, 0)], -1)
    la, lb = np.asarray(leaf_a), np.asarray(leaf_b)
    leaves, mine = best_match(la, lb), best_match(person(parent_a, la, list(nodes_a)), person(parent_b, lb, list(nodes_b)))
    return {"leaves_median": float(np.median(leaves)), "leaves_kept": float((leaves >= 0.75).mean()),
            "person": [round(float(x), 3) for x in mine], "person_kept": int((mine >= 0.75).sum()), "person_half": int((mine >= 0.5).sum())}
