"""Freeze-and-place (the stability round's weekly placement; LOG.md "Round B", the person's decision: the atlas is
frozen and albums are placed into it week by week using that week's neighbour lists).

- `place`: the person's rule. An album not in the frozen atlas joins the sub-leaf most of its neighbours (from
  another graph, such as a retrain's) sit in. An album already placed moves only when a *different* sub-leaf holds
  at least `margin` of its neighbours: the frozen atlas otherwise stands.
- `measure`: an already-built tree's lift and person cut on a fan sample, the same arithmetic as `arm.run`'s
  measurement block, for a tree that `arm.run` did not itself build (a placed or a warm-started one)."""
from __future__ import annotations
import numpy as np
from cut import Tree, cut_share
from metrics import lift


def place(frozen_leaf, nbr, margin: float = 2 / 3):
    leaf = np.asarray(frozen_leaf)
    valid = nbr >= 0
    nbr_leaf = np.full(nbr.shape, -1, dtype=np.int64)
    nbr_leaf[valid] = leaf[nbr[valid]]
    L = int(leaf.max()) + 1
    out = leaf.copy()
    for i in range(len(leaf)):
        row = nbr_leaf[i][nbr_leaf[i] >= 0]
        if not len(row): continue
        counts = np.bincount(row, minlength=L); top = int(np.argmax(counts)); share = counts[top] / len(row)
        if leaf[i] < 0: out[i] = top
        elif top != leaf[i] and share >= margin: out[i] = top
    return out, int((out != leaf).sum())


def measure(parent, leaf, buyers, fz, k: int = 20, share: float = 0.3) -> dict:
    leaf = np.asarray(leaf); placed = leaf >= 0
    L = int(leaf[placed].max()) + 1 if placed.any() else 0
    tree = Tree(parent, np.bincount(leaf[placed], weights=np.asarray(buyers)[placed], minlength=L))
    on = lambda albums: leaf[albums][leaf[albums] >= 0]
    cut_fn = lambda t, f: cut_share(t, f, k=k, share=share)
    lifts, sizes = [], []
    for i in range(len(fz["hist_ptr"]) - 1):
        hist = np.bincount(on(fz["hist"][fz["hist_ptr"][i]:fz["hist_ptr"][i + 1]]), minlength=L)
        fut = on(fz["fut"][fz["fut_ptr"][i]:fz["fut_ptr"][i + 1]])
        if not len(fut) or not hist.sum(): continue
        nodes = cut_fn(tree, hist); sizes.append(len(nodes)); lifts.append(lift(tree, nodes, hist, fut))
    ph = np.bincount(on(fz["person"]), minlength=L); pn = cut_fn(tree, ph)
    return {"lift": float(np.mean(lifts)) if lifts else 0.0, "fans": len(lifts), "cut_size": float(np.mean(sizes)) if sizes else 0.0,
            "person": {"nodes": [int(x) for x in pn], "counts": [int(tree.totals(ph)[x]) for x in pn]}}
