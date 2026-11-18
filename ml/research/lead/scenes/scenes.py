"""Scenes (the person's question, 2026-10-19): co-purchase communities at three nested altitudes, fans as blends of them.

1. Albums with 5+ buyers form a graph: each keeps its 25 nearest by cosine over buyer sets, a buyer weighted by
   1/log2(2 + collection size) so heavy collectors do not bind everything. Subscription deliveries and bundle items
   (sale_item_type s, i) fold into one item per band: a monthly series is one taste, not thirteen.
2. Leiden finds the niche communities; the community graph is clustered again for the mid level and again for the
   broad one, so the three nest (niche in mid in broad).
3. A fan's taste is a tree: P(broad) P(mid | broad) P(niche | mid) P(album | niche), each conditional the fan's counts
   smoothed toward the population's (alpha). Where the fan buys a lot (electronic, say) their own niche shares win;
   where they buy little (rock) it falls back toward the broad level. No single altitude is forced.

    ml/bin/py --heavy research/lead/scenes/scenes.py eval     # forward-in-time test at 2026-09-15 against single levels
    ml/bin/py --heavy research/lead/scenes/scenes.py person   # the person's scenes as of now -> data/scenes/
    python research/lead/scenes/scenes.py person --fans 1,2   # the server's nightly (spec 006): each listed fan's scores -> <data>/scenes/<fan>.json
    ml/bin/py research/lead/scenes/scenes.py --self-check
"""
from __future__ import annotations
import glob, hashlib, json, os, sys, time
sys.path.insert(0, "/root/.cache/pylib")
import numpy as np, pandas as pd, scipy.sparse as sp

ML = os.environ.get("BANDPASS_ML", "/work"); DATA = os.environ.get("BANDPASS_DATA") or f"{ML}/data"; OUT = f"{DATA}/scenes"   # the server's volume (spec 006), else the Mac's
DAY = 86_400_000
MIN_BUYERS, K = 5, 25
TARGET = {"niche": 2_500, "mid": 300, "broad": 30}   # community counts to aim for
ALPHA = {"broad": 2.0, "mid": 5.0, "niche": 5.0}
t0 = time.time(); log = lambda *a: print(f"[{time.time() - t0:6.0f}s]", *a, flush=True)


def release() -> str:
    vs = [d for d in glob.glob(f"{DATA}/dataset/v*") if os.path.basename(d)[1:].isdigit()]
    return max(vs, key=lambda d: int(os.path.basename(d)[1:]))


def bucket(fan: int) -> str:
    h = int(hashlib.md5(str(fan).encode()).hexdigest(), 16) % 100
    return "train" if h < 60 else "val" if h < 80 else "locked"


def load():
    R = release()
    C = pd.read_parquet(f"{R}/tables/collection.parquet", columns=["fan_id", "album", "band_id", "label_id", "sale_item_type", "purchased", "is_person"])
    C = C.dropna(subset=["album", "purchased"])
    series = C.sale_item_type.isin(["s", "i"]) & C.band_id.notna()
    # An item: a positive album id, or minus the band id for a folded series.
    C["ent"] = np.where(series, -C.band_id.fillna(0).astype("int64"), C.album.astype("int64"))
    C["t"] = C.purchased.astype("int64")
    C = C.sort_values("t").drop_duplicates(["fan_id", "ent"])
    person = int(C.fan_id[C.is_person].iloc[0])
    log("release", os.path.basename(R), "purchases", len(C), "fans", C.fan_id.nunique(), "series rows folded", int(series.sum()))
    return C[["fan_id", "ent", "band_id", "label_id", "t"]].reset_index(drop=True), person


# ---------- 1. the album graph ----------
def knn_graph(E: pd.DataFrame):
    held = E.ent.value_counts()
    items = np.sort(held.index[held >= MIN_BUYERS].to_numpy())
    E = E[E.ent.isin(items)]
    fans, fi = np.unique(E.fan_id.to_numpy(), return_inverse=True)
    col = pd.Index(items); ei = col.get_indexer(E.ent.to_numpy())
    deg = np.bincount(fi, minlength=len(fans))
    w = (1 / np.log2(2 + deg[fi])).astype(np.float32)
    X = sp.csc_matrix((w, (fi, ei)), shape=(len(fans), len(items)))
    norm = np.sqrt(np.asarray(X.multiply(X).sum(0)).ravel()); X = X @ sp.diags(1 / np.maximum(norm, 1e-9)).astype(np.float32)
    XT, X = X.T.tocsr(), X.tocsr()
    rows, cols, vals = [], [], []
    for a in range(0, len(items), 1_000):
        # Each row's top K among its ~16k nonzeros, not over a dense 1,000 x all-albums block: 10x faster (2026-11-10), same picks bar ties.
        S = (XT[a:a + 1_000] @ X).tocsr()
        for i in range(S.shape[0]):
            c, d = S.indices[S.indptr[i]:S.indptr[i + 1]], S.data[S.indptr[i]:S.indptr[i + 1]]
            m = c != a + i; c, d = c[m], d[m]
            if len(d) > K: j = np.argpartition(-d, K)[:K]; c, d = c[j], d[j]
            rows.append(np.full(len(c), a + i)); cols.append(c); vals.append(d)
        if a % 20_000 == 0: log(f"knn {a:,}/{len(items):,}")
    r, c, v = np.concatenate(rows), np.concatenate(cols), np.concatenate(vals)
    keep = v > 0
    A = sp.coo_matrix((v[keep], (r[keep], c[keep])), shape=(len(items), len(items))).tocsr()
    A = A.maximum(A.T).tocoo()                              # symmetric: either side's nearest
    return items, A


# ---------- 2. three nested levels ----------
GAMMAS = (0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50)


def nearest_gamma(count, target, start):
    """The grid gamma whose community count is nearest the target in log terms. Counts rise with gamma, so from last
    run's pick it walks toward the target and stops at the first step that does no better: two or three partitions
    where trying all eleven took an hour at the niche level (2026-11-10). count(i) partitions at GAMMAS[i]."""
    i, seen = start, {}
    def off(j):
        if j not in seen: seen[j] = count(j)
        return abs(np.log(len(seen[j]) / target))
    seen[i] = count(i); step = 1 if len(seen[i]) < target else -1
    while 0 <= i + step < len(GAMMAS) and off(i + step) < off(i): i += step
    return i, seen[i]


def leiden_levels(items, A, start=None):
    """The three levels and the grid index each was found at (start: last run's indices, to begin the walk there)."""
    import igraph as ig, leidenalg as la
    m = A.row < A.col
    g = ig.Graph(n=len(items), edges=np.column_stack([A.row[m], A.col[m]]).tolist(), edge_attrs={"weight": A.data[m].tolist()})
    levels, picked, graph, member = {}, {}, g, np.arange(len(items))
    for name in ("niche", "mid", "broad"):
        part = lambda j: la.find_partition(graph, la.RBConfigurationVertexPartition, weights="weight", resolution_parameter=GAMMAS[j], seed=1, n_iterations=3)
        picked[name], best = nearest_gamma(part, TARGET[name], (start or {}).get(name, GAMMAS.index(1)))
        member = np.asarray(best.membership)[member]            # each album's community at this level
        levels[name] = member.copy()
        log(f"{name}: {len(best):,} communities (target {TARGET[name]:,}, gamma {GAMMAS[picked[name]]}); sizes median {int(np.median(np.bincount(member)))}, max {np.bincount(member).max():,}")
        graph = best.cluster_graph(combine_edges="sum")        # the next level clusters these communities
        graph.simplify(combine_edges="sum")
    return levels, picked


# ---------- 3. a fan as a tree of shares ----------
class Scenes:
    def __init__(self, items, levels, E):
        self.items, self.col = items, pd.Index(items)
        self.L = levels
        held = E[E.ent.isin(items)].ent.value_counts().reindex(items).fillna(0).to_numpy()
        self.pop = held
        self.p0 = {k: np.bincount(v, weights=held) / held.sum() for k, v in levels.items()}   # the population's shares
        self.parent_mid = self._parent("niche", "mid"); self.parent_broad = self._parent("mid", "broad")
        self.in_niche = held / np.bincount(levels["niche"], weights=held)[levels["niche"]]       # P(album | niche), by popularity

    def _parent(self, child, parent):
        out = np.zeros(self.L[child].max() + 1, int); out[self.L[child]] = self.L[parent]; return out

    def score(self, hist_ents, mode="tree", alpha=ALPHA):
        """Each album's probability for a fan with this history. mode: tree, or one of broad, mid, niche."""
        j = self.col.get_indexer(hist_ents); j = j[j >= 0]
        cnt = {k: np.bincount(v[j], minlength=v.max() + 1).astype(float) for k, v in self.L.items()}
        N = len(j)
        b, m, n = self.L["broad"], self.L["mid"], self.L["niche"]
        if mode != "tree":
            v = self.L[mode]; p = (cnt[mode] + alpha[mode] * self.p0[mode]) / (N + alpha[mode])
            return p[v] * (self.pop / np.bincount(v, weights=self.pop)[v])
        pb, pm, pn = self.parts(hist_ents, alpha)
        return pb * pm * pn * self.in_niche

    def parts(self, hist_ents, alpha=ALPHA):
        """Per album: the fan's P(broad), P(mid | broad) and P(niche | mid) for the album's communities (the tree's factors)."""
        j = self.col.get_indexer(hist_ents); j = j[j >= 0]
        cnt = {k: np.bincount(v[j], minlength=v.max() + 1).astype(float) for k, v in self.L.items()}
        N = len(j); b, m, n = self.L["broad"], self.L["mid"], self.L["niche"]
        pb = (cnt["broad"] + alpha["broad"] * self.p0["broad"]) / (N + alpha["broad"])
        p0_mid_given = self.p0["mid"] / self.p0["broad"][self.parent_broad]
        pm = (cnt["mid"] + alpha["mid"] * p0_mid_given) / (cnt["broad"][self.parent_broad] + alpha["mid"])
        p0_niche_given = self.p0["niche"] / self.p0["mid"][self.parent_mid]
        pn = (cnt["niche"] + alpha["niche"] * p0_niche_given) / (cnt["mid"][self.parent_mid] + alpha["niche"])
        return pb[b], pm[m], pn[n]


def recall_at(scores, hist, targets, col, k=100):
    s = scores.copy(); j = col.get_indexer(hist); s[j[j >= 0]] = -1
    top = set(col[np.argpartition(-s, k)[:k]])
    return len(top & set(targets)) / len(targets)


def evaluate():
    C, person = load()
    T = int(pd.Timestamp("2026-09-15", tz="UTC").value // 10**6)
    E = C[C.t < T]
    items, A = knn_graph(E); log("graph", f"{len(items):,} albums, {A.nnz // 2:,} edges")
    S = Scenes(items, leiden_levels(items, A)[0], E)
    fut = C[(C.t >= T) & (C.t < T + 30 * DAY) & C.ent.isin(items)]
    hist = E.groupby("fan_id").ent.apply(np.asarray)
    fans = [f for f in fut.fan_id.unique() if f != person and bucket(f) == "val" and f in hist.index and len(hist[f]) >= 5]
    rng = np.random.default_rng(0); fans = rng.choice(fans, min(2_000, len(fans)), replace=False)
    tg = fut.groupby("fan_id").ent.apply(set)
    rows = []
    for f in fans:
        h, t = hist[f], tg[f] - set(hist[f])
        if not t: continue
        r = {"fan": f, "hist": len(h)}
        for mode in ("tree", "broad", "mid", "niche"): r[mode] = recall_at(S.score(h, mode), h, t, S.col)
        r["pop"] = recall_at(S.pop.astype(float), h, t, S.col)
        rows.append(r)
    R = pd.DataFrame(rows); os.makedirs(OUT, exist_ok=True); R.to_csv(f"{OUT}/eval.csv", index=False)
    rng = np.random.default_rng(1)
    def ci(d): b = [d[rng.integers(0, len(d), len(d))].mean() for _ in range(2000)]; return f"{d.mean() * 100:+.2f} [{np.percentile(b, 2.5) * 100:+.2f}, {np.percentile(b, 97.5) * 100:+.2f}]"
    log(f"{len(R)} val fans, recall@100: " + ", ".join(f"{m} {R[m].mean() * 100:.2f}" for m in ("tree", "broad", "mid", "niche", "pop")))
    for m in ("broad", "mid", "niche", "pop"): log(f"tree - {m}: {ci((R.tree - R[m]).to_numpy())}")
    big = R["hist"] >= R["hist"].median()
    log(f"long histories (>= {int(R['hist'].median())}): tree - niche {ci((R.tree - R.niche)[big].to_numpy())}, tree - broad {ci((R.tree - R.broad)[big].to_numpy())}")


def person(fans: list | None = None):
    """The person's profile and scores; with `fans` (the server's listed fans), each one's scores to <fan>.json too. The
    graph and its levels are found once."""
    C, me = load()
    os.makedirs(OUT, exist_ok=True)
    items, A = knn_graph(C)
    gp = f"{OUT}/gammas.json"
    levels, picked = leiden_levels(items, A, json.load(open(gp)) if os.path.exists(gp) else None)
    json.dump(picked, open(gp, "w"))
    S = Scenes(items, levels, C)
    np.savez_compressed(f"{OUT}/levels.npz", items=items, **levels)
    h = C[C.fan_id == me].ent.to_numpy(); j = S.col.get_indexer(h); j = j[j >= 0]
    prof = {}
    for k in ("broad", "mid", "niche"):
        cnt = np.bincount(levels[k][j], minlength=levels[k].max() + 1)
        lift = (cnt / max(len(j), 1)) / np.maximum(S.p0[k], 1e-12)
        top = np.argsort(-cnt)[:15]
        prof[k] = [{"community": int(c), "yours": int(cnt[c]), "share": round(cnt[c] / max(len(j), 1), 4), "lift": round(float(lift[c]), 1), "size": int((levels[k] == c).sum()),
                    "members": items[levels[k] == c][np.argsort(-S.pop[levels[k] == c])][:12].tolist()} for c in top if cnt[c]]
    json.dump({"fan": me, "albums_in_graph": int(len(j)), "profile": prof}, open(f"{OUT}/person.json", "w"))
    sc = S.score(h, "tree"); np.save(f"{OUT}/person_scores.npy", sc)
    write_scores(items, sc)
    log("person", len(j), "albums in the graph; profile written")
    for fan in fans or []:
        hf = C[C.fan_id == fan].ent.to_numpy()
        if not len(hf):
            log(f"fan {fan}: no purchases in the release, no scores"); continue
        write_scores(items, S.score(hf, "tree"), f"{fan}.json")
        log(f"scores written for {fan}.json")


def write_scores(items, sc, name="scores.json"):
    """The extension's sort (spec 016): each graph album's percentile in the person's scene tree, 0 to 1 (1 closest)."""
    pct = (pd.Series(sc).rank(method="average").to_numpy() - 1) / max(len(sc) - 1, 1)
    keep = items > 0                                          # series (negative ids) are not albums a page shows
    json.dump({"built_at": int(time.time() * 1000), "ids": items[keep].astype(int).tolist(), "pct": np.round(pct[keep], 4).tolist()}, open(f"{OUT}/{name}.tmp", "w"))
    os.replace(f"{OUT}/{name}.tmp", f"{OUT}/{name}")   # a night that fails leaves yesterday's file


def asof(day: str):
    """Scenes from purchases before a date only, for a forward-in-time test of anything that uses them (local/recs.py)."""
    C, _ = load()
    T = int(pd.Timestamp(day, tz="UTC").value // 10**6)
    items, A = knn_graph(C[C.t < T])
    levels = leiden_levels(items, A)[0]
    os.makedirs(OUT, exist_ok=True)
    np.savez_compressed(f"{OUT}/levels-asof-{day}.npz", items=items, **levels)
    log("wrote", f"levels-asof-{day}.npz")


def selfcheck():
    """Two separate cliques: the tree puts a fan's mass on their own clique; nesting holds."""
    items = np.arange(1, 9)
    lv = {"niche": np.array([0, 0, 1, 1, 2, 2, 3, 3]), "mid": np.array([0, 0, 0, 0, 1, 1, 1, 1]), "broad": np.array([0] * 8)}
    E = pd.DataFrame({"ent": np.repeat(items, 3)})
    S = Scenes(items, lv, E)
    s = S.score(np.array([1, 2]), "tree")
    assert s[:2].sum() > s[4:6].sum() and abs(s.sum() - 1) < 1e-9, s
    assert (S.parent_mid == np.array([0, 0, 1, 1])).all()
    # The walk finds the same pick as trying every gamma, from either side, and stops early.
    counts = [3, 9, 30, 80, 200, 700, 2_000, 6_000, 20_000, 60_000, 90_000]
    for target in (1, 100, 2_500, 10**6):
        full = min(range(len(GAMMAS)), key=lambda j: abs(np.log(counts[j] / target)))
        for start in (0, 5, 10):
            tried = []
            i, _ = nearest_gamma(lambda j: tried.append(j) or [0] * counts[j], target, start)
            assert i == full, (target, start, i, full)
    tried = []; nearest_gamma(lambda j: tried.append(j) or [0] * counts[j], 2_500, 6); assert tried == [6, 7], tried
    print("self-check ok")


if __name__ == "__main__":
    if sys.argv[1] == "asof": asof(sys.argv[2])
    elif sys.argv[1] == "person": person([int(f) for f in sys.argv[sys.argv.index("--fans") + 1].split(",") if f.strip()] if "--fans" in sys.argv else None)
    else: {"eval": evaluate, "--self-check": selfcheck}[sys.argv[1]]()
