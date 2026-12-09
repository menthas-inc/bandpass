"""The candidate model on two other surfaces, measured offline (round 2, S1 and S2): Like this from one seed, and sorting
a list a fan is looking at by their taste. Nothing is trained: a finished run's weights are scored.

S1 uses the cases and the ruler of the check behind today's Like this (ml/research/like/server_check.py, 020 AC-0),
called, not copied: a fan's newest album before the cutoff is the seed, what they buy in the next 30 days the targets.
S2 builds lists that hold some of a fan's next purchases (another buyer's page, a label's catalogue) and asks how high a
sorter puts them (AUC within the list).
"""
from __future__ import annotations
import numpy as np, pandas as pd, torch
from scipy.stats import rankdata

import data as D
from run import CG, DEFAULTS, Serving
from torch.utils.data import DataLoader


def auc(scores: np.ndarray, pos: np.ndarray) -> float:
    """The chance a list's bought album is sorted above one that was not; ties count half. nan when either side is empty."""
    pos = np.asarray(pos, bool); n1, n0 = int(pos.sum()), int((~pos).sum())
    if not n1 or not n0:
        return float("nan")
    r = rankdata(np.asarray(scores, float))
    return float((r[pos].sum() - n1 * (n1 + 1) / 2) / (n1 * n0))


def rrf(a: np.ndarray, b: np.ndarray, k: int = 60) -> np.ndarray:
    """Reciprocal-rank fusion of two scorers over the same albums; an album a scorer does not list (score <= 0) gets nothing from it."""
    out = np.zeros(len(a))
    for s in (a, b):
        r = rankdata(-np.asarray(s, float), method="ordinal")
        out += np.where(np.asarray(s) > 0, 1.0 / (k + r), 0.0)
    return out


def loaded(cfg: dict, cat: D.Catalog, weights: str):
    """The model with every album sold before the cutoff scorable, its albums' unit vectors, and each catalogue row's place among them."""
    model = CG({**DEFAULTS, **cfg, "pool": "all"}, cat, {"overfit": True})
    ck = torch.load(weights, map_location="cpu", weights_only=False)
    model.load_state_dict(ck.get("state_dict", ck)); model.eval()
    with torch.no_grad():
        V = torch.nn.functional.normalize(model.m.items(model.ids), dim=-1)
    return model, V, model.at.numpy()


def like_check(C: pd.DataFrame, person: int, T: int, cat: D.Catalog, cfg: dict, weights: dict, cases: int = 1000, seed: int = 0, log=print, taste: tuple = ()) -> dict:
    """S1. `weights`: {"last": path, "avg": path}. Arms per case, over every album, the seed and the fan's own banned:
    `server_recent` (today's engine) and `gpop` from the old check; `fan1` the seed as a fan of one purchase bought today,
    through the fan tower; `near` the albums nearest the seed's own vector; each from both sets of weights; and `rrf_*`,
    today's engine fused with a model arm. Recall@20 and @100 a bucket of the seed's buyers, each arm minus today's.
    `taste` (S1b): list lengths K; for each, `taste<K>` is today's engine's first K sorted by the asking fan's own taste
    (their vector, from their purchases before T, against each album's), and `rrf_taste` today's order fused with that
    taste over everything the walk reached. The walk says what is like the seed; the model says what of it is for this fan."""
    import server_check as S, check as K
    from recs import bucket, DAY
    X, Xt, Xp, fans, ents = S.graphs(C, T)
    XT, XTt = X.T.tocsr(), Xt.T.tocsr()
    gpop = np.asarray(X.sum(0)).ravel(); fan_ids = fans.to_numpy()
    after = C[(C.t >= T) & (C.t < T + S.HORIZON * DAY)]
    bought_after = after.groupby("fan_id").album.apply(lambda s: s.to_numpy())
    rows_of = cat.rows(ents.to_numpy())                       # each graph album's catalogue row (0: not sold before T)
    nets = {name: loaded(cfg, cat, w) for name, w in weights.items()}
    now = torch.as_tensor(D.age_bucket(np.zeros(1)))[None]    # the seed as bought today
    rng = np.random.default_rng(seed)
    cand = [f for f in bought_after.index if f != person and bucket(int(f)) == "val" and f in fans]
    rng.shuffle(cand)
    out = {name: [] for name, _, _ in S.BUCKETS}
    for f in cand:
        if all(len(v) >= cases for v in out.values()):
            break
        fr = fans.get_loc(f)
        hist, ht = X[fr].indices, Xt[fr].data
        multi = gpop[hist] >= 2
        if not multi.any():
            continue
        tg = ents.get_indexer(np.setdiff1d(bought_after[f], ents[hist])); tg = tg[tg >= 0]
        if not len(tg):
            continue
        seed_e = int(hist[multi][np.argmax(ht[multi])])
        col = XT[seed_e]; me = col.indices != fr
        buyers, buyer_t = col.indices[me], XTt[seed_e].data[me]
        name = next(n for n, lo, hi in S.BUCKETS if lo <= len(buyers) < hi)
        if len(out[name]) >= cases or rows_of[seed_e] == 0:
            continue
        banned = np.union1d(hist, [seed_e])
        old = S.conditions(X, Xt, Xp, gpop, seed_e, buyers, buyer_t, fan_ids, T)
        arms = {"server_recent": old["server_recent"], "gpop": old["gpop"]}
        for wn, (model, V, at) in nets.items():
            pos = at[rows_of]                                 # each graph album's place among the model's albums (-1: none)
            with torch.no_grad():
                srow = torch.as_tensor([[int(rows_of[seed_e])]])
                u = torch.nn.functional.normalize(model.m.fans(srow, now), dim=-1)[0]
                one = (V @ u.T).amax(1).numpy()
                near = (V @ V[at[rows_of[seed_e]]]).numpy()
            for an, sc in (("fan1", one), ("near", near)):
                arms[f"{an}_{wn}"] = np.where(pos >= 0, sc[np.maximum(pos, 0)] + 2.0, 0.0)   # a cosine, shifted above zero: the old ruler drops scores at or under it
        for an in ("fan1_last", "near_last"):                 # fused with today's engine: the last step's two arms (a sort of 1.3 M albums each)
            if an in arms: arms[f"rrf_{an}"] = rrf(arms["server_recent"], arms[an])
        if taste:
            model, V, at = nets["last"]; pos = at[rows_of]
            keep = np.argsort(T - ht, kind="stable")[:cfg.get("max_len", DEFAULTS["max_len"])]      # the fan as the model meets them at serving (data.serving): their newest purchases, oldest first
            keep = keep[np.argsort(ht[keep], kind="stable")]
            ctx = torch.as_tensor(rows_of[hist[keep]])[None]; age = torch.as_tensor(D.age_bucket((T - ht[keep]) / DAY))[None]
            with torch.no_grad():
                mine = (V @ torch.nn.functional.normalize(model.m.fans(ctx, age), dim=-1)[0].T).amax(1).numpy()
            liked = np.where(pos >= 0, mine[np.maximum(pos, 0)] + 2.0, 0.0)
            walk = arms["server_recent"].astype(np.float64).copy(); walk[banned] = 0
            for K_ in taste:
                top = np.argpartition(-walk, min(K_, len(walk) - 1))[:K_]; top = top[walk[top] > 0]
                a = np.zeros(len(walk)); a[top] = liked[top]; arms[f"taste{K_}"] = a
            arms["rrf_taste"] = rrf(walk, np.where(walk > 0, liked, 0.0))
        r = {"buyers": int(len(buyers)), "targets": int(len(tg))}
        for an, sc in arms.items():
            for k in S.KS:
                r[f"{an}@{k}"] = K.recall(sc, banned, tg, k)
        out[name].append(r)
        n = sum(len(v) for v in out.values())
        if n % 250 == 0:
            log("like cases", {k: len(v) for k, v in out.items()})
    res = {"cutoff": str(pd.Timestamp(T, unit="ms").date()), "graph": {"fans": int(X.shape[0]), "albums": int(X.shape[1])}, "buckets": {}}
    every = pd.concat([pd.DataFrame(v).assign(bucket=n) for n, v in out.items() if v], ignore_index=True)
    for name, R in [*((n, pd.DataFrame(v)) for n, v in out.items()), ("all", every)]:
        if not len(R):
            res["buckets"][name] = {"cases": 0}; continue
        cols = [c for c in R.columns if "@" in c]
        res["buckets"][name] = {"cases": int(len(R)), "median_buyers": float(R.buyers.median()), "mean": {c: round(100 * float(R[c].mean()), 3) for c in cols},
                                "minus_server_recent": {c: [round(100 * x, 3) for x in K.boot((R[c] - R[f"server_recent@{c.split('@')[1]}"]).to_numpy())] for c in cols if not c.startswith("server_recent")}}
    return res


def taste_check(C: pd.DataFrame, person: int, T: int, cat: D.Catalog, cfg: dict, weights: dict, fans: list, log=print) -> dict:
    """S2. For each of `fans` (validation fans who buy in the 30 days from T), two lists that hold one of their next
    purchases: the page of another fan who bought it (their newest 200 before T) and its label's catalogue (10 to 500
    albums sold before T), each without what the fan holds. Sorters: the model's score from each set of `weights`
    ({"last": path, "avg": path}), the walk from the fan's history (the night's, with its popularity penalty),
    popularity, and the list's own order (newest first). AUC a list; each sorter minus popularity and minus the walk."""
    import recs
    from recs import DAY
    E = C[C.t < T]
    after = C[(C.t >= T) & (C.t < T + recs.HORIZON * DAY) & C.fan_id.isin(set(fans))]
    g = recs.Graph(C, T)
    first = E.groupby("album").t.min()
    by_label = E.dropna(subset=["label_id"]).drop_duplicates("album").groupby("label_id").album.apply(lambda s: s.to_numpy())
    label_of = E.drop_duplicates("album").set_index("album").label_id
    buyers_of = E[E.album.isin(set(after.album))].groupby("album").fan_id.apply(lambda s: s.to_numpy())
    newest = E.sort_values("t", ascending=False)
    pages = {}
    def page(gf):
        if gf not in pages:
            x = newest[newest.fan_id == gf].head(200); pages[gf] = (x.album.to_numpy(), x.t.to_numpy())
        return pages[gf]
    nets = {name: loaded(cfg, cat, w) for name, w in weights.items()}
    F = D.Fans(C, cat, fans=fans)
    vec = {}
    for wn, (model, V, at) in nets.items():
        us = []
        with torch.no_grad():
            for b in DataLoader(Serving(F, cat.T, cfg.get("max_len", DEFAULTS["max_len"])), batch_size=256, shuffle=False, collate_fn=D.collate):
                us.append(torch.nn.functional.normalize(model.m.fans(b["ctx"], b["age"]), dim=-1))
        vec[wn] = torch.cat(us)
    pop = E.album.value_counts()
    rows, rng = [], np.random.default_rng(0)
    allh = g.histories(C.assign(ent=C.album), list(F.fans))
    import scipy.sparse as sp
    for k0 in range(0, len(F.fans), 64):
        chunk = [int(f) for f in F.fans[k0:k0 + 64]]
        Hi, Hj = [], []
        for i, f in enumerate(chunk):
            j = g.col.get_indexer(allh[f][0]); j = j[j >= 0]; Hi += [i] * len(j); Hj += j.tolist()
        H = sp.csr_matrix((np.ones(len(Hi), np.float32), (Hi, Hj)), shape=(len(chunk), len(g.ents)))
        W = g.walk(H, g.row.get_indexer(chunk)) / np.maximum(g.pop, 1) ** 0.2
        for i, f in enumerate(chunk):
            owned = set(allh[f][0].tolist())
            mine = after.album[after.fan_id == f].to_numpy()
            mine = np.array([a for a in mine if a not in owned])
            if not len(mine):
                continue
            a = int(mine[rng.integers(len(mine))])            # one of the fan's next purchases picks the two lists
            lists = {}
            others = [b for b in buyers_of.get(a, []) if b != f]
            if others:
                alb, tt = page(int(others[int(rng.integers(len(others)))]))
                lists["page"] = (alb, tt)
            lab = label_of.get(a)
            if lab == lab and lab in by_label.index and 10 <= len(by_label[lab]) <= 500:
                alb = by_label[lab]; lists["label"] = (alb, first.reindex(alb).to_numpy())
            for kind, (alb, order) in lists.items():
                keep = np.array([x not in owned for x in alb])
                alb, order = alb[keep], order[keep]
                y = np.isin(alb, mine)
                if not y.any() or y.all():
                    continue
                r = {"fan": f, "kind": kind, "size": int(len(alb)), "bought": int(y.sum())}
                cr = cat.rows(alb)
                for wn, (model, V, at) in nets.items():
                    p = at[cr]; sc = (V[np.maximum(p, 0)] @ vec[wn][k0 + i].T).amax(1).numpy()
                    r[f"cg_{wn}"] = auc(np.where(p >= 0, sc, -2.0), y)
                gj = g.col.get_indexer(alb)
                r["walk"] = auc(np.where(gj >= 0, W[i][np.maximum(gj, 0)], 0.0), y)
                r["pop"] = auc(pop.reindex(alb).fillna(0).to_numpy(), y)
                r["order"] = auc(order.astype(float), y)       # newest first, as a page or a catalogue is shown
                rows.append(r)
        log("taste fans", min(k0 + 64, len(F.fans)), "of", len(F.fans), "lists", len(rows))
    R = pd.DataFrame(rows)
    def boot(d, n=2000):
        d = d[np.isfinite(d)]; r = np.random.default_rng(0)
        m = [d[r.integers(0, len(d), len(d))].mean() for _ in range(n)]
        return [round(float(d.mean()), 4), round(float(np.percentile(m, 2.5)), 4), round(float(np.percentile(m, 97.5)), 4)]
    res = {"cutoff": str(pd.Timestamp(T, unit="ms").date()), "kinds": {}}
    sorters = [c for c in R.columns if c not in ("fan", "kind", "size", "bought")]
    for kind, K in [*R.groupby("kind"), ("all", R)]:
        res["kinds"][kind] = {"lists": int(len(K)), "fans": int(K.fan.nunique()), "median_size": float(K["size"].median()), "bought_a_list": round(float(K.bought.mean()), 2),
                              "auc": {s: round(float(K[s].mean()), 4) for s in sorters},
                              "minus_pop": {s: boot((K[s] - K["pop"]).to_numpy()) for s in sorters if s != "pop"},
                              "minus_walk": {s: boot((K[s] - K["walk"]).to_numpy()) for s in sorters if s != "walk"},
                              "minus_order": {s: boot((K[s] - K["order"]).to_numpy()) for s in sorters if s != "order"}}
    return res


def like2_run(C: pd.DataFrame, person: int, T: int, cat: D.Catalog, cfg: dict, weight: str, ruler: str, which: str, out: str, cases: int = 800,
              chunk: int = 200, log=print, commit=lambda: None) -> dict:
    """Round 3, a-like (likearms.py): Like this's arms on ruler "r1" (like_check's cases) or "r2" (same cart), for the fans of
    bucket `which` ("val", or "train" for the learned model's fitting set). Each `chunk` cases are kept as rec-<i>.parquet (every
    arm's recall@20 and @100 a case) and cand-<i>.parquet (the learned model's candidates with features and labels) in `out`;
    a start again does only the chunks missing. The cases are listed first, from the graph alone, in a fixed order."""
    import os, time
    import server_check as S, likearms as L, bench as B
    from recs import DAY
    g = L.Graph(C, T, S)
    rows_of = cat.rows(g.ents.to_numpy())
    cs = L.r1_cases(g, C, person, rows_of, B.bucket, cases, which) if ruler == "r1" else L.r2_cases(g, C, person, rows_of, B.bucket, B.half, cases, which)
    counts = {b: sum(c["bucket"] == b for c in cs) for b, _, _ in L.BUCKETS}
    log("cases", ruler, which, counts, "graph", g.X.shape)
    model, V, at = loaded(cfg, cat, weight)
    pos = at[rows_of]
    max_len = cfg.get("max_len", DEFAULTS["max_len"])
    os.makedirs(out, exist_ok=True)
    t0 = time.time()
    for i0 in range(0, len(cs), chunk):
        rf = f"{out}/rec-{i0:05d}.parquet"
        if os.path.exists(rf):
            continue
        rec, cand = [], []
        for case in cs[i0:i0 + chunk]:
            hist, ht = g.X[case["fr"]].indices, g.Xt[case["fr"]].data
            keep = np.argsort(T - ht, kind="stable")[:max_len]; keep = keep[np.argsort(ht[keep], kind="stable")]   # data.serving: the newest purchases, oldest first
            ctx = torch.as_tensor(rows_of[hist[keep]])[None]; age = torch.as_tensor(D.age_bucket((T - ht[keep]) / DAY))[None]
            with torch.no_grad():
                mine = (V @ torch.nn.functional.normalize(model.m.fans(ctx, age), dim=-1)[0].T).amax(1).numpy()
            taste = np.where(pos >= 0, mine[np.maximum(pos, 0)] + 2.0, 0.0)
            r, c = L.case_row(g, case, taste)
            rec.append(r | {"half": B.half(case["fan"])}); cand.append(c)
        pd.concat(cand, ignore_index=True).to_parquet(f"{out}/cand-{i0:05d}.parquet")
        pd.DataFrame(rec).to_parquet(rf + ".part"); os.replace(rf + ".part", rf)          # rec last: a chunk with a rec is whole
        commit()
        log("chunk", i0, "of", len(cs), f"{time.time() - t0:.0f}s")
    return {"cases": len(cs), "buckets": counts, "cutoff": str(pd.Timestamp(T, unit="ms").date()), "ruler": ruler, "which": which}
