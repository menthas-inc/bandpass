"""020 AC-0: which one-seed ranking should the server use, and what does the server add over a browser?

A case is a val-bucket fan (the person excluded) with a seed, their newest album bought before the cutoff T that anyone
else bought, and targets, the albums they bought in the 30 days after T that they did not own. The case fan is never in
the graph. No condition chooses its fans by the case fan's history (019's flaw): every one starts from the seed alone.

Conditions, each a score over every album, the seed and the fan's own albums banned:
  browser   019 as built: the seed's 20 newest buyers, each cut to their newest 100 purchases (a fan's first page);
            the walk at beta 0.2, and a plain count.
  server    all the seed's buyers the archive holds (a fixed sample of 2,000 past that, each fan's newest 2,000
            purchases, as the server will bound it): the walk at beta 0, 0.2, 0.3, 0.5; a plain count; the count
            normalised by popularity (cosine, Jaccard); the walk at 0.2 with a fan's purchases weighted by recency.
  supplied  020 AC-9: the seed's 200 newest buyers, whole collections, an album kept only when 3 of them bought it.
  gpop      popularity in the whole crawl, among what the seed's buyers bought: the reference.
Not run: the item-to-item EASE reference (it needs its own matrix and, by AC-1, can never be the choice).

Cases are filled per bucket of the seed's buyers in the archive (under 20, 20 to 200, over 200), up to CASES each.
Recall@20 and @100; paired bootstrap of every condition minus browser_walk, per bucket.

    ml/bin/py --heavy research/like/server_check.py        # writes research/like/out/server.json
    ml/bin/py research/like/server_check.py --self-check
"""
from __future__ import annotations
import json, os, sys
import numpy as np, pandas as pd, scipy.sparse as sp

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "..", "local")); sys.path.insert(0, HERE)
from recs import load, bucket, DAY, log  # noqa: E402
from check import recall, boot  # noqa: E402

T = int(pd.Timestamp("2026-09-15", tz="UTC").timestamp() * 1000)
HORIZON, PAGE, COLD, CASES, KS = 30, 100, 20, 2_000, (20, 100)
FANS_MAX, ROWS_MAX, SUPPLIED, FLOOR, TAU_DAYS = 2_000, 2_000, 200, 3, 365
BETAS = (0.0, 0.2, 0.3, 0.5)
BUCKETS = (("under20", 0, 20), ("20to200", 20, 201), ("over200", 201, 10**9))
OUT = os.path.join(HERE, "out")


def newest(C: pd.DataFrame, T: int, n: int) -> pd.DataFrame:
    """Each fan's newest n album purchases before T."""
    E = C[C.t < T].sort_values("t", ascending=False)
    return E[E.groupby("fan_id").cumcount() < n]


def graphs(C: pd.DataFrame, T: int):
    """fans x albums: 1 for a purchase (whole collections, capped), its time, and 1 where it is on the fan's first page."""
    E = newest(C, T, ROWS_MAX)
    fans, fi = np.unique(E.fan_id.to_numpy(), return_inverse=True)
    ents, ei = np.unique(E.album.to_numpy(), return_inverse=True)
    shape = (len(fans), len(ents))
    X = sp.csr_matrix((np.ones(len(fi), np.float32), (fi, ei)), shape=shape)
    Xt = sp.csr_matrix((E.t.to_numpy().astype(np.float64), (fi, ei)), shape=shape)
    page = (E.groupby("fan_id").cumcount() < PAGE).to_numpy()
    Xp = sp.csr_matrix((np.ones(int(page.sum()), np.float32), (fi[page], ei[page])), shape=shape)
    return X, Xt, Xp, pd.Index(fans), pd.Index(ents)


def mix(fan_ids: np.ndarray, night: int) -> np.ndarray:
    """The server's fixed sample order: a hash of the fan id and the night, nothing stored."""
    x = (fan_ids.astype(np.uint64) * np.uint64(0x9E3779B97F4A7C15)) ^ np.uint64(night)
    return (x ^ (x >> np.uint64(29))) * np.uint64(0xBF58476D1CE4E5B9)


def walk_from(sub: sp.csr_matrix, gpop: np.ndarray, beta: float) -> np.ndarray:
    """019's walk from a set of fans (alpha 0.5): each fan 1/sqrt(fans)/sqrt(their purchases), then the popularity penalty."""
    deg = np.asarray(sub.sum(1)).ravel()
    step = (1 / np.sqrt(max(sub.shape[0], 1)) / np.sqrt(np.maximum(deg, 1))).astype(np.float32)
    p = sub.T @ step
    return np.where(p > 0, p / np.maximum(gpop, 1) ** beta, 0)


def conditions(X, Xt, Xp, gpop, seed_e: int, buyers: np.ndarray, buyer_t: np.ndarray, fan_ids: np.ndarray, T: int) -> dict:
    """Every condition's scores for one seed. [buyers]: row numbers of the seed's buyers, the case fan left out."""
    out = {}
    order = np.argsort(-buyer_t, kind="stable")
    cold = buyers[order[:COLD]]
    out["browser_walk"] = walk_from(Xp[cold], np.asarray(Xp[cold].sum(0)).ravel(), 0.2)   # the browser knows only its own graph's popularity
    out["browser_count"] = np.asarray(Xp[cold].sum(0)).ravel()
    keep = buyers if len(buyers) <= FANS_MAX else buyers[np.argsort(mix(fan_ids[buyers], T), kind="stable")[:FANS_MAX]]
    sub = X[keep]
    count = np.asarray(sub.sum(0)).ravel()
    for b in BETAS:
        out[f"server_walk{b}"] = walk_from(sub, gpop, b)
    out["server_count"] = count
    out["server_cosine"] = np.where(count > 0, count / np.sqrt(np.maximum(gpop, 1)), 0)
    out["server_jaccard"] = np.where(count > 0, count / np.maximum(gpop + len(keep) - count, 1), 0)
    def recent(rows: np.ndarray, tau: int, beta: float) -> np.ndarray:
        w = Xt[rows].copy(); w.data = np.exp(-(T - w.data) / (tau * DAY)).astype(np.float64)
        deg = np.asarray(w.sum(1)).ravel()
        p = w.T @ (1 / np.sqrt(max(len(rows), 1)) / np.sqrt(np.maximum(deg, 1e-9)))
        return np.where(p > 0, p / np.maximum(gpop, 1) ** beta, 0)
    out["server_recent"] = recent(keep, TAU_DAYS, 0.2)
    # Second run (2026-11-19), after the first showed recency leading: its half-life, its penalty, the cheap stand-in for
    # it (a fan's newest N purchases, which is one `order by ... limit` on the server), and the newest buyers as the sample.
    for tau in (180, 730):
        out[f"server_recent_tau{tau}"] = recent(keep, tau, 0.2)
    out["server_recent_b0"] = recent(keep, TAU_DAYS, 0.0)
    newest_buyers = buyers[order[:FANS_MAX]]
    out["server_recent_newestbuyers"] = recent(newest_buyers, TAU_DAYS, 0.2)
    for n, M in (("100", Xp),):
        out[f"server_page{n}_walk0.2"] = walk_from(M[keep], gpop, 0.2)
        out[f"server_page{n}_walk0.0"] = walk_from(M[keep], gpop, 0.0)
    sup = X[buyers[order[:SUPPLIED]]]
    sc = np.asarray(sup.sum(0)).ravel()
    out["supplied_walk"] = np.where(sc >= FLOOR, walk_from(sup, gpop, 0.2), 0)
    out["supplied_count"] = np.where(sc >= FLOOR, sc, 0)
    out["gpop"] = np.where(count > 0, gpop, 0)
    return out


def run(C: pd.DataFrame, person: int, T: int, cases: int = CASES, seed: int = 0) -> dict:
    X, Xt, Xp, fans, ents = graphs(C, T)
    XT, XTt = X.T.tocsr(), Xt.T.tocsr()
    gpop = np.asarray(X.sum(0)).ravel()
    fan_ids = fans.to_numpy()
    after = C[(C.t >= T) & (C.t < T + HORIZON * DAY)]
    bought_after = after.groupby("fan_id").album.apply(lambda s: s.to_numpy())
    rng = np.random.default_rng(seed)
    cand = [f for f in bought_after.index if f != person and bucket(int(f)) == "val" and f in fans]
    rng.shuffle(cand)
    rows = {name: [] for name, _, _ in BUCKETS}
    for f in cand:
        if all(len(v) >= cases for v in rows.values()):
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
        name = next(n for n, lo, hi in BUCKETS if lo <= len(buyers) < hi)
        if len(rows[name]) >= cases:
            continue
        banned = np.union1d(hist, [seed_e])
        r = {"buyers": int(len(buyers)), "targets": int(len(tg))}
        for cond, s in conditions(X, Xt, Xp, gpop, seed_e, buyers, buyer_t, fan_ids, T).items():
            for k in KS:
                r[f"{cond}@{k}"] = recall(s, banned, tg, k)
        rows[name].append(r)
        n = sum(len(v) for v in rows.values())
        if n % 500 == 0:
            log("cases", {k: len(v) for k, v in rows.items()})
    res = {"cutoff": "2026-09-15", "graph": {"fans": int(X.shape[0]), "albums": int(X.shape[1]), "purchases": int(X.nnz)}, "buckets": {}}
    os.makedirs(OUT, exist_ok=True)
    pd.concat([pd.DataFrame(v).assign(bucket=name) for name, v in rows.items() if v]).to_parquet(os.path.join(OUT, "server_cases.parquet"))   # recalls and counts only
    # How few buyers are still worth answering from: the thin bucket split, and every condition against the leader.
    thin = pd.DataFrame(rows["under20"])
    if len(thin):
        res["thin_by_buyers"] = {f"{lo}-{hi - 1}": {"cases": int(((thin.buyers >= lo) & (thin.buyers < hi)).sum()), **{c: round(100 * float(thin[c][(thin.buyers >= lo) & (thin.buyers < hi)].mean()), 3) for c in ("browser_walk@100", "server_recent@100", "server_walk0.0@100", "gpop@100")}} for lo, hi in ((1, 3), (3, 5), (5, 10), (10, 20))}
    for name, v in rows.items():
        R = pd.DataFrame(v)
        if not len(R):
            res["buckets"][name] = {"cases": 0}; continue
        cols = [c for c in R.columns if "@" in c]
        b = {"cases": len(R), "median_buyers": float(R.buyers.median()), "mean": {c: round(100 * float(R[c].mean()), 3) for c in cols}, "minus_browser_walk": {}}
        b["minus_server_recent"] = {}
        for c in cols:
            cond, k = c.split("@")
            if cond != "browser_walk":
                b["minus_browser_walk"][c] = [round(100 * x, 3) for x in boot((R[c] - R[f"browser_walk@{k}"]).to_numpy())]
            if cond != "server_recent":
                b["minus_server_recent"][c] = [round(100 * x, 3) for x in boot((R[c] - R[f"server_recent@{k}"]).to_numpy())]
        res["buckets"][name] = b
    return res


def self_check() -> None:
    # Seed A (1), bought by fans 1..25. Fans 1..10 also bought the niche B (2), which nobody else has; fans 11..22 also
    # bought the popular P (3), which 500 other fans have. The browser sees the 20 newest buyers of A, the server all 25.
    rows = [(f, 1, 100 - f) for f in range(1, 26)] + [(f, 2, 0) for f in range(1, 11)] + [(f, 3, 0) for f in range(11, 23)] + [(f, 3, 0) for f in range(100, 600)]
    rows += [(0, 1, 0), (0, 2, 10_000)]                                    # the case fan: A before the cutoff, B after
    C = pd.DataFrame(rows, columns=["fan_id", "album", "t"])
    X, Xt, Xp, fans, ents = graphs(C, 5_000)
    XT, XTt = X.T.tocsr(), Xt.T.tocsr()
    gpop = np.asarray(X.sum(0)).ravel()
    a, b, p = ents.get_loc(1), ents.get_loc(2), ents.get_loc(3)
    fr = fans.get_loc(0); col = XT[a]; me = col.indices != fr
    buyers, bt = col.indices[me], XTt[a].data[me]
    assert len(buyers) == 25
    c = conditions(X, Xt, Xp, gpop, a, buyers, bt, fans.to_numpy(), 5_000)
    banned = np.array([a])
    for name in ("server_walk0.2", "server_walk0.5", "server_cosine", "server_jaccard", "server_recent", "supplied_walk"):
        s = c[name].copy(); s[banned] = 0
        assert int(np.argmax(s)) == b, (name, s)                           # the penalised rankers put the niche co-buy first
    for name in ("server_count", "server_walk0.0"):
        s = c[name].copy(); s[banned] = 0
        assert int(np.argmax(s)) == p, (name, s)                           # with no penalty the crowd's album leads
    assert c["browser_count"][a] == 20 and c["server_count"][a] == 25       # the browser sees twenty buyers, the server all
    assert c["supplied_count"][b] == 10 and (c["supplied_count"][c["supplied_count"] > 0] >= FLOOR).all()
    m1, m2 = mix(np.arange(1, 50), 1), mix(np.arange(1, 50), 2)
    assert (np.argsort(m1) != np.argsort(m2)).any() and (mix(np.arange(1, 50), 1) == m1).all()   # one night, one sample
    assert recall(c["server_walk0.2"], banned, np.array([b]), 1) == 1.0
    print("self-check ok")


if __name__ == "__main__":
    if "--self-check" in sys.argv:
        self_check(); sys.exit(0)
    C, A, person, rel = load()
    res = run(C, person, T) | {"release": rel}
    os.makedirs(OUT, exist_ok=True)
    json.dump(res, open(os.path.join(OUT, "server.json"), "w"), indent=1)
    print(json.dumps(res, indent=1))
