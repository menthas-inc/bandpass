"""019 AC-0: does a walk from one album find what fans buy next?

For val-bucket fans (the person excluded) with a dated album purchase before the cutoff T and at least one album bought
in the 30 days after it, the seed is their newest album bought before T (with two or more buyers), the targets are the
albums they bought in [T, T + 30 d) that they did not own. Every fan's history is cut to its newest 100 purchases before
T, as the extension's fan first page is.

Two graphs per case, the case fan never in them:
  - warm: the 5,000 fans sharing the most albums with the case fan's history (the extension's neighbourhood, 009's cap);
  - cold: the seed's 20 most recent buyers before T (019 AC-12's read).
Scorers over the graph's albums, the seed and the fan's own albums excluded:
  - walk(beta): seed -> its buyers (1/sqrt(others)) -> their albums (1/sqrt(page length)), divided by buyers^beta
    (019 AC-9: learned.ts walkFrom at RP3_ALPHA 0.5);
  - pop: buyers in the same graph; gpop: buyers in the whole crawl before T.
Recall@20 and @100 per case; paired bootstrap of walk minus the better popularity.

    ml/bin/py --heavy research/like/check.py           # writes research/like/out/result.json
    ml/bin/py research/like/check.py --self-check
"""
from __future__ import annotations
import json, os, sys
import numpy as np, pandas as pd, scipy.sparse as sp

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "local"))
from recs import load, bucket, DAY, log  # noqa: E402

T = int(pd.Timestamp("2026-09-15", tz="UTC").timestamp() * 1000)
HORIZON, PAGE, WARM, COLD, CASES, BETAS, KS = 30, 100, 5_000, 20, 2_000, (0.2, 0.25), (20, 100)
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")


def pages(C: pd.DataFrame, T: int) -> pd.DataFrame:
    """Each fan's newest PAGE album purchases before T."""
    E = C[C.t < T].sort_values("t", ascending=False)
    return E[E.groupby("fan_id").cumcount() < PAGE]


def matrix(E: pd.DataFrame):
    fans, fi = np.unique(E.fan_id.to_numpy(), return_inverse=True)
    ents, ei = np.unique(E.album.to_numpy(), return_inverse=True)
    X = sp.csr_matrix((np.ones(len(fi), np.float32), (fi, ei)), shape=(len(fans), len(ents)))
    return X, pd.Index(fans), pd.Index(ents)


def walk(sub: sp.csr_matrix, seed: int, beta: float) -> np.ndarray:
    """The extension's walkFrom from one entity at alpha 0.5, then the popularity penalty."""
    b = sub[:, seed].toarray().ravel()
    others = b.sum()
    if others == 0:
        return np.zeros(sub.shape[1], np.float32)
    deg = np.asarray(sub.sum(1)).ravel()
    step = np.where(deg > 0, b / np.sqrt(others) / np.sqrt(np.maximum(deg, 1)), 0).astype(np.float32)
    p3 = sub.T @ step
    pop = np.asarray(sub.sum(0)).ravel()
    return np.where(pop > 0, p3 / np.maximum(pop, 1) ** beta, 0)


def recall(scores: np.ndarray, banned: np.ndarray, targets: np.ndarray, k: int) -> float:
    s = scores.astype(np.float64).copy(); s[banned] = -np.inf
    s[s <= 0] = -np.inf                                     # an album the scorer never reached is not listed
    top = np.argpartition(-s, min(k, len(s) - 1))[:k]
    top = top[np.isfinite(s[top])]
    return len(np.intersect1d(top, targets)) / len(targets)


def boot(d: np.ndarray, n: int = 2_000, seed: int = 0) -> tuple:
    r = np.random.default_rng(seed); m = [d[r.integers(0, len(d), len(d))].mean() for _ in range(n)]
    return float(d.mean()), float(np.percentile(m, 2.5)), float(np.percentile(m, 97.5))


def run(C: pd.DataFrame, person: int, T: int, cases: int = CASES, seed: int = 0) -> dict:
    E = pages(C, T)
    X, fans, ents = matrix(E)
    XT = X.T.tocsr(); gpop = np.asarray(X.sum(0)).ravel()
    after = C[(C.t >= T) & (C.t < T + HORIZON * DAY)]
    rng = np.random.default_rng(seed)
    cand = [f for f in after.fan_id.unique() if f != person and bucket(int(f)) == "val" and f in fans]
    rng.shuffle(cand)
    rows = []
    t_by = E.set_index(["fan_id", "album"]).t
    for f in cand:
        if len(rows) >= cases:
            break
        fr = fans.get_loc(f)
        hist = X[fr].indices
        multi = hist[gpop[hist] >= 2]
        if not len(multi):
            continue
        tg = ents.get_indexer(np.setdiff1d(after.album[after.fan_id == f].to_numpy(), ents[hist]))
        tg = tg[tg >= 0]
        if not len(tg):
            continue
        seed_e = max(multi, key=lambda e: t_by[(f, ents[e])])
        banned = np.union1d(hist, [seed_e])
        # warm: the most-sharing fans, the case fan out
        shared = X @ np.bincount(hist, minlength=X.shape[1]).astype(np.float32)
        shared[fr] = -1
        warm = np.argsort(-shared, kind="stable")[:WARM]
        # cold: the seed's newest buyers before T, the case fan out
        buyers = XT[seed_e].indices; buyers = buyers[buyers != fr]
        bt = np.array([t_by[(fans[b], ents[seed_e])] for b in buyers])
        cold = buyers[np.argsort(-bt)[:COLD]]
        r = {"fan": int(f), "targets": int(len(tg))}
        for name, idx in (("warm", warm), ("cold", cold)):
            sub = X[idx]
            pop = np.asarray(sub.sum(0)).ravel()
            for k in KS:
                r[f"{name}_pop@{k}"] = recall(pop, banned, tg, k)
                r[f"{name}_gpop@{k}"] = recall(np.where(pop > 0, gpop, 0), banned, tg, k)
                for beta in BETAS:
                    r[f"{name}_walk{beta}@{k}"] = recall(walk(sub, seed_e, beta), banned, tg, k)
        rows.append(r)
        if len(rows) % 200 == 0:
            log("cases", len(rows))
    R = pd.DataFrame(rows)
    res = {"cutoff": "2026-09-15", "cases": len(R), "mean": {c: float(R[c].mean()) for c in R.columns if "@" in c}, "paired": {}}
    for name in ("warm", "cold"):
        for k in KS:
            base = max(("pop", "gpop"), key=lambda b: R[f"{name}_{b}@{k}"].mean())
            for beta in BETAS:
                res["paired"][f"{name} walk{beta} - {base} @{k}"] = boot((R[f"{name}_walk{beta}@{k}"] - R[f"{name}_{base}@{k}"]).to_numpy())
    return res


def self_check() -> None:
    # Fans 1-3 bought A and B; fans 4-9 bought only the popular P; case fan 0 bought A before T and B after.
    rows = [(0, 1, 0), (0, 2, 10)] + [(f, 1, 0) for f in (1, 2, 3)] + [(f, 2, 0) for f in (1, 2, 3)] + [(f, 3, 0) for f in range(4, 10)] + [(f, 3, 0) for f in (1,)]
    C = pd.DataFrame(rows, columns=["fan_id", "album", "t"])
    E = pages(C, 5); X, fans, ents = matrix(E)
    s = walk(X[fans.get_indexer([1, 2, 3, 4, 5, 6, 7, 8, 9])], ents.get_loc(1), 0.25)
    assert ents[np.argmax(np.where(np.arange(len(s)) == ents.get_loc(1), 0, s))] == 2, s
    pop = np.asarray(X.sum(0)).ravel()
    assert ents[np.argmax(pop)] == 3
    assert recall(s, np.array([ents.get_loc(1)]), np.array([ents.get_loc(2)]), 1) == 1.0
    print("self-check ok")


if __name__ == "__main__":
    if "--self-check" in sys.argv:
        self_check(); sys.exit(0)
    C, A, person, rel = load()
    res = run(C, person, T) | {"release": rel}
    os.makedirs(OUT, exist_ok=True)
    json.dump(res, open(os.path.join(OUT, "result.json"), "w"), indent=1)
    print(json.dumps(res, indent=1))
