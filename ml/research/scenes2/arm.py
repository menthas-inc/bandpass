"""One arm of the scenes round (task 3; PLAN.md phase 1): a graph, a leaf resolution and a tree builder in, a tree and
its measures out, kept on disk under the arm's key so a rerun (or a restarted Modal container) does nothing twice.

- Leaves: Leiden (RB configuration) on the album graph, the resolution found by bisection to hit `leaves`; kept once a
  (graph, k, leaves) under `out/leaves/<key>/`, so both tree builders share them.
- Tree "leiden": Leiden again on the leaf graph (edges summed, loops kept), a level about a sixth the size of the one
  below, until `top` nodes or fewer are left. Tree "linkage": Paris (greedy average linkage, distance p(a)p(b)/w(a,b))
  on the leaf graph, merges within a factor `flat` of their parent's height folded into it.
- Measures: the mean lift of each sample fan's cut over their future purchases, the person's cut, the kill rules'
  inputs. `rules` decide the kill at return time and are not part of the key."""
from __future__ import annotations
import hashlib, heapq, json, math, os, time
import numpy as np
import igraph as ig
import leidenalg as la
from cut import Tree, cut, cut_share
from metrics import lift, blob_share, blob_albums, largest_share

RULES = {"min_leaves": 300, "largest": 0.05, "blobs": 0.1}     # blobs: the share of albums in one-band leaves (2026-12-05, was of leaves)
TINY = 5          # a cluster smaller than this is not counted toward the leaf target


from keys import key, leaves_key  # noqa: E402,F401


def album_graph(data, name, k) -> ig.Graph:
    z = np.load(os.path.join(data, f"graph-{name}.npz"))
    nbr, w = z["nbr"][:, :k], z["w"][:, :k]
    src = np.repeat(np.arange(len(nbr)), nbr.shape[1]); ok = (nbr.ravel() >= 0) & (nbr.ravel() != src)
    g = ig.Graph(n=len(nbr), edges=np.stack([src[ok], nbr.ravel()[ok]], 1).tolist(), edge_attrs={"weight": w.ravel()[ok].astype(float).tolist()})
    return g.simplify(multiple=True, loops=True, combine_edges="sum")       # i→j and j→i become one edge, their weights summed


def next_gamma(points, target):
    """The next log10 γ to try, from the (log10 γ, clusters) tried so far: the count grows with γ about as a power, so
    interpolate log count against log γ between the nearest tries either side of the target, kept inside the bracket;
    with one side only, step on (along the slope seen, at most 100 times); with one try, 100 times toward the target.
    None when there is nowhere to go: the count did not move between the last two tries, or γ is at 1e-4 or 1e4."""
    lt = math.log(target); below = [(x, n) for x, n in points if n < target]; above = [(x, n) for x, n in points if n >= target]
    if below and above:             # bracketed: narrow it, whatever the last two gave; stop only once it is too thin to split
        (x0, n0), (x1, n1) = max(below), min(above)
        if x1 - x0 < 1e-3: return None
        t = (lt - math.log(max(n0, 1))) / (math.log(n1) - math.log(max(n0, 1)))
        return x0 + min(max(t, 0.1), 0.9) * (x1 - x0)
    if len(points) >= 2 and points[-1][1] == points[-2][1]: return None
    inside = lambda x: None if any(abs(x - p) < 1e-9 for p, _ in points) else x
    if len(points) == 1: return inside(max(min(points[0][0] + (2.0 if below else -2.0), 4.0), -4.0))
    (xa, na), (xb, nb) = sorted(points)[-2:] if below else sorted(points)[:2]
    slope = (math.log(max(nb, 1)) - math.log(max(na, 1))) / (xb - xa) if xb != xa else 0
    edge = xb if below else xa; n_edge = nb if below else na
    step = (lt - math.log(max(n_edge, 1))) / slope if slope > 0 else (2.0 if below else -2.0)
    return inside(max(min(edge + max(min(step, 2.0), -2.0), 4.0), -4.0))


def leiden(g: ig.Graph, target: int, tries: int = 24, quiet: bool = False):
    """The membership whose count of clusters (of at least TINY members) is nearest `target`, by bisection on log γ."""
    best, points, x = None, [], 0.0
    small = TINY if g.vcount() > 50 * target else 1
    for _ in range(tries):
        gamma = 10 ** x
        m = np.array(la.find_partition(g, la.RBConfigurationVertexPartition, weights="weight", resolution_parameter=gamma, seed=0).membership)
        n = int((np.bincount(m) >= small).sum())
        if not quiet: print(f"leiden nodes {g.vcount():,} gamma {gamma:.4g} clusters {n:,} (target {target:,})", flush=True)
        if best is None or abs(n - target) < abs(best[0] - target): best = (n, m)
        if abs(n - target) <= 0.1 * target: break
        points.append((x, n)); x = next_gamma(points, target)
        if x is None: break
    return best[1]


def subleaves(g: ig.Graph, leaf, sub: int):
    """The atlas's lower level: inside each leaf of at least twice `sub` albums, Leiden on its own albums at about `sub`
    a part; a smaller leaf is one part. Returns each album's part (-1 where its leaf is) and each part's leaf."""
    leaf = np.asarray(leaf); fine = np.full(len(leaf), -1, np.int64); up = []
    order = np.argsort(leaf, kind="stable"); ls, starts = np.unique(leaf[order], return_index=True)
    for l, a, b in zip(ls, starts, list(starts[1:]) + [len(order)]):
        if l < 0: continue
        idx = order[a:b]
        m = leiden(g.induced_subgraph(idx.tolist(), implementation="create_from_scratch"), max(1, round(len(idx) / sub)), quiet=True) \
            if len(idx) >= 2 * sub else np.zeros(len(idx), np.int64)
        m = np.unique(m, return_inverse=True)[1]
        fine[idx] = len(up) + m; up += [int(l)] * (int(m.max()) + 1)
    return fine, np.array(up, np.int64)


def contract(g: ig.Graph, member) -> ig.Graph:
    h = g.copy(); h.contract_vertices(list(map(int, member)), combine_attrs=None)
    return h.simplify(multiple=True, loops=False, combine_edges="sum")      # loops kept: a node's strength counts its inside


def tree_leiden(h: ig.Graph, top: int = 12, ratio: int = 6) -> np.ndarray:
    L = h.vcount(); parent = [-1] * L; ids = list(range(L)); g = h
    while g.vcount() > top:
        m = leiden(g, max(2, g.vcount() // ratio))
        if m.max() + 1 >= g.vcount(): break                                   # stopped coarsening
        new = []
        for c in range(m.max() + 1):
            kids = [ids[i] for i in np.flatnonzero(m == c)]
            if len(kids) == 1: new.append(kids[0]); continue                 # no one-child chains
            new.append(len(parent)); parent.append(-1)
            for x in kids: parent[x] = new[-1]
        ids = new; g = contract(g, m)
    if len(ids) > 1:
        parent.append(-1)
        for x in ids: parent[x] = len(parent) - 1
    return np.array(parent)


def tree_linkage(h: ig.Graph, flat: float = 2.0) -> np.ndarray:
    L = h.vcount(); p = list(map(float, h.strength(weights="weight", loops=True)))
    nbr: list = [dict() for _ in range(L)]
    for e in h.es:
        a, b = e.tuple
        if a != b: nbr[a][b] = nbr[a].get(b, 0.0) + e["weight"]; nbr[b][a] = nbr[b].get(a, 0.0) + e["weight"]
    heap = [(p[a] * p[b] / w, a, b) for a in range(L) for b, w in nbr[a].items() if a < b]; heapq.heapify(heap)
    parent, height, alive = [-1] * L, [0.0] * L, [True] * L
    while heap:
        d, a, b = heapq.heappop(heap)
        if not (alive[a] and alive[b]): continue
        c = len(parent); parent += [-1]; height += [d]; alive += [True]; parent[a] = parent[b] = c; alive[a] = alive[b] = False
        new: dict = {}
        for x, w in (*nbr[a].items(), *nbr[b].items()):
            if x != a and x != b: new[x] = new.get(x, 0.0) + w
        nbr.append(new); p.append(p[a] + p[b]); nbr[a] = nbr[b] = None
        for x, w in new.items():
            nbr[x].pop(a, None); nbr[x].pop(b, None); nbr[x][c] = w
            heapq.heappush(heap, (p[c] * p[x] / w, c, x))
    # fold an inner node into its parent when the parent merged within `flat` of its height
    keep = [n < L or parent[n] < 0 or height[parent[n]] >= flat * height[n] for n in range(len(parent))]
    up = lambda n: (lambda q: q if q < 0 or keep[q] else up(q))(parent[n])
    old = [n for n in range(len(parent)) if keep[n]]; new_id = {n: i for i, n in enumerate(old)}
    return np.array([new_id[up(n)] if up(n) >= 0 else -1 for n in old])


def run(cfg, data, out, sample="a", rules=None) -> dict:
    rules = {**RULES, **(rules or {})}
    d = os.path.join(out, key(cfg, sample)); done = os.path.join(d, "result.json")
    if os.path.exists(done): stats = json.load(open(done))
    else:
        t0 = time.time(); os.makedirs(d, exist_ok=True)
        g = album_graph(data, cfg["graph"], cfg["k"])
        ld = os.path.join(out, "leaves", leaves_key(cfg)); lf = os.path.join(ld, "leaf.npy")
        if os.path.exists(lf): leaf = np.load(lf)
        else:
            leaf = leiden(g, cfg["leaves"]); os.makedirs(ld, exist_ok=True)
            np.save(lf + ".tmp.npy", leaf); os.replace(lf + ".tmp.npy", lf)
        # An album with no edge (no co-buyer among the training fans, or a model that never knew it) is in no leaf: as a
        # leaf of one it would stand alone at every level of the tree. Its purchases are left out of the fans' counts.
        placed = np.asarray(g.degree()) > 0; raw = leaf
        leaf = np.full(len(raw), -1, np.int64); leaf[placed] = np.unique(raw[placed], return_inverse=True)[1]
        h = contract(g.induced_subgraph(np.flatnonzero(placed)), leaf[placed])
        parent = tree_leiden(h, cfg.get("top", 12)) if cfg["tree"] == "leiden" else tree_linkage(h, cfg.get("flat", 2.0))
        print(f"tree {cfg['tree']} over {h.vcount():,} leaves done", flush=True)
        al = np.load(os.path.join(data, "albums.npz")); L = h.vcount(); coarse = leaf
        if cfg.get("sub"):          # the leaves become nodes over their parts: the fans' counts and cuts go down to the parts
            leaf, up = subleaves(g, coarse, cfg["sub"]); F = len(up)
            parent = np.concatenate([F + up, np.where(np.asarray(parent) >= 0, np.asarray(parent) + F, -1)]); L = F
            print(f"sub-leaves {F:,} under {h.vcount():,} leaves", flush=True)
        split = (lambda t, f: cut_share(t, f, k=cfg.get("cut", 10), share=cfg.get("share", 0.3))) if cfg.get("split") == "share" else \
                (lambda t, f: cut(t, f, k=cfg.get("cut", 10)))
        tree = Tree(parent, np.bincount(leaf[placed], weights=al["buyers"][placed], minlength=L))
        on = lambda albums: leaf[albums][leaf[albums] >= 0]
        fz = np.load(os.path.join(data, f"fans-{sample}.npz"))
        lifts, sizes = [], []
        for i in range(len(fz["hist_ptr"]) - 1):
            hist = np.bincount(on(fz["hist"][fz["hist_ptr"][i]:fz["hist_ptr"][i + 1]]), minlength=L)
            fut = on(fz["fut"][fz["fut_ptr"][i]:fz["fut_ptr"][i + 1]])
            if not len(fut) or not hist.sum(): continue
            nodes = split(tree, hist); sizes.append(len(nodes)); lifts.append(lift(tree, nodes, hist, fut))
        ph = np.bincount(on(fz["person"]), minlength=L); pn = split(tree, ph)
        size = np.bincount(coarse[placed])          # the kill rules judge the leaves, not their parts
        stats = {"cfg": cfg, "sample": sample, "leaves": int((size >= TINY).sum()), "tiny": int((size < TINY).sum()), "unplaced": int((~placed).sum()),
                 "nodes": int(len(parent)), "largest": largest_share(coarse[placed]), "blobs": blob_albums(coarse[placed], al["band"][placed]),
                 "blob_leaves": blob_share(coarse[placed], al["band"][placed]), **({"sub_leaves": L} if cfg.get("sub") else {}),
                 "lift": float(np.mean(lifts)) if lifts else 0.0, "fans": len(lifts), "cut_size": float(np.mean(sizes)) if sizes else 0.0,
                 "person": {"nodes": [int(x) for x in pn], "counts": [int(tree.totals(ph)[x]) for x in pn]},
                 "seconds": round(time.time() - t0, 1)}
        np.savez(os.path.join(d, "tree.npz"), parent=parent, leaf=leaf)
        json.dump(stats, open(done + ".tmp", "w")); os.replace(done + ".tmp", done)       # result.json last: its presence means done
    kill = [why for why, bad in (("too few leaves", stats["leaves"] < rules["min_leaves"]), ("largest leaf", stats["largest"] > rules["largest"]),
                                 ("band blobs", stats["blobs"] > rules["blobs"])) if bad]
    return {**stats, "kill": kill}


if __name__ == "__main__":
    # python arm.py '<cfg json>' <data> <out> <sample> ['<rules json>']: one arm in its own process (app.py's `arm`).
    import sys
    a = sys.argv[1:]
    run(json.loads(a[0]), a[1], a[2], sample=a[3], rules=json.loads(a[4]) if len(a) > 4 else None)
