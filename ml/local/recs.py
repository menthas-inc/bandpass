"""Local recommendations (the person's plan, 2026-10-19): two stages over the whole crawled dataset, for the person only.

Stage 1, candidates for a fan as of a time T, from the graph of purchases dated before T:
  - the RP3 walk (alpha 0.5; FINAL.md hypothesis 1), top N;
  - EASE (lambda 300, the locked best baseline) on the most-held albums, top N;
  - new releases: albums first sold in the graph in the 60 days before T, the 200 most bought in the last 14 days, plus
    every new release from a band the fan has bought (popularity owns a release's first weeks: r2, C4).
Stage 2, a LightGBM LambdaRank ranker over those candidates. Training is forward in time: features as of a cutoff,
labels are the fan's purchases in the next 30 days. Fans are split by the harness's hash buckets (train for fitting,
val for the gate); the person is in training and never scored.

The gate: the ranker is served only if, on val fans at the newest cutoff, its recall@100 beats BLEND
(FINAL.md: log1p(1e4 * rp3_b0.2 / max) + log1p(own-band count)) with a paired lower bound above 0. Otherwise BLEND is
served. Either way data/recs/latest.json says which, with the evaluation.

    ml/bin/py --heavy local/recs.py train     # weekly: cutoffs, fit, evaluate, write data/recs/model/
    ml/bin/py --heavy local/recs.py predict   # nightly: the person's list as of now -> data/recs/latest.json
    ml/bin/py local/recs.py --self-check
"""
from __future__ import annotations
import glob, hashlib, json, os, sys, time
import numpy as np, pandas as pd, scipy.sparse as sp

ML = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ML, "data")
OUT = os.path.join(DATA, "recs")
DAY = 86_400_000
N_WALK, N_EASE, N_NEW = 300, 300, 200
EASE_ITEMS, EASE_LAMBDA = 20_000, 300.0
HALF_LIFE_DAYS = 90            # time decay of the history (ml/research/lead/decay: helps long histories)
HORIZON, NEW_DAYS, HOT_DAYS = 30, 60, 14
CUTOFFS = ["2026-04-01", "2026-05-01", "2026-06-01", "2026-07-01", "2026-08-01", "2026-09-15"]   # the last one is the gate's
FANS_PER_CUTOFF = 3_000
t0 = time.time(); log = lambda *a: print(f"[{time.time() - t0:6.0f}s]", *a, flush=True)


# ---------- data ----------
def ms(col: pd.Series) -> np.ndarray:
    """Epoch milliseconds from the release's dates: stored as integer milliseconds already; parse anything else."""
    if pd.api.types.is_numeric_dtype(col):
        return col.astype("float64").to_numpy()
    return (pd.to_datetime(col, utc=True).astype("int64") // 10**6).astype("float64").to_numpy()


def release_dir() -> str:
    vs = [d for d in glob.glob(os.path.join(DATA, "dataset", "v*")) if os.path.basename(d)[1:].isdigit()]
    return max(vs, key=lambda d: int(os.path.basename(d)[1:]))


def bucket(fan: int) -> str:
    """The harness's fan split (ml/dataset/bench.py bucket): train < 60 <= val < 80 <= locked."""
    h = int(hashlib.md5(str(fan).encode()).hexdigest(), 16) % 100
    return "train" if h < 60 else "val" if h < 80 else "locked"


def load():
    R = release_dir()
    C = pd.read_parquet(os.path.join(R, "tables", "collection.parquet"), columns=["fan_id", "album", "band_id", "label_id", "purchased", "is_person"])
    C = C.dropna(subset=["album", "purchased"])
    C = C.assign(t=ms(C.purchased).astype("int64")).drop(columns="purchased")
    C = C.sort_values("t").drop_duplicates(["fan_id", "album"])
    A = pd.read_parquet(os.path.join(R, "tables", "albums.parquet"), columns=["ent_type", "ent_id", "first_purchase", "band_id", "label_id"])
    person = int(C.fan_id[C.is_person].iloc[0])
    log("release", os.path.basename(R), "purchases", len(C), "fans", C.fan_id.nunique(), "albums", C.album.nunique())
    return C, A, person, os.path.basename(R)


# ---------- the graph as of T ----------
class Graph:
    def __init__(self, C: pd.DataFrame, T: int):
        E = C[C.t < T]
        held = E.album.value_counts()
        keep = held.index[held >= 2]                         # a degree-1 album links nobody to anybody
        E2 = E[E.album.isin(keep)]
        self.fans, fi = np.unique(E2.fan_id.to_numpy(), return_inverse=True)
        self.ents, ei = np.unique(E2.album.to_numpy(), return_inverse=True)
        self.X = sp.csr_matrix((np.ones(len(fi), np.float32), (fi, ei)), shape=(len(self.fans), len(self.ents)))
        self.pop = np.asarray(self.X.sum(0)).ravel()
        self.T = T
        self.col = pd.Index(self.ents)
        self.row = pd.Index(self.fans)
        self.band = E.drop_duplicates("album").set_index("album").band_id.reindex(self.ents).to_numpy()
        self.label = E.drop_duplicates("album").set_index("album").label_id.reindex(self.ents).to_numpy()
        tt = E2.t.to_numpy()
        self.recent = {d: np.bincount(ei[tt >= T - d * DAY], minlength=len(self.ents)) for d in (7, 30, 90)}
        self._ease = None

    def histories(self, C: pd.DataFrame, fans) -> dict:
        """Each fan's albums bought before T (all, even degree-1), with their times, bands and labels: one pass."""
        h = C[(C.t < self.T) & C.fan_id.isin(fans)]
        return {f: (x.album.to_numpy(), x.t.to_numpy(), x.band_id.to_numpy(), x.label_id.to_numpy()) for f, x in h.groupby("fan_id")}

    def walk(self, H: sp.csr_matrix, selves: np.ndarray) -> np.ndarray:
        """RP3 (alpha 0.5, beta 0): history -> other buyers -> their albums. The case's own row is skipped."""
        X, a = self.X, 0.5
        fdeg = np.asarray(X.sum(1)).ravel()
        Pui = sp.diags(np.where(fdeg > 0, 1 / np.maximum(fdeg, 1) ** a, 0).astype(np.float32)) @ X
        out = np.zeros((H.shape[0], X.shape[1]), np.float32)
        Hn = sp.diags(1 / np.maximum(np.asarray(H.sum(1)).ravel(), 1e-9)) @ H
        XT = X.T.tocsr()
        for own in (True, False):
            rows = np.flatnonzero((selves >= 0) == own)
            if not len(rows):
                continue
            d = self.pop - 1 if own else self.pop
            S1 = (Hn[rows] @ sp.diags(np.where(d > 0, 1 / np.maximum(d, 1) ** a, 0).astype(np.float32)) @ XT).toarray()
            if own:
                S1[np.arange(len(rows)), selves[rows]] = 0
            out[rows] = (Pui.T @ S1.T).T
        return out

    def ease(self, H: sp.csr_matrix) -> np.ndarray:
        """EASE^R on the EASE_ITEMS most-held albums; -inf elsewhere."""
        if self._ease is None:
            core = np.argsort(-self.pop)[:EASE_ITEMS]
            Xc = self.X[:, core].tocsr()
            # The Gram matrix in dense blocks of fans: the sparse product of popular albums is hundreds of millions of non-zeros.
            G = np.zeros((len(core), len(core)), np.float32)
            for a in range(0, Xc.shape[0], 4_000):
                Bk = Xc[a:a + 4_000].toarray()
                G += Bk.T @ Bk
            G[np.diag_indices_from(G)] += EASE_LAMBDA
            P = np.linalg.inv(G)
            B = -P / np.diag(P)
            B[np.diag_indices_from(B)] = 0
            self._ease = (core, B.astype(np.float32))
            log("ease ready", len(core))
        core, B = self._ease
        out = np.full((H.shape[0], len(self.ents)), -np.inf, np.float32)
        out[:, core] = H[:, core] @ B
        return out


# ---------- candidates and features ----------
FEATURES = ["rp3", "rp3_b02", "rp3_decay", "rp3_rank", "ease", "ease_rank", "src_walk", "src_ease", "src_new",
            "own_band", "own_band_days", "own_label", "pop", "pop7", "pop30", "pop90", "age_days", "hist_len",
            "last_days", "new_band_share", "blend"]


def cases(g: Graph, C: pd.DataFrame, fans: list, A: pd.DataFrame):
    """Candidates and features for fans as of g.T; returns one frame, one row per (fan, album)."""
    first = A.sort_values("ent_type").drop_duplicates("ent_id").set_index("ent_id").first_purchase.reindex(g.ents)   # 28 track ids collide with album ids: the album wins
    first = ms(first)
    age = (g.T - first) / DAY
    fresh = np.flatnonzero((age >= 0) & (age <= NEW_DAYS))
    hot = fresh[np.argsort(-g.recent[7][fresh] - 1e-3 * g.recent[30][fresh])[:N_NEW]]
    rows = []
    empty = (np.zeros(0), np.zeros(0), np.zeros(0), np.zeros(0))
    allh = g.histories(C, fans)
    for k in range(0, len(fans), 64):
        chunk = fans[k:k + 64]
        hs = [allh.get(f, empty) for f in chunk]
        Hi, Hj, Hw, Hd = [], [], [], []
        for i, (alb, tt, _, _) in enumerate(hs):
            j = g.col.get_indexer(alb); m = j >= 0
            Hi += [i] * int(m.sum()); Hj += list(j[m])
            Hw += list(np.ones(int(m.sum()))); Hd += list(np.power(0.5, (g.T - tt[m]) / (HALF_LIFE_DAYS * DAY)))
        shape = (len(chunk), len(g.ents))
        H = sp.csr_matrix((np.asarray(Hw, np.float32), (Hi, Hj)), shape=shape)
        Hdec = sp.csr_matrix((np.asarray(Hd, np.float32), (Hi, Hj)), shape=shape)
        selves = g.row.get_indexer(chunk)
        W = g.walk(H, selves); Wd = g.walk(Hdec, selves); EA = g.ease(H)
        Wb = W / np.maximum(g.pop, 1) ** 0.2
        for i, f in enumerate(chunk):
            alb, tt, bands, labels = hs[i]
            if len(alb) == 0:
                continue
            owned = set(g.col.get_indexer(alb)) - {-1}
            w, e = Wb[i].copy(), EA[i].copy()
            own = np.fromiter(owned, int) if owned else np.zeros(0, int)
            w[own] = -np.inf; e[own] = -np.inf
            top_w = np.argpartition(-w, N_WALK)[:N_WALK]; top_e = np.argpartition(-e, N_EASE)[:N_EASE]
            bset = set(pd.Series(bands).dropna().astype("int64"))
            band_new = fresh[np.isin(g.band[fresh], list(bset))] if bset else np.zeros(0, int)
            cand = np.unique(np.concatenate([top_w, top_e, hot, band_new]))
            cand = cand[~np.isin(cand, own)]
            if not len(cand):
                continue
            bc = pd.Series(bands).value_counts(); lc = pd.Series(labels).value_counts()
            blast = pd.Series(tt, index=bands).groupby(level=0).max() if len(bands) else pd.Series(dtype=float)
            cb, cl = g.band[cand], g.label[cand]
            own_band = np.array([bc.get(b, 0) for b in cb], float)
            own_band_days = np.array([(g.T - blast[b]) / DAY if b in blast.index else 9999 for b in cb], float)
            own_label = np.array([lc.get(l, 0) if l == l else 0 for l in cl], float)
            rank_w = pd.Series(-Wb[i][cand]).rank().to_numpy(); rank_e = pd.Series(-EA[i][cand]).rank().to_numpy()
            n_bands = pd.Series(bands).nunique()
            F = pd.DataFrame({
                "fan": f, "album": g.ents[cand], "T": g.T,
                "rp3": W[i][cand], "rp3_b02": Wb[i][cand], "rp3_decay": Wd[i][cand], "rp3_rank": rank_w,
                "ease": np.where(np.isfinite(EA[i][cand]), EA[i][cand], np.nan), "ease_rank": rank_e,
                "src_walk": np.isin(cand, top_w).astype(np.int8), "src_ease": np.isin(cand, top_e).astype(np.int8),
                "src_new": np.isin(cand, np.concatenate([hot, band_new])).astype(np.int8),
                "own_band": np.log1p(own_band), "own_band_days": own_band_days, "own_label": np.log1p(own_label),
                "pop": np.log1p(g.pop[cand]), "pop7": np.log1p(g.recent[7][cand]), "pop30": np.log1p(g.recent[30][cand]),
                "pop90": np.log1p(g.recent[90][cand]), "age_days": age[cand], "hist_len": np.log1p(len(alb)),
                "last_days": (g.T - tt.max()) / DAY, "new_band_share": n_bands / max(len(alb), 1),
            })
            mx = max(F.rp3_b02.max(), 1e-12)
            F["blend"] = np.log1p(1e4 * F.rp3_b02 / mx) + F.own_band   # FINAL.md's BLEND (own_band is already log1p)
            rows.append(F)
        log(f"T {pd.Timestamp(g.T, unit='ms').date()}: {min(k + 64, len(fans))}/{len(fans)} fans")
    return pd.concat(rows, ignore_index=True) if rows else pd.DataFrame(columns=["fan", "album", "T"] + FEATURES)


def labels(F: pd.DataFrame, C: pd.DataFrame, T: int):
    """1 where the fan bought the album in [T, T + HORIZON), and the fan's number of such albums (the recall denominator)."""
    fut = C[(C.t >= T) & (C.t < T + HORIZON * DAY)][["fan_id", "album"]]
    fut = fut[fut.fan_id.isin(F.fan.unique())]
    key = set(zip(fut.fan_id, fut.album))
    y = np.fromiter(((f, a) in key for f, a in zip(F.fan, F.album)), np.int8, len(F))
    return y, fut.groupby("fan_id").size()


# ---------- training, the gate, prediction ----------
def sample_fans(C, T, person, buckets, n, seed):
    before = C[C.t < T].groupby("fan_id").size()
    after = C[(C.t >= T) & (C.t < T + HORIZON * DAY)].fan_id.unique()
    after = set(after)
    ok = [f for f in before.index[before >= 5] if f in after and bucket(f) in buckets and f != person]
    rng = np.random.default_rng(seed)
    return sorted(rng.choice(ok, min(n, len(ok)), replace=False).tolist()) if ok else []


def recall_at(F, score, denom, k=100):
    """Per-fan recall@k of a score over the candidates; targets outside the candidates count as misses."""
    G = F.assign(s=score).sort_values(["fan", "s"], ascending=[True, False])
    hits = G.groupby("fan").head(k).groupby("fan").y.sum()
    return (hits.reindex(denom.index).fillna(0) / denom).rename("r")


def train():
    import lightgbm as lgb
    C, A, person, rel = load()
    parts = []
    for i, d in enumerate(CUTOFFS):
        T = int(pd.Timestamp(d, tz="UTC").value // 10**6)
        gate = i == len(CUTOFFS) - 1
        fans = sample_fans(C, T, person, ("val",) if gate else ("train",), FANS_PER_CUTOFF, i)
        if not gate:
            fans = sorted(set(fans) | ({person} if (C.fan_id == person).any() else set()))   # the person trains, never scores
        g = Graph(C, T)
        log(f"cutoff {d}: graph {len(g.fans):,} fans x {len(g.ents):,} albums; {len(fans)} sampled fans")
        F = cases(g, C, fans, A)
        F["y"], den = labels(F, C, T)
        F["gate"] = gate
        parts.append((F, den))
        log(f"cutoff {d}: {len(fans)} fans, {len(F):,} candidate rows, {int(F.y.sum()):,} positives, recall ceiling {F.groupby('fan').y.sum().sum() / den.sum():.3f}")
    tr = pd.concat([F for F, _ in parts if not F.gate.iloc[0]], ignore_index=True)
    va, den = next((F, d) for F, d in parts if F.gate.iloc[0])
    tr = tr.sort_values(["T", "fan"]); grp = tr.groupby(["T", "fan"], sort=False).size().to_numpy()
    model = lgb.LGBMRanker(objective="lambdarank", n_estimators=400, learning_rate=0.05, num_leaves=63, min_child_samples=50,
                           subsample=0.8, subsample_freq=1, colsample_bytree=0.8, lambdarank_truncation_level=100, verbose=-1)
    model.fit(tr[FEATURES], tr.y, group=grp, eval_at=[100])
    va = va.assign(model=model.predict(va[FEATURES]))
    res = {name: recall_at(va, va[col], den) for name, col in [("model", "model"), ("blend", "blend"), ("rp3", "rp3_b02"), ("pop7", "pop7")]}
    d = (res["model"] - res["blend"]).to_numpy()
    rng = np.random.default_rng(0); boot = np.array([d[rng.integers(0, len(d), len(d))].mean() for _ in range(2000)])
    ev = {"release": rel, "cutoff": CUTOFFS[-1], "val_fans": int(len(den)), "train_rows": int(len(tr)),
          "recall100": {k: round(float(v.mean()) * 100, 2) for k, v in res.items()},
          "model_minus_blend": [round(float(d.mean()) * 100, 2), round(float(np.percentile(boot, 2.5)) * 100, 2), round(float(np.percentile(boot, 97.5)) * 100, 2)],
          "gain": dict(sorted(zip(FEATURES, model.booster_.feature_importance("gain").round(1).tolist()), key=lambda x: -x[1]))}
    ev["serve"] = "model" if ev["model_minus_blend"][1] > 0 else "blend"
    os.makedirs(os.path.join(OUT, "model"), exist_ok=True)
    model.booster_.save_model(os.path.join(OUT, "model", "ranker.txt"))
    json.dump(ev, open(os.path.join(OUT, "model", "eval.json"), "w"), indent=1)
    log("eval", json.dumps({k: ev[k] for k in ("recall100", "model_minus_blend", "serve")}))


def reasons(r) -> list:
    out = []
    if r.own_band > 0: out.append(f"you own {int(round(np.expm1(r.own_band)))} from this band")
    if r.src_new and r.age_days <= NEW_DAYS: out.append(f"new: first sold {int(r.age_days)} days ago, {int(round(np.expm1(r.pop7)))} buys this week")
    if r.src_walk: out.append("bought by fans who buy what you buy")
    if r.src_ease and not r.src_walk: out.append("fits your collection's pattern")
    return out[:2]


def predict():
    import lightgbm as lgb
    C, A, person, rel = load()
    T = int(C.t.max()) + 1
    g = Graph(C, T)
    F = cases(g, C, [person], A)
    ev_path = os.path.join(OUT, "model", "eval.json")
    ev = json.load(open(ev_path)) if os.path.exists(ev_path) else {"serve": "blend"}
    if ev["serve"] == "model":
        F["score"] = lgb.Booster(model_file=os.path.join(OUT, "model", "ranker.txt")).predict(F[FEATURES])
    else:
        F["score"] = F.blend
    F = F.sort_values("score", ascending=False).head(200).reset_index(drop=True)
    items = [{"album_id": int(r.album), "band_id": None if pd.isna(b) else int(b), "label_id": None if pd.isna(l) else int(l),
              "score": round(float(r.score), 5), "rank": i + 1, "reasons": reasons(r),
              "new": bool(r.age_days <= NEW_DAYS), "age_days": round(float(r.age_days), 1)}
             for i, (r, b, l) in enumerate(zip(F.itertuples(), g.band[g.col.get_indexer(F.album)], g.label[g.col.get_indexer(F.album)]))]
    out = {"built_at": int(time.time() * 1000), "as_of": T, "release": rel, "fan_id": person, "served": ev["serve"],
           "eval": {k: ev.get(k) for k in ("cutoff", "recall100", "model_minus_blend")}, "items": items}
    os.makedirs(OUT, exist_ok=True)
    json.dump(out, open(os.path.join(OUT, "latest.json.tmp"), "w"))
    os.replace(os.path.join(OUT, "latest.json.tmp"), os.path.join(OUT, "latest.json"))
    log(f"predicted {len(items)} for the person, served {ev['serve']}")


def selfcheck():
    """A toy graph: the walk reaches a co-bought album, the history is excluded, labels and recall line up."""
    C = pd.DataFrame({"fan_id": [1, 1, 2, 2, 3, 3, 3], "album": [10, 11, 10, 12, 11, 12, 13], "band_id": [5, 6, 5, 7, 6, 7, 8],
                      "label_id": [np.nan] * 7, "t": [1, 2, 1, 2, 1, 2, 9 * DAY], "is_person": [True] + [False] * 6})
    A = pd.DataFrame({"ent_type": ["a"] * 4, "ent_id": [10, 11, 12, 13], "first_purchase": [1, 1, 2, 9 * DAY], "band_id": [5, 6, 7, 8], "label_id": [np.nan] * 4})
    g = Graph(C, 5 * DAY)
    assert set(g.ents) == {10, 11, 12}, g.ents
    global N_WALK, N_EASE, N_NEW, EASE_ITEMS
    N_WALK, N_EASE, N_NEW, EASE_ITEMS = 1, 1, 1, 3
    F = cases(g, C, [1], A)
    assert set(F.album) == {12}, F.album.tolist()       # 10 and 11 are the fan's own
    F["y"], den = labels(F, C, 5 * DAY)
    assert F.y.sum() == 0 and den.empty
    print("self-check ok")


if __name__ == "__main__":
    {"train": train, "predict": predict, "--self-check": selfcheck}[sys.argv[1]]()
