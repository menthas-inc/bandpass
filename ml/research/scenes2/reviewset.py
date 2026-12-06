"""A review set from an arm's kept tree (task 8): for each of the person's nodes, a recognise screen (some of their own
albums there, then the node's most bought) and an intrusion screen (`odd` of the node's albums and one from another of
the person's nodes, shuffled). The answer key goes to its own file, never into the set the page serves."""
from __future__ import annotations
from urllib.parse import quote
import numpy as np
from cut import Tree, assign


def node_of(parent, leaf, nodes) -> np.ndarray:
    """Each album's place in `nodes` (a cut of the tree), -1 for none."""
    leaf = np.asarray(leaf); nodes = list(nodes)
    t = Tree(parent, np.bincount(leaf[leaf >= 0], minlength=int(leaf.max()) + 1))
    at = np.array([nodes.index(x) if (x := assign(t, nodes, l)) is not None else -1 for l in range(t.L)])
    return np.where(leaf >= 0, at[np.maximum(leaf, 0)], -1)


def make(name, parent, leaf, person, nodes, buyers, ids, names, rng, own=8, size=12, odd=5, pool=50, intrusion=True):
    buyers = np.asarray(buyers); node_of_ = node_of(parent, leaf, nodes)
    key_of = lambda r: f"a{ids[r]}" if ids[r] > 0 else f"t{-ids[r]}"
    mine = set(int(r) for r in person)
    by_buyers = lambda rows: [int(r) for r in sorted(rows, key=lambda r: (-buyers[r], r)) if key_of(r) in names]
    item = lambda r: {"key": key_of(r), **{k: names[key_of(r)][k] for k in ("title", "artist", "art")},
                      **({"lead": int(names[key_of(r)]["track"])} if names[key_of(r)].get("track") else {}),
                      "url": names[key_of(r)].get("url") or "https://bandcamp.com/search?q=" + quote(f"{names[key_of(r)]['artist']} {names[key_of(r)]['title']}")}
    rows = [by_buyers(np.flatnonzero(node_of_ == i)) for i in range(len(nodes))]
    rec, intr, answer = [], [], {}
    for i, x in enumerate(nodes):
        shown = [r for r in rows[i] if r in mine][:own]
        shown += [r for r in rows[i] if r not in mine][:size - len(shown)]
        score = {}
        for r in rows[i]: score[names[key_of(r)]["artist"]] = score.get(names[key_of(r)]["artist"], 0) + int(buyers[r])
        rec.append({"id": f"r{x}", "ask": "recognise", "names": sorted(score, key=lambda a: -score[a])[:3], "items": [item(r) for r in shown],
                    "mine": int(np.isin(np.flatnonzero(node_of_ == i), list(mine)).sum()), "size": int((node_of_ == i).sum())})
        left = [r for r in rows[i] if r not in mine and r not in shown][:pool]
        others = [j for j in range(len(nodes)) if j != i and rows[j]]
        if not intrusion or len(left) < odd or not others: continue
        stray = [r for r in rows[int(rng.choice(others))] if r not in mine][:pool]
        if not stray: continue
        pick = [left[k] for k in rng.choice(len(left), odd, replace=False)] + [stray[int(rng.integers(len(stray)))]]
        order = rng.permutation(len(pick)); pick = [pick[k] for k in order]
        intr.append({"id": f"i{x}", "ask": "intrusion", "items": [item(r) for r in pick]})
        answer[f"i{x}"] = key_of(pick[int(np.flatnonzero(order == odd)[0])])
    S = {"name": name, "title": f"Scenes: {name}", "minutes": max(1, round(0.75 * (len(rec) + len(intr)))), "nodes": rec + intr}
    return S, answer
