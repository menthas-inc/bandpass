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
    ml/bin/py --heavy local/recs.py train --scenes   # also the scenes ablation (lost on 2026-10-19: research/lead/scenes/RESULT.md)
    ml/bin/py --heavy local/recs.py predict   # nightly: the person's list as of now -> data/recs/latest.json
    python local/recs.py predict --fans 1,2   # the server's nightly (spec 006): one list per listed fan -> <data>/recs/<fan>.json
    ml/bin/py local/recs.py --self-check
"""
from __future__ import annotations
import glob, hashlib, json, os, sys, time
import numpy as np, pandas as pd, scipy.sparse as sp

ML = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.environ.get("BANDPASS_DATA") or os.path.join(ML, "data")   # the server's volume (spec 006), else the Mac's folder
OUT = os.path.join(DATA, "recs")
DAY = 86_400_000
N_WALK, N_EASE, N_NEW, N_SCENE = 300, 300, 200, 200
EASE_ITEMS, EASE_LAMBDA = 20_000, 300.0
HALF_LIFE_DAYS = 90            # time decay of the history (ml/research/lead/decay: helps long histories)
HORIZON, NEW_DAYS, HOT_DAYS = 30, 60, 14
N_CUTOFFS, CUTOFF_STEP, GATE_GAP = 5, 30, 45   # training cutoffs, days apart, the newest GATE_GAP days before the gate's: its labels end before the gate
FANS_PER_CUTOFF = 3_000        # fans a training cutoff, and the gate's
LOOK_BACK = 180                # days the gate may move back to find that many
SCENES = os.path.join(DATA, "scenes")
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


def load(rel: str | None = None):
    R = os.path.join(DATA, "dataset", rel) if rel else release_dir()
    C = pd.read_parquet(os.path.join(R, "tables", "collection.parquet"), columns=["fan_id", "album", "band_id", "label_id", "sale_item_type", "purchased", "is_person"])
    C = C.dropna(subset=["album", "purchased"])
    # The scenes' item (research/lead/scenes): a subscription or bundle delivery is minus its band id, anything else its album.
    series = C.sale_item_type.isin(["s", "i"]) & C.band_id.notna()
    C["ent"] = np.where(series, -C.band_id.fillna(0).astype("int64"), C.album.astype("int64"))
    C = C.drop(columns="sale_item_type")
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
        return {f: (x.album.to_numpy(), x.t.to_numpy(), x.band_id.to_numpy(), x.label_id.to_numpy(), x.ent.to_numpy()) for f, x in h.groupby("fan_id")}

    def walk(self, H: sp.csr_matrix, selves: np.ndarray, Xa: sp.csr_matrix | None = None, Xb: sp.csr_matrix | None = None) -> np.ndarray:
        """RP3 (alpha 0.5, beta 0): history -> other buyers -> their albums. The case's own row is skipped. `Xa`, `Xb`: the
        two steps' edges weighted otherwise (recs2's walks by the purchase's age), the degrees still the graph's own counts."""
        X, a = self.X, 0.5
        fdeg = np.asarray(X.sum(1)).ravel()
        Pui = sp.diags(np.where(fdeg > 0, 1 / np.maximum(fdeg, 1) ** a, 0).astype(np.float32)) @ (X if Xb is None else Xb)
        out = np.zeros((H.shape[0], X.shape[1]), np.float32)
        Hn = sp.diags(1 / np.maximum(np.asarray(H.sum(1)).ravel(), 1e-9)) @ H
        XT = (X if Xa is None else Xa).T.tocsr()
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
            Xc = self.X[:, core].tocsc(); XcT = Xc.T.tocsr()
            # The Gram matrix by column blocks, sparse times dense: a sparse product of popular albums is hundreds of
            # millions of non-zeros, and dense fan blocks spend ~70 TFLOP on zeros.
            G = np.zeros((len(core), len(core)), np.float32)
            for a in range(0, len(core), 1_000):
                G[:, a:a + 1_000] = XcT @ Xc[:, a:a + 1_000].toarray()
            G[np.diag_indices_from(G)] += EASE_LAMBDA
            # In place (Cholesky, then the inverse from it): np.linalg.inv's LU and copies thrashed in 16 GB on v5.
            from scipy.linalg import lapack
            c, info = lapack.spotrf(G, lower=0, overwrite_a=1, clean=0); assert info == 0, info
            P, info = lapack.spotri(c, lower=0, overwrite_c=1); assert info == 0, info
            P = np.triu(P) + np.triu(P, 1).T                  # spotri fills the upper triangle only
            B = P; B /= -np.diag(B).copy()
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
SCENE_FEATURES = ["scene_tree", "scene_rank", "scene_pb", "scene_pm", "scene_pn", "src_scene"]


def scenes(C: pd.DataFrame, T: int, levels_path: str):
    """The scene tree (research/lead/scenes) from saved levels, its popularity as of T."""
    sys.path.insert(0, os.path.join(ML, "research", "lead", "scenes"))
    from scenes import Scenes
    lv = np.load(levels_path)
    return Scenes(lv["items"], {k: lv[k] for k in ("broad", "mid", "niche")}, C[C.t < T])


def cases(g: Graph, C: pd.DataFrame, fans: list, A: pd.DataFrame, S=None, extra: dict | None = None):
    """Candidates and features for fans as of g.T; returns one frame, one row per (fan, album). With S (the scenes),
    the top N_SCENE by scene-tree score join the candidates and every row gets the scene features. `extra` (research,
    2026-12-01; the night passes none): {fan: album ids} from an outside source, a candidate model's list; those the
    graph holds join that fan's candidates with every feature, and `src_extra` marks the rows the outside list named."""
    first = A.sort_values("ent_type").drop_duplicates("ent_id").set_index("ent_id").first_purchase.reindex(g.ents)   # 28 track ids collide with album ids: the album wins
    first = ms(first)
    age = (g.T - first) / DAY
    fresh = np.flatnonzero((age >= 0) & (age <= NEW_DAYS))
    hot = fresh[np.argsort(-g.recent[7][fresh] - 1e-3 * g.recent[30][fresh])[:N_NEW]]
    rows = []
    empty = (np.zeros(0), np.zeros(0), np.zeros(0), np.zeros(0), np.zeros(0))
    if S is not None:
        gi = g.col.get_indexer(S.items)                     # scene item -> graph album (series and thin albums: -1)
        sidx = np.full(len(g.ents), -1); sidx[gi[gi >= 0]] = np.flatnonzero(gi >= 0)
    allh = g.histories(C, fans)
    for k in range(0, len(fans), 64):
        chunk = fans[k:k + 64]
        hs = [allh.get(f, empty) for f in chunk]
        Hi, Hj, Hw, Hd = [], [], [], []
        for i, (alb, tt, _, _, _) in enumerate(hs):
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
            alb, tt, bands, labels, ents = hs[i]
            if len(alb) == 0:
                continue
            owned = set(g.col.get_indexer(alb)) - {-1}
            w, e = Wb[i].copy(), EA[i].copy()
            own = np.fromiter(owned, int) if owned else np.zeros(0, int)
            w[own] = -np.inf; e[own] = -np.inf
            top_w = np.argpartition(-w, N_WALK)[:N_WALK]; top_e = np.argpartition(-e, N_EASE)[:N_EASE]
            bset = set(pd.Series(bands).dropna().astype("int64"))
            band_new = fresh[np.isin(g.band[fresh], list(bset))] if bset else np.zeros(0, int)
            top_s = np.zeros(0, int)
            if S is not None:
                pb, pm, pn = S.parts(ents); tree = pb * pm * pn * S.in_niche
                t2 = np.where(gi >= 0, tree, -np.inf); so = sidx[own]; t2[so[so >= 0]] = -np.inf
                top = np.argpartition(-t2, min(N_SCENE, len(t2) - 1))[:N_SCENE]
                top_s = gi[top[np.isfinite(t2[top])]]
            top_x = np.zeros(0, int)
            if extra is not None:
                jx = g.col.get_indexer(np.asarray(extra.get(f, []), dtype=np.int64)); top_x = jx[jx >= 0]
            cand = np.unique(np.concatenate([top_w, top_e, hot, band_new, top_s, top_x]))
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
            if S is not None:
                si = sidx[cand]; at = lambda v: np.where(si >= 0, v[si], np.nan)
                F["scene_tree"] = np.log(at(tree)); F["scene_rank"] = pd.Series(-F.scene_tree).rank().to_numpy()
                F["scene_pb"], F["scene_pm"], F["scene_pn"] = at(pb), at(pm), at(pn)
                F["src_scene"] = np.isin(cand, top_s).astype(np.int8)
            if extra is not None:
                F["src_extra"] = np.isin(cand, top_x).astype(np.int8)
            mx = max(F.rp3_b02.max(), 1e-12)
            F["blend"] = np.log1p(1e4 * F.rp3_b02 / mx) + F.own_band   # FINAL.md's BLEND (own_band is already log1p)
            rows.append(F.astype({c: np.float32 for c in F.columns if F[c].dtype == np.float64}))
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
def last_read(rel: str) -> pd.Series:
    """When each fan's newest first page was read: what they bought after it is not known."""
    P = pd.read_parquet(os.path.join(DATA, "dataset", rel, "tables", "pages.parquet"), columns=["kind", "fan_id", "deep", "fetched_at"])
    return P[(P.kind == "coll") & (P.deep == 0)].groupby("fan_id").fetched_at.max()


def sample_fans(C, T, person, buckets, n, seed, seen=None):
    """Fans with 5+ purchases before T, one in the 30 days after, and (with `seen`) read past them. At most n, by a hash of the
    fan: the same fans again while they qualify, whoever joins (a random draw changed with the pool; 2026-11-24)."""
    before = C[C.t < T].groupby("fan_id").size()
    after = set(C[(C.t >= T) & (C.t < T + HORIZON * DAY)].fan_id.unique())
    ok = [f for f in before.index[before >= 5].tolist() if f in after and bucket(f) in buckets and f != person
          and (seen is None or seen.get(f, 0) >= T + HORIZON * DAY)]
    return sorted(sorted(ok, key=lambda f: hashlib.md5(f"cases:{seed}:{f}".encode()).hexdigest())[:n])


def pick_gate(C, seen, person, n=FANS_PER_CUTOFF, weekly=False):
    """The gate's cutoff and fans: the newest one whose 30 days n val fans were read past, back a day at a time (the person,
    2026-11-24: fresh and fixed in size; it was 2026-09-15, which no purchase made or refreshed since could move). With
    fewer than n anywhere in LOOK_BACK days, the one with the most. `weekly` (spec 025): the gate is a Sunday and moves back a week
    at a time, so it and the training cutoffs behind it are days a weekly candidate model was made for."""
    V = C.loc[C.fan_id.isin([f for f in seen.index.tolist() if bucket(f) == "val"]), ["fan_id", "t"]]
    last = int(seen.max()) // DAY * DAY - HORIZON * DAY
    step = DAY
    if weekly:
        last -= ((last // DAY + 4) % 7) * DAY               # back to a Sunday: day 0 of the epoch was a Thursday
        step = 7 * DAY
    best = (last, [])
    for T in range(last, last - (LOOK_BACK + 1) * DAY, -step):
        fans = sample_fans(V, T, person, ("val",), n, "gate", seen)
        if len(fans) > len(best[1]):
            best = (T, fans)
        if len(fans) >= n:
            break
    return best


def train_cutoffs(gate: int, step: int = CUTOFF_STEP, gap: int = GATE_GAP) -> list:
    return [gate - (gap + k * step) * DAY for k in reversed(range(N_CUTOFFS))]


def recall_at(F, score, denom, k=100):
    """Per-fan recall@k of a score over the candidates; targets outside the candidates count as misses."""
    G = F.assign(s=score).sort_values(["fan", "s"], ascending=[True, False])
    hits = G.groupby("fan").head(k).groupby("fan").y.sum()
    return (hits.reindex(denom.index).fillna(0) / denom).rename("r")


def train(with_scenes=False):
    """Without scenes, one ranker. With them, three rankers on the same cutoffs: the earlier one (no scenes, the walk/EASE/new candidates only), the same
    features over the candidates with the scenes' added, and those plus the scene features. Scenes are built from
    purchases before the gate's cutoff (scenes.py asof); the earlier cutoffs reuse them.
    shortcut: the training cutoffs' scenes see up to the gate's, a mild leak in training only; date them per cutoff if scenes win narrowly."""
    import lightgbm as lgb
    C, A, person, rel = load()
    seen = last_read(rel)
    gate_T, gate_fans = pick_gate(C, seen, person)
    day = lambda T: str(pd.Timestamp(T, unit="ms").date())
    lv = os.path.join(SCENES, f"levels-asof-{day(gate_T)}.npz")
    if with_scenes and not os.path.exists(lv):
        sys.path.insert(0, os.path.join(ML, "research", "lead", "scenes")); import scenes as sc; sc.asof(day(gate_T))
    parts = []
    for i, T in enumerate(train_cutoffs(gate_T) + [gate_T]):
        d, gate = day(T), T == gate_T
        fans = gate_fans if gate else sample_fans(C, T, person, ("train",), FANS_PER_CUTOFF, i, seen)
        if not gate:
            fans = sorted(set(fans) | ({person} if (C.fan_id == person).any() else set()))   # the person trains, never scores
        g = Graph(C, T)
        log(f"cutoff {d}: graph {len(g.fans):,} fans x {len(g.ents):,} albums; {len(fans)} sampled fans")
        F = cases(g, C, fans, A, scenes(C, T, lv) if with_scenes else None)
        F["y"], den = labels(F, C, T)
        F["gate"] = gate
        parts.append((F, den))
        log(f"cutoff {d}: {len(fans)} fans, {len(F):,} candidate rows, {int(F.y.sum()):,} positives, recall ceiling {F.groupby('fan').y.sum().sum() / den.sum():.3f}")
    tr = pd.concat([F for F, _ in parts if not F.gate.iloc[0]], ignore_index=True)
    va, den = next((F, d) for F, d in parts if F.gate.iloc[0])
    old = lambda F: F[(F.src_walk | F.src_ease | F.src_new) > 0]
    variants = {"base": (old, FEATURES), "base_scand": (lambda F: F, FEATURES), "scenes": (lambda F: F, FEATURES + SCENE_FEATURES)}
    if not with_scenes:
        variants = {"base": variants["base"]}
    models, res = {}, {}
    for name, (rows_of, feats) in variants.items():
        t = rows_of(tr).sort_values(["T", "fan"]); grp = t.groupby(["T", "fan"], sort=False).size().to_numpy()
        m = lgb.LGBMRanker(objective="lambdarank", n_estimators=400, learning_rate=0.05, num_leaves=63, min_child_samples=50,
                           subsample=0.8, subsample_freq=1, colsample_bytree=0.8, lambdarank_truncation_level=100, verbose=-1)
        m.fit(t[feats], t.y, group=grp, eval_at=[100]); del t
        v = rows_of(va); res[name] = recall_at(v, m.predict(v[feats]), den); models[name] = m
        log(f"{name}: recall@100 {res[name].mean() * 100:.2f}")
    vo = old(va)
    for name, col in [("blend", "blend"), ("rp3", "rp3_b02"), ("pop7", "pop7")]:
        res[name] = recall_at(vo, vo[col], den)
    rng = np.random.default_rng(0)
    def ci(a, b):
        d = (res[a] - res[b]).to_numpy(); bt = np.array([d[rng.integers(0, len(d), len(d))].mean() for _ in range(2000)])
        return [round(float(x) * 100, 2) for x in (d.mean(), np.percentile(bt, 2.5), np.percentile(bt, 97.5))]
    # Scenes are served only if they beat the earlier ranker with a paired lower bound above 0.
    best = "scenes" if with_scenes and ci("scenes", "base")[1] > 0 else "base"
    res["model"] = res[best]; model = models[best]; feats = variants[best][1]
    ev = {"release": rel, "cutoff": day(gate_T), "val_fans": int(len(den)), "fans_sha": hashlib.sha256(",".join(map(str, sorted(map(int, gate_fans)))).encode()).hexdigest()[:16], "train_rows": int(len(tr)), "variant": best, "features": feats,
          "recall100": {k: round(float(v.mean()) * 100, 2) for k, v in res.items()},
          "model_minus_blend": ci("model", "blend"), **({"scenes_minus_base": ci("scenes", "base"), "scand_minus_base": ci("base_scand", "base")} if with_scenes else {}),
          "gain": dict(sorted(zip(feats, model.booster_.feature_importance("gain").round(1).tolist()), key=lambda x: -x[1]))}
    ev["serve"] = "model" if ev["model_minus_blend"][1] > 0 else "blend"
    os.makedirs(os.path.join(OUT, "model"), exist_ok=True)
    model.booster_.save_model(os.path.join(OUT, "model", "ranker.txt"))
    json.dump(ev, open(os.path.join(OUT, "model", "eval.json"), "w"), indent=1)
    log("eval", json.dumps({k: ev[k] for k in ("variant", "recall100", "model_minus_blend", "scenes_minus_base", "scand_minus_base", "serve") if k in ev}))


def reasons(r) -> list:
    out = []
    if r.own_band > 0: out.append(f"you own {int(round(np.expm1(r.own_band)))} from this band")
    if r.src_new and r.age_days <= NEW_DAYS: out.append(f"new: first sold {int(r.age_days)} days ago, {int(round(np.expm1(r.pop7)))} buys this week")
    if r.src_walk: out.append("bought by fans who buy what you buy")
    if r.src_ease and not r.src_walk: out.append("fits your collection's pattern")
    if getattr(r, "src_scene", 0) and not (r.src_walk or r.src_ease): out.append("in one of your scenes")
    return out[:2]


def fans_arg(argv: list) -> list | None:
    """`--fans 1,2,3` (the server's listed fans), or None for the person alone."""
    if "--fans" not in argv:
        return None
    return [int(f) for f in argv[argv.index("--fans") + 1].split(",") if f.strip()]


def predict(fans: list | None = None):
    """The person's list to latest.json; with `fans`, one list each to <fan>.json. A listed fan is scored as any graph fan is
    in training: from their own purchases in the release. The graph and EASE are built once."""
    import lightgbm as lgb
    C, A, person, rel = load()
    T = int(C.t.max()) + 1
    g = Graph(C, T)
    ev_path = os.path.join(OUT, "model", "eval.json")
    ev = json.load(open(ev_path)) if os.path.exists(ev_path) else {"serve": "blend"}
    feats = ev.get("features", FEATURES)
    S = scenes(C, T, os.path.join(SCENES, "levels.npz")) if ev["serve"] == "model" and "scene_tree" in feats else None
    os.makedirs(OUT, exist_ok=True)
    have = set(C.fan_id.unique())
    def one(fan):
        if fan not in have:
            log(f"fan {fan}: no purchases in the release, no list"); return None
        return _predict_one(lgb, g, C, A, S, ev, feats, T, rel, fan)
    lists = score_all(fans if fans is not None else [person], one, lambda fan: f"{fan}.json" if fans is not None else "latest.json")
    # 021: every fan is scored first, so the words are read once for all their albums.
    for name, out in with_words(lists).items():
        json.dump(out, open(os.path.join(OUT, name + ".tmp"), "w"))
        os.replace(os.path.join(OUT, name + ".tmp"), os.path.join(OUT, name))   # a night that fails leaves yesterday's file
        log(f"predicted {len(out['items'])} for {name}, served {ev['serve']}")


def score_all(fans: list, one, name) -> dict:
    """Each fan's list by its file name. A fan whose scoring raises is logged, by id and the error's class, and left out:
    the others' lists are still written, as when each fan's file was written as soon as it was scored."""
    lists = {}
    for fan in fans:
        try:
            out = one(fan)
        except Exception as e:
            log(f"fan {fan}: not scored: {type(e).__name__}"); continue
        if out: lists[name(fan)] = out
    return lists


def _predict_one(lgb, g, C, A, S, ev, feats, T, rel, person):
    F = cases(g, C, [person], A, S)
    if not len(F):
        log(f"fan {person}: no candidates, no list"); return None
    if ev["serve"] == "model":
        F["score"] = lgb.Booster(model_file=os.path.join(OUT, "model", "ranker.txt")).predict(F[feats])
    else:
        F["score"] = F.blend
    F = F.sort_values("score", ascending=False).head(200).reset_index(drop=True)
    items = [{"album_id": int(r.album), "band_id": None if pd.isna(b) else int(b), "label_id": None if pd.isna(l) else int(l),
              "score": round(float(r.score), 5), "rank": i + 1, "reasons": reasons(r),
              "new": bool(r.age_days <= NEW_DAYS), "age_days": round(float(r.age_days), 1)}
             for i, (r, b, l) in enumerate(zip(F.itertuples(), g.band[g.col.get_indexer(F.album)], g.label[g.col.get_indexer(F.album)]))]
    return {"built_at": int(time.time() * 1000), "as_of": T, "release": rel, "fan_id": person, "served": ev["serve"],
            "eval": {k: ev.get(k) for k in ("cutoff", "recall100", "model_minus_blend")}, "items": items}


# ---------- 021: an album's words, for the devices that draw a list without asking Bandcamp ----------
# Everything a list item may hold. An album's own catalogue fields and nothing else: no fan, no URL (BP-3, spec 006 AC-31 as amended).
ITEM_KEYS = frozenset(("album_id", "band_id", "label_id", "score", "rank", "reasons", "new", "age_days", "title", "artist", "art_id", "track_id"))


def closed(item: dict) -> dict:
    extra = set(item) - ITEM_KEYS
    if extra:
        raise ValueError(f"a list item may not hold: {', '.join(sorted(extra))}")   # the key's name, never its value
    return item


def words(albums: set, part: str = "words", key: str = "album_id") -> dict:
    """album id -> its row of the words part (ml/dataset/build.py WORDS): a release's own answer over a page's, a page's over
    the name a track bought on its own gives its album (020), then the newest. With part "singles" and key "track_id": the
    same for a track that is a release of its own (spec 025 slice 4): the two ids are separate numbers and separate parts."""
    import pyarrow.parquet as pq
    fs = sorted(glob.glob(os.path.join(DATA, "dataset", "parts", part, "c*.parquet")))
    ids = [int(a) for a in albums]
    # An empty chunk's columns are untyped and cannot be filtered: skipped by its row count.
    got = [pd.read_parquet(f, filters=[(key, "in", ids)]) for f in fs if ids and pq.ParquetFile(f).metadata.num_rows]
    if not got:
        return {}
    W = pd.concat(got, ignore_index=True)
    W = W[W[key].isin(ids)].assign(own=lambda d: d.src.map({"details": 2, "page": 1}).fillna(0)).sort_values(["own", "rid"]).drop_duplicates(key, keep="last")
    return {int(getattr(r, key)): r for r in W.itertuples()}


def with_words(lists: dict) -> dict:
    """Each list's albums with their title, artist, art id and lead track where the archive has them, and a band where the
    graph had none. One read for every list. The words go into the items and nowhere else: the log gets counts."""
    # An item is an album, or (spec 025 slice 4) a track sold on its own: `track_id` and no `album_id`, its words its own part's.
    W = {}
    for key, part in (("album_id", "words"), ("track_id", "singles")):
        try:
            W[key] = words({i[key] for o in lists.values() for i in o["items"] if (key == "album_id") == ("album_id" in i)}, part, key)
        except Exception as e:
            log(f"{part} not read: {type(e).__name__}"); W[key] = {}
    for name, o in lists.items():
        n = 0
        for i in o["items"]:
            key = "album_id" if "album_id" in i else "track_id"
            w = W[key].get(i[key])
            if w is not None:
                n += 1
                i["title"] = str(w.title)[:200]
                if isinstance(w.artist, str): i["artist"] = w.artist[:200]
                for k, v in (("art_id", w.art_id), ("track_id", w.track_id)):
                    if pd.notna(v) and int(v) > 0: i[k] = int(v)
                if i.get("band_id") is None and pd.notna(w.band_id) and int(w.band_id) > 0: i["band_id"] = int(w.band_id)
            closed(i)
        log(f"words for {n} of {len(o['items'])} in {name}")
    return lists


def selfcheck():
    assert fans_arg(["predict"]) is None and fans_arg(["predict", "--fans", "5, 7,"]) == [5, 7] and fans_arg(["predict", "--fans", ""]) == []
    """A toy graph: the walk reaches a co-bought album, the history is excluded, labels and recall line up."""
    C = pd.DataFrame({"fan_id": [1, 1, 2, 2, 3, 3, 3], "album": [10, 11, 10, 12, 11, 12, 13], "band_id": [5, 6, 5, 7, 6, 7, 8],
                      "label_id": [np.nan] * 7, "t": [1, 2, 1, 2, 1, 2, 9 * DAY], "is_person": [True] + [False] * 6})
    C["ent"] = C.album
    A = pd.DataFrame({"ent_type": ["a"] * 4, "ent_id": [10, 11, 12, 13], "first_purchase": [1, 1, 2, 9 * DAY], "band_id": [5, 6, 7, 8], "label_id": [np.nan] * 4})
    g = Graph(C, 5 * DAY)
    assert set(g.ents) == {10, 11, 12}, g.ents
    global N_WALK, N_EASE, N_NEW, EASE_ITEMS
    N_WALK, N_EASE, N_NEW, EASE_ITEMS = 1, 1, 1, 3
    F = cases(g, C, [1], A)
    assert set(F.album) == {12}, F.album.tolist()       # 10 and 11 are the fan's own
    F["y"], den = labels(F, C, 5 * DAY)
    assert F.y.sum() == 0 and den.empty
    # The gate (2026-11-24): the newest 30 days that enough held-out fans were read past, looking back a day at a time until
    # there are n of them; a fan read before the window ends is not in it, and the same fans are scored while they qualify.
    v = [f for f in range(1, 2_000) if bucket(f) == "val"][:6]
    buys = lambda f, *days: [(f, 100 * f + k, d * DAY) for k, d in enumerate((1, 2, 3, 4, 5) + days)]
    Cg = pd.DataFrame(buys(v[0], 75) + buys(v[1], 65) + buys(v[2], 75) + buys(v[3]) + [(v[4], 9, 75 * DAY)] + buys(v[5], 75), columns=["fan_id", "album", "t"])
    seen = pd.Series({v[0]: 100 * DAY, v[1]: 100 * DAY, v[2]: 80 * DAY, v[3]: 100 * DAY, v[4]: 100 * DAY, v[5]: 100 * DAY + 5})
    T, fans = pick_gate(Cg, seen, v[5], n=1); assert (T, fans) == (70 * DAY, [v[0]]), (T / DAY, fans)      # v[2] was read inside the window, v[3] bought nothing, v[4] has no history, v[5] is the person
    T, fans = pick_gate(Cg, seen, v[5], n=2); assert (T, fans) == (65 * DAY, sorted(v[:2])), (T / DAY, fans)   # one at 70: back to where there are two
    T, fans = pick_gate(Cg, seen, v[5], n=9); assert fans == sorted([v[0], v[1], v[2]]) and T == 50 * DAY, (T / DAY, fans)   # never nine: the most there are, as late as that is so
    many = [f for f in range(1, 4_000) if bucket(f) == "val"][:60]
    Cm = pd.DataFrame(sum((buys(f, 75) for f in many), []), columns=["fan_id", "album", "t"]); sm = pd.Series({f: 100 * DAY for f in many})
    half = pick_gate(Cm[Cm.fan_id.isin(many[:40])], sm[many[:40]], 0, n=10)[1]; full = pick_gate(Cm, sm, 0, n=10)[1]
    assert len(half) == len(full) == 10 and len(set(half) & set(full)) >= 4, (half, full)      # a fresh draw would share fewer; only newcomers that rank higher replace a fan
    assert pick_gate(pd.concat([Cm, pd.DataFrame(buys(many[0] + 10**6), columns=Cm.columns)]), sm, 0, n=10)[1] == full
    assert train_cutoffs(200 * DAY) == [35 * DAY, 65 * DAY, 95 * DAY, 125 * DAY, 155 * DAY]    # each 30 days apart, the last label window closing 15 days before the gate
    # Spec 025: on the weekly calendar the gate is a Sunday and moves back a week at a time, so every cutoff is a day a weekly model was made for.
    sunday = lambda T: pd.Timestamp(T, unit="ms").dayofweek == 6
    T7, f7 = pick_gate(Cg, seen, v[5], n=1, weekly=True); assert sunday(T7) and T7 <= 70 * DAY and T7 > 63 * DAY and f7, (T7 / DAY, f7)
    T7b, f7b = pick_gate(Cg, seen, v[5], n=2, weekly=True); assert sunday(T7b) and T7b <= 65 * DAY and (T7 - T7b) % (7 * DAY) == 0 and len(f7b) == 2, (T7b / DAY, f7b)
    assert train_cutoffs(203 * DAY, step=28, gap=49) == [42 * DAY, 70 * DAY, 98 * DAY, 126 * DAY, 154 * DAY]   # four weeks apart, the newest seven weeks before the gate: its labels end 19 days before
    assert sample_fans(Cg, 70 * DAY, 0, ("val",), 9, 0, seen) == sorted([v[0], v[5]]) and v[2] in sample_fans(Cg, 70 * DAY, 0, ("val",), 9, 0)
    # Scenes: 12 shares fan 1's niche, so it is a scene candidate with finite scene features; 13 is not in the graph.
    sys.path.insert(0, os.path.join(ML, "research", "lead", "scenes")); from scenes import Scenes
    S = Scenes(np.array([10, 11, 12, 13]), {"niche": np.array([0, 0, 0, 1]), "mid": np.array([0, 0, 0, 1]), "broad": np.array([0, 0, 0, 1])}, C)
    N_WALK, N_EASE = 0, 0
    F = cases(g, C, [1], A, S)
    assert F.src_scene.tolist() == [1] and np.isfinite(F[SCENE_FEATURES]).all(axis=None), F
    # 021: an album's words joined into every fan's list from one read of the words part; nothing of them in the log.
    import contextlib, io, shutil, tempfile
    global DATA
    was, DATA = DATA, tempfile.mkdtemp()
    try:
        item = lambda album, band: {"album_id": album, "band_id": band, "label_id": None, "score": 1.0, "rank": 1, "reasons": [], "new": False, "age_days": 1.0}
        lists = lambda: {"1.json": {"fan_id": 1, "items": [item(100, 7), item(101, None), item(102, 8)]}, "2.json": {"fan_id": 2, "items": [item(100, 7), item(104, None)]}}
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            plain = with_words(lists())                        # no words folder: every list as it was
        assert plain == lists() and "words not read" not in out.getvalue(), out.getvalue()
        d = os.path.join(DATA, "dataset", "parts", "words"); os.makedirs(d)
        cols = ["rid", "album_id", "band_id", "title", "artist", "art_id", "track_id", "src"]
        pd.DataFrame([(2, 100, 7, "Page words", "Artist", 59, 5, "page"), (9, 101, 8, "Older", "B", 1, 1, "page")], columns=cols).to_parquet(os.path.join(d, "c000000.parquet"), index=False)
        pd.DataFrame([(1001, 100, 7, "Its own answer", "Artist", 60, 6, "details"), (1002, 100, 7, "A later page", "Artist", 61, 7, "page"), (1003, 101, 8, "Newer", "B", None, None, "page"),
                      (1004, 555, 9, "Not asked for", "Z", 2, 2, "page")], columns=cols).assign(fan_id=9001).to_parquet(os.path.join(d, "c000001.parquet"), index=False)
        pd.DataFrame([], columns=cols).to_parquet(os.path.join(d, "c000002.parquet"), index=False)   # an empty chunk
        reads = []; real = pd.read_parquet
        pd.read_parquet = lambda f, *a, **k: (reads.append(f), real(f, *a, **k))[1]
        out = io.StringIO()
        try:
            with contextlib.redirect_stdout(out):
                got = with_words(lists())
        finally:
            pd.read_parquet = real
        a, b, c = got["1.json"]["items"]
        assert (a["title"], a["artist"], a["art_id"], a["track_id"]) == ("Its own answer", "Artist", 60, 6), a      # a release's own answer over a page's
        assert (b["title"], b["band_id"]) == ("Newer", 8) and "art_id" not in b and "track_id" not in b, b            # the newer page; the band filled in
        assert c == item(102, 8) and got["2.json"]["items"][1] == item(104, None)                                    # no words: as it was
        assert got["2.json"]["items"][0]["title"] == "Its own answer" and len(reads) == 2, reads                     # one read of each file for both fans, the empty one skipped
        # 020: an album named only by a track bought on its own gets that name; a page's own row outranks it, however new.
        pd.DataFrame([(2001, 104, 9, "Named by its track", "C", 70, 71, "track"), (2002, 101, 8, "A track's word for it", "B", 72, 73, "track")], columns=cols).to_parquet(os.path.join(d, "c000003.parquet"), index=False)
        with contextlib.redirect_stdout(io.StringIO()):
            got = with_words(lists())
        assert got["2.json"]["items"][1]["title"] == "Named by its track" and got["2.json"]["items"][1]["track_id"] == 71, got["2.json"]["items"][1]
        assert got["1.json"]["items"][1]["title"] == "Newer", got["1.json"]["items"][1]
        assert not any("fan_id" in i for o in got.values() for i in o["items"])
        said = out.getvalue()
        assert "words for 2 of 3 in 1.json" in said and "words for 1 of 2 in 2.json" in said, said
        assert not any(w in said for w in ("Its own answer", "Newer", "Artist", "Page words")), said
        try:
            closed({"album_id": 1, "fan_name": "someone"}); raise AssertionError("a key outside the list must be refused")
        except ValueError as e:
            assert "fan_name" in str(e) and "someone" not in str(e), e
        # One fan whose scoring raises costs the others nothing: their lists are still scored and written (the code review, 2026-11-19).
        def one(fan):
            if fan == 2: raise KeyError("a title that must not be logged")
            return None if fan == 3 else {"fan_id": fan, "items": [item(100, 7)]}
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            got = score_all([1, 2, 3, 4], one, lambda fan: f"{fan}.json")
        assert list(got) == ["1.json", "4.json"], list(got)
        assert "fan 2: not scored: KeyError" in out.getvalue() and "must not be logged" not in out.getvalue(), out.getvalue()
    finally:
        shutil.rmtree(DATA); DATA = was
    print("self-check ok")


if __name__ == "__main__":
    # Spec 025 slice 3: with BANDPASS_RECS=2 the week and the night go through the new ranker's path (recs2.py), which falls back
    # here by itself when no pair of the new kind is in service. Unset, nothing of it runs.
    if os.environ.get("BANDPASS_RECS") == "2" and sys.argv[1] in ("plan", "table", "train", "predict"):
        sys.modules.setdefault("recs", sys.modules["__main__"])   # recs2 imports this module by name: one copy of it, not two
        import recs2
        {"plan": recs2.plan, "table": recs2.table_next, "train": recs2.train, "predict": lambda: recs2.predict(fans_arg(sys.argv))}[sys.argv[1]]()
    elif sys.argv[1] == "plan": print("plan: nothing to plan without BANDPASS_RECS=2")
    elif sys.argv[1] == "train": train("--scenes" in sys.argv)
    elif sys.argv[1] == "predict": predict(fans_arg(sys.argv))
    else: {"--self-check": selfcheck}[sys.argv[1]]()
