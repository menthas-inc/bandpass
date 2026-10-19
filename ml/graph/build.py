"""The dataset as a graph for the dashboard (the person's ask, 2026-10-18): fans as nodes, each linked to its ten most
similar fans by what they bought, laid out by t-SNE on a low-rank embedding so close-knit groups sit together.

Per fan: shared (albums in common with the person), trend (how early they buy an album among its in-graph buyers,
0 = last, 1 = first), hub (how many fans count them among their ten nearest), community (Louvain on the kNN graph).
Reads graph/extract.py's extract (made on the host from the live crawl.db); writes data/graph/graph.json (atomically). Stays on this laptop: it holds public
profile URLs.

Run: python3 ml/graph/extract.py && ml/bin/py --heavy graph/build.py   (the graph page's Rebuild button runs both)
"""
import glob, json, os, sys, time
from collections import defaultdict
import numpy as np, pandas as pd, scipy.sparse as sp

DATA = "/work/data"
K = 10                 # neighbours per fan
MIN_HOLDERS = 3        # an album needs this many graph fans to count
MIN_ALBUMS = 5         # a fan needs this many counted albums to be a node
t0 = time.time(); log = lambda *a: print(f"[{time.time() - t0:5.0f}s]", *a, flush=True)


def person_id():
    m = max(glob.glob(f"{DATA}/dataset/v*/manifest.json"), key=os.path.getmtime)
    return int(json.load(open(m))["person_fan_id"])


def read():
    """graph/extract.py's output: fan -> album -> earliest purchased (str), and fan -> page path."""
    O = pd.read_csv(f"{DATA}/graph/extract/owned.tsv", sep="\t", dtype={"purchased": str}, keep_default_na=False)
    O = O.drop_duplicates(["fan", "album"])   # an album bought as a track and whole: either date will do
    owned = defaultdict(dict)
    for f, a, p in zip(O.fan.to_numpy(), O.album.to_numpy(), O.purchased.to_numpy()):
        owned[int(f)][int(a)] = p or None
    U = pd.read_csv(f"{DATA}/graph/extract/urls.tsv", sep="\t", keep_default_na=False)
    return owned, dict(zip(U.fan.astype(int), U.path))


def main():
    me = person_id()
    owned, url = read()
    log("fans with a page", len(owned), "urls", len(url))
    holders = defaultdict(int)
    for f, items in owned.items():
        for a in items: holders[a] += 1
    albums = sorted(a for a, n in holders.items() if n >= MIN_HOLDERS)
    col = {a: j for j, a in enumerate(albums)}
    fans = sorted(f for f, items in owned.items() if sum(a in col for a in items) >= MIN_ALBUMS or f == me)
    row = {f: i for i, f in enumerate(fans)}
    ri, ci, ti = [], [], []
    for f in fans:
        for a, p in owned[f].items():
            if a in col: ri.append(row[f]); ci.append(col[a]); ti.append(p)
    X = sp.csr_matrix((np.ones(len(ri), np.float32), (ri, ci)), shape=(len(fans), len(albums)))
    n_owned = len(owned); del owned, holders   # the 3 GB container needs the room for the neighbours and the layout
    log("nodes", len(fans), "albums", len(albums), "edges", X.nnz)

    # Embedding: idf-weighted, row-normalised, 64-d truncated SVD, then cosine.
    from sklearn.decomposition import TruncatedSVD
    idf = np.log(X.shape[0] / np.maximum(np.asarray(X.sum(0)).ravel(), 1)).astype(np.float32)
    Xw = X @ sp.diags(idf)
    Xw = sp.diags(1 / np.maximum(np.sqrt(np.asarray(Xw.multiply(Xw).sum(1)).ravel()), 1e-9)) @ Xw
    Z = TruncatedSVD(64, random_state=0).fit_transform(Xw).astype(np.float32)
    Z /= np.maximum(np.linalg.norm(Z, axis=1, keepdims=True), 1e-9)
    log("embedding")

    nb = np.zeros((len(fans), K), np.int64); nw = np.zeros((len(fans), K), np.float32)
    for k in range(0, len(fans), 500):
        S = Z[k:k + 500] @ Z.T
        S[np.arange(S.shape[0]), np.arange(k, k + S.shape[0])] = -1
        top = np.argpartition(-S, K, axis=1)[:, :K]
        nb[k:k + 500] = top; nw[k:k + 500] = np.take_along_axis(S, top, 1)
    hub = np.bincount(nb.ravel(), minlength=len(fans))
    log("knn")

    sets = [set(X.indices[X.indptr[i]:X.indptr[i + 1]]) for i in range(len(fans))]
    pairs = {}
    for i in range(len(fans)):
        for j, w in zip(nb[i], nw[i]):
            a, b = (i, int(j)) if i < j else (int(j), i)
            if (a, b) not in pairs: pairs[(a, b)] = (float(w), len(sets[a] & sets[b]))
    log("edges", len(pairs))

    import networkx as nx
    G = nx.Graph(); G.add_nodes_from(range(len(fans)))
    G.add_weighted_edges_from((a, b, w) for (a, b), (w, _) in pairs.items())
    comms = nx.community.louvain_communities(G, weight="weight", seed=1, resolution=1.0)
    comm = np.zeros(len(fans), np.int32)
    for c, members in enumerate(sorted(comms, key=len, reverse=True)):
        for m in members: comm[m] = c
    log("communities", len(comms)); del comms

    # Trend: per album with 5+ dated buyers, a buyer's place in time (0 last .. 1 first); a fan's mean over 5+ such albums.
    t = pd.to_datetime(pd.Series(ti), format="%d %b %Y %H:%M:%S GMT", errors="coerce").astype("int64").to_numpy()
    T = pd.DataFrame({"r": ri, "c": ci, "t": t})
    T = T[T.t > 0]
    T["n"] = T.groupby("c").t.transform("size")
    T = T[T.n >= 5]
    T["early"] = 1 - (T.groupby("c").t.rank(method="average") - 1) / (T.n - 1)
    g = T.groupby("r").early.agg(["mean", "size"])
    trend = np.full(len(fans), -1.0); ok = g["size"] >= 5
    trend[g.index[ok]] = g["mean"][ok].round(3)

    mine = sets[row[me]] if me in row else set()
    shared = np.array([len(s & mine) for s in sets])
    del sets, T, ti, ri, ci, G, Xw   # free the Python objects before the layout, inside 3 GB
    import gc; gc.collect()
    from sklearn.manifold import TSNE
    xy = TSNE(2, perplexity=40, init="pca", metric="cosine", random_state=0, n_jobs=-1).fit_transform(Z)
    log("layout")

    out = {
        "built_at": int(time.time() * 1000), "me": row.get(me, -1),
        "counts": {"fans_with_page": n_owned, "nodes": len(fans), "albums": len(albums), "purchases": int(X.nnz), "edges": len(pairs), "communities": int(comm.max()) + 1},
        "nodes": {"x": np.round(xy[:, 0], 2).tolist(), "y": np.round(xy[:, 1], 2).tolist(), "c": comm.tolist(), "s": shared.tolist(),
                  "t": trend.tolist(), "h": hub.tolist(), "n": np.diff(X.indptr).tolist(), "u": [url.get(f, "") for f in fans], "f": [int(f) for f in fans]},
        "edges": {"a": [a for a, b in pairs], "b": [b for a, b in pairs], "w": [round(w, 3) for w, _ in pairs.values()], "s": [s for _, s in pairs.values()]},
    }
    os.makedirs(f"{DATA}/graph", exist_ok=True)
    json.dump(out, open(f"{DATA}/graph/graph.json.tmp", "w"), separators=(",", ":"))
    os.replace(f"{DATA}/graph/graph.json.tmp", f"{DATA}/graph/graph.json")
    log("written", out["counts"])


def selfcheck():
    """Trend ranks the earliest buyer of an album 1 and the last 0."""
    T = pd.DataFrame({"r": [0, 1, 2], "c": [0, 0, 0], "t": [3, 1, 2]}); T["n"] = 3
    e = 1 - (T.groupby("c").t.rank(method="average") - 1) / (T.n - 1)
    assert e.tolist() == [0.0, 1.0, 0.5], e.tolist()
    print("self-check ok")


if __name__ == "__main__":
    selfcheck() if "--self-check" in sys.argv else main()
