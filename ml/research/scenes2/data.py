"""The scenes round's data, built once (task 4; PLAN.md phase 0) and read by every arm.

From one release and two weekly candidate models (`a` the older, `b` the newer, both as the jobs keep them: catalog.npz
and near.bin), into `out/`, one file a piece, each written whole or not at all, and a manifest of their sha256s. A
piece already there is not built again, so a container taken back starts from what it left.

No leak into the lift: the models train on the training bucket's fans only, so the co-purchase graphs read those fans
only too, and the fan samples are validation fans, their history before the cutoff (`days` before the newer model's T)
and their future in the days after it. The person's whole collection is kept apart.

- `albums`: the newer model's albums with an id of their own (5+ buyers): id, band, label, genre, buyers.
- `graph-co`, `graph-co-30`: each album's `k_co` nearest by cosine over buyer sets, a buyer weighted 1/log2(2 + their
  collection) (v1's scenes), as of T and 30 days earlier.
- `graph-near-a`, `graph-near-b`: each model's 100 nearest (near.bin), on these rows; an album a model did not know has
  none. near.bin keeps no scores: every edge weighs 1.
- `graph-both`: co-purchase, and for an album with under `both_under` buyers its `near-a` row instead (where near-a
  has one), at the median co-purchase weight. `graph-both-b` the same on `near-b`, `graph-both-30a` on `co-30` and
  `near-a`: the leader a retrain later, and a month and a retrain earlier, for the stability measure.
- `fans-a`, `fans-b`: two disjoint samples of validation fans (hist and fut as album rows), the person in both."""
from __future__ import annotations
import hashlib, json, os
import numpy as np

DAY = 86_400_000
COLUMNS = ["fan_id", "item_type", "item_id", "album", "band_id", "label_id", "genre_id", "purchased", "is_person"]


def bucket(fan: int) -> str:
    """The harness's fan split (ml/local/recs.py bucket)."""
    h = int(hashlib.md5(str(fan).encode()).hexdigest(), 16) % 100
    return "train" if h < 60 else "val" if h < 80 else "locked"


def cg():
    """The candidate model's own loaders (ml/cg/data.py), by path: this folder has a data.py of its own."""
    from importlib import util
    path = os.environ.get("CG_DATA") or os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "cg", "data.py")
    spec = util.spec_from_file_location("cgdata", path); m = util.module_from_spec(spec); spec.loader.exec_module(m)
    return m


def sha(path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for b in iter(lambda: f.read(1 << 22), b""): h.update(b)
    return h.hexdigest()


def save(path, **arrays):
    with open(path + ".part", "wb") as f: np.savez(f, **arrays)
    os.replace(path + ".part", path)


def knn_co(fan, row, n, k):
    """v1's graph (research/lead/scenes/scenes.py knn_graph) on given rows: each row's k nearest, -1 where fewer."""
    import scipy.sparse as sp
    fans, fi = np.unique(fan, return_inverse=True)
    deg = np.bincount(fi, minlength=len(fans))
    X = sp.csc_matrix(((1 / np.log2(2 + deg[fi])).astype(np.float32), (fi, row)), shape=(len(fans), n))
    norm = np.sqrt(np.asarray(X.multiply(X).sum(0)).ravel()); X = X @ sp.diags(1 / np.maximum(norm, 1e-9)).astype(np.float32)
    XT, X = X.T.tocsr(), X.tocsr()
    nbr = np.full((n, k), -1, np.int32); w = np.zeros((n, k), np.float32)
    for a in range(0, n, 1_000):
        S = (XT[a:a + 1_000] @ X).tocsr()
        for i in range(S.shape[0]):
            c, d = S.indices[S.indptr[i]:S.indptr[i + 1]], S.data[S.indptr[i]:S.indptr[i + 1]]
            m = (c != a + i) & (d > 0); c, d = c[m], d[m]
            j = np.argsort(-d, kind="stable")[:k]
            nbr[a + i, :len(j)] = c[j]; w[a + i, :len(j)] = d[j]
        if a % 50_000 == 0: print(f"co {a:,}/{n:,}", flush=True)
    return nbr, w


def near_rows(model, U, k=100):
    import pandas as pd
    rows = np.fromfile(os.path.join(model, "near.bin"), dtype="<i8").reshape(-1, k + 1)
    at = pd.Index(U); pos = at.get_indexer(rows[:, 0]); ok = pos >= 0
    nbr = np.full((len(U), k), -1, np.int32)
    nbr[pos[ok]] = at.get_indexer(rows[ok, 1:].ravel()).reshape(-1, k)        # a key not among these albums (or 0, none) is -1
    return nbr, np.ones((len(U), k), np.float32)


def build(release, model_a, model_b, out, k_co=50, days=30, fans=2000, min_hist=5, both_under=20) -> dict:
    import pandas as pd
    D = cg(); os.makedirs(out, exist_ok=True)
    cat = D.Catalog.load(os.path.join(model_b, "catalog.npz")); rows = cat.ids; U = cat.albums[rows - 1]
    T = int(cat.T); cutoff = T - days * DAY
    held = {}

    def purchases():                               # read once, and only when a piece needs it
        if "C" not in held:
            C = D.purchases(pd.read_parquet(os.path.join(release, "tables", "collection.parquet"), columns=COLUMNS))
            C = C[C.t < T]; C["row"] = pd.Index(U).get_indexer(C.album.to_numpy()); held["C"] = C[C.row >= 0]
        return held["C"]

    def of(C, kind):                               # a bucket per fan, not per row: 46 million md5s would take minutes
        f = C.fan_id.unique(); return C.fan_id.isin(f[[bucket(int(x)) == kind for x in f]])

    def co(upto):
        C = purchases(); C = C[(C.t < upto) & of(C, "train")]
        nbr, w = knn_co(C.fan_id.to_numpy(), C.row.to_numpy(), len(U), k_co); return {"nbr": nbr, "w": w}

    def both(co_name="co", near_name="near-a"):
        c, a = np.load(os.path.join(out, f"graph-{co_name}.npz")), np.load(os.path.join(out, f"graph-{near_name}.npz"))
        nbr, w = c["nbr"].copy(), c["w"].copy(); thin = (cat.count[rows] < both_under) & (a["nbr"][:, 0] >= 0)     # an album near-a never knew keeps its co-purchase row
        nbr[thin] = a["nbr"][thin, :k_co]; w[thin] = float(np.median(c["w"][c["nbr"] >= 0])) * (a["nbr"][thin, :k_co] >= 0)
        return {"nbr": nbr, "w": w}

    def samples():
        C = purchases(); person = np.unique(C.row[C.is_person].to_numpy())
        V = C[~C.is_person & of(C, "val")]
        h, f = V[V.t < cutoff].groupby("fan_id").row.apply(np.array), V[V.t >= cutoff].groupby("fan_id").row.apply(np.array)
        ids = np.array(sorted(set(h.index[h.map(len) >= min_hist]) & set(f.index)))
        ids = ids[np.random.default_rng(0).permutation(len(ids))]
        out_ = {}
        for name, take in (("fans-a", ids[:fans]), ("fans-b", ids[fans:2 * fans])):
            hs, fs = [h[x] for x in take], [f[x] for x in take]
            ptr = lambda xs: np.r_[0, np.cumsum([len(x) for x in xs])].astype(np.int64)
            cat_ = lambda xs: np.concatenate(xs).astype(np.int32) if xs else np.zeros(0, np.int32)
            out_[name] = {"fan": take.astype(np.int64), "hist_ptr": ptr(hs), "hist": cat_(hs), "fut_ptr": ptr(fs), "fut": cat_(fs), "person": person.astype(np.int32)}
        return out_

    pieces = {
        "albums": lambda: {"id": U, "band": cat.band_of[rows], "label": cat.label_of[rows], "genre": cat.genre_of[rows], "buyers": cat.count[rows]},
        "graph-co": lambda: co(T), "graph-co-30": lambda: co(T - 30 * DAY),
        "graph-near-a": lambda: dict(zip(("nbr", "w"), near_rows(model_a, U))), "graph-near-b": lambda: dict(zip(("nbr", "w"), near_rows(model_b, U))),
        "graph-both": both, "graph-both-b": lambda: both("co", "near-b"), "graph-both-30a": lambda: both("co-30", "near-a"),
        "fans-a": None, "fans-b": None,
    }
    built = []
    for name, make in pieces.items():
        path = os.path.join(out, f"{name}.npz")
        if os.path.exists(path): continue
        if make is None:                            # the two samples are drawn together, so they stay disjoint
            for n, arrays in samples().items():
                if not os.path.exists(os.path.join(out, f"{n}.npz")): save(os.path.join(out, f"{n}.npz"), **arrays); built.append(n)
            continue
        save(path, **make()); built.append(name); print("built", name, flush=True)
    man = {"release": os.path.basename(release.rstrip("/")), "model_a": os.path.basename(model_a.rstrip("/")), "model_b": os.path.basename(model_b.rstrip("/")),
           "T": T, "cutoff": cutoff, "cfg": {"k_co": k_co, "days": days, "fans": fans, "min_hist": min_hist, "both_under": both_under},
           "pieces": {n: {"sha256": sha(os.path.join(out, f"{n}.npz")), "bytes": os.path.getsize(os.path.join(out, f"{n}.npz"))} for n in pieces}}
    with open(os.path.join(out, "manifest.json.part"), "w") as f: json.dump(man, f, indent=1)
    os.replace(os.path.join(out, "manifest.json.part"), os.path.join(out, "manifest.json"))
    return {"built": built, "manifest": man}
