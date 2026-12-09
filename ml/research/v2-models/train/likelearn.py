"""Round 3, a-like: the learned fusion and the summary. Reads the chunks surfaces.like2_run kept (rec-*.parquet, cand-*.parquet).

`learned`: a LightGBM LambdaRank over each case's candidates (the walk's first 500 and the cart arm's first 200), fitted on
TRAINING-bucket cases at the earlier cutoff, labels ruler 2's targets (`_r2`) or ruler 1's (`_r1`), each with the personal
features (taste, own band) and without (`np_`), and scored on the validation cases of both rulers. Fixed settings, no early
stopping on anything: nothing here is chosen on the validation cases.
"""
from __future__ import annotations
import glob, json, os
import numpy as np, pandas as pd

FEATURES = ["walk", "walk_rank", "cart", "cart_rank", "step2", "taste", "buyers", "age", "own_band", "seed_buyers"]
PERSONAL = ["taste", "own_band"]
KS = (20, 100)
PARAMS = dict(objective="lambdarank", n_estimators=300, learning_rate=0.05, num_leaves=31, min_child_samples=50, subsample=0.8, subsample_freq=1,
              colsample_bytree=0.8, lambdarank_truncation_level=100, random_state=0, verbose=-1, n_jobs=8)
BASE = "server_recent"


def read(d: str):
    rec = pd.concat([pd.read_parquet(f) for f in sorted(glob.glob(f"{d}/rec-*.parquet"))], ignore_index=True)
    cand = pd.concat([pd.read_parquet(f) for f in sorted(glob.glob(f"{d}/cand-*.parquet"))], ignore_index=True)
    return rec, cand


def boot(d: np.ndarray, n: int = 2000, seed: int = 0) -> list:
    r = np.random.default_rng(seed); m = [d[r.integers(0, len(d), len(d))].mean() for _ in range(n)]
    return [round(100 * float(x), 3) for x in (d.mean(), np.percentile(m, 2.5), np.percentile(m, 97.5))]


def fit(cand: pd.DataFrame, features: list):
    import lightgbm as lgb
    cand = cand.sort_values("case", kind="stable")
    group = cand.groupby("case", sort=False).size().to_numpy()
    m = lgb.LGBMRanker(**PARAMS); m.fit(cand[features], cand.y, group=group)
    return m


def learned_recalls(m, cand: pd.DataFrame, rec: pd.DataFrame, features: list) -> pd.DataFrame:
    """recall@20 and @100 of the model's order over the candidates, a case with no candidate scoring 0; targets outside the candidates are misses."""
    cand = cand.assign(p=m.predict(cand[features]))
    cand = cand.sort_values(["case", "p"], ascending=[True, False], kind="stable")
    cand["rk"] = cand.groupby("case").cumcount()
    out = pd.DataFrame({"fan": rec.fan.to_numpy()})
    for k in KS:
        hits = cand[cand.rk < k].groupby("case").y.sum()
        out[f"@{k}"] = (hits.reindex(rec.fan).fillna(0).to_numpy() / rec.targets.to_numpy())
    return out


def summarise(R: pd.DataFrame, arms: list, against: tuple = (BASE, "rrf_taste")) -> dict:
    res = {}
    for name, X in [*((b, R[R.bucket == b]) for b in ("under20", "20to200", "over200")), ("all", R)]:
        if not len(X):
            res[name] = {"cases": 0}; continue
        b = {"cases": int(len(X)), "median_buyers": float(X.buyers.median()), "mean": {}, **{f"minus_{a}": {} for a in against}}
        for arm in arms:
            for k in KS:
                c = f"{arm}@{k}"
                b["mean"][c] = round(100 * float(X[c].mean()), 3)
                for a in against:
                    if arm != a:
                        b[f"minus_{a}"][c] = boot((X[c] - X[f"{a}@{k}"]).to_numpy())
        res[name] = b
    return res


def main(runs: str, prefix: str, out: str, learn: bool = True) -> dict:
    sets = {f"{w}-{r}": read(f"{runs}/{prefix}-{w}-{r}") for w in ("val", "train") for r in ("r1", "r2") if glob.glob(f"{runs}/{prefix}-{w}-{r}/rec-*.parquet")}
    res = {"cases": {k: {"cases": int(len(v[0])), "buckets": v[0].bucket.value_counts().to_dict()} for k, v in sets.items()}}
    gains = {}
    for r in ("r1", "r2"):
        if f"val-{r}" not in sets:
            continue
        rec, cand = sets[f"val-{r}"]
        R = rec.copy()
        if learn:
            for lab in ("r1", "r2"):
                if f"train-{lab}" not in sets:
                    continue
                tc = sets[f"train-{lab}"][1]
                for personal in (True, False):
                    feats = FEATURES if personal else [f for f in FEATURES if f not in PERSONAL]
                    name = f"learn_{lab}" if personal else f"learn_np_{lab}"
                    m = fit(tc, feats)
                    lr = learned_recalls(m, cand, rec, feats)
                    for k in KS:
                        R[f"{name}@{k}"] = lr[f"@{k}"].to_numpy()
                    gains[name] = dict(zip(feats, [round(float(x), 1) for x in m.booster_.feature_importance("gain")]))
        arms = sorted({c.split("@")[0] for c in R.columns if "@" in c})
        res[f"ruler_{r}"] = {"all_cases": summarise(R, arms), "select_half": summarise(R[R.half == "select"], arms)}
    res["gains"] = gains
    os.makedirs(os.path.dirname(out) or ".", exist_ok=True)
    json.dump(res, open(out, "w"))
    return res


def blend_recalls(p: np.ndarray, cand: pd.DataFrame, rec: pd.DataFrame) -> pd.DataFrame:
    """Blended on a learned engine: RRF(the engine's order over its candidates, the fan's taste over them); a candidate the model has no taste for gets nothing from it."""
    c = cand.assign(p=p).sort_values(["case", "p"], ascending=[True, False], kind="stable")
    c["r1"] = c.groupby("case").cumcount() + 1
    c["r2"] = c.groupby("case").taste.rank(ascending=False, method="first")           # nan where the model has no taste
    c["f"] = 1.0 / (60 + c.r1) + np.where(c.r2.notna(), 1.0 / (60 + c.r2.fillna(0)), 0.0)
    c = c.sort_values(["case", "f"], ascending=[True, False], kind="stable"); c["rk"] = c.groupby("case").cumcount()
    out = pd.DataFrame({"fan": rec.fan.to_numpy()})
    for k in KS:
        out[f"@{k}"] = c[c.rk < k].groupby("case").y.sum().reindex(rec.fan).fillna(0).to_numpy() / rec.targets.to_numpy()
    return out


def taste_rank_of_targets(cand: pd.DataFrame) -> dict:
    """Where the fan's taste puts the albums they bought, among the case's candidates (1 = best): the mean rank and the mean share (rank / candidates), targets with a taste only."""
    c = cand[cand.taste.notna()].copy()
    c["r"] = c.groupby("case").taste.rank(ascending=False, method="average"); c["n"] = c.groupby("case").taste.transform("size")
    y = c[c.y == 1]
    return {"targets": int(len(y)), "mean_rank": round(float(y.r.mean()), 2), "mean_share": round(float((y.r / y.n).mean()), 4)}


def main_b(runs: str, train: str, val: str, out: str) -> dict:
    """Stage B. `train`: the prefix of the fitting sets (a-like), `val`: of the re-run validation sets (a-like2)."""
    tr1, tr2 = read(f"{runs}/{train}-train-r1")[1], read(f"{runs}/{train}-train-r2")[1]
    both = pd.concat([tr1, tr2.assign(case=tr2.case + 2**40)], ignore_index=True)          # a fan can be a case in both rulers: ids kept apart
    diag = {"train_r1": taste_rank_of_targets(tr1), "train_r2": taste_rank_of_targets(tr2)}
    npf = [f for f in FEATURES if f not in PERSONAL]
    rk = lambda d: d.assign(taste=d.groupby("case").taste.rank(pct=True, ascending=False))   # the taste feature as a within-case share
    models = {"e_learn": (fit(both, npf), npf), "learn_both": (fit(both, FEATURES), FEATURES), "learn_both_rank": (fit(rk(both), FEATURES), FEATURES)}
    res = {"diag_taste_rank": diag, "gains": {k: dict(zip(f, [round(float(x), 1) for x in m.booster_.feature_importance("gain")])) for k, (m, f) in models.items()}}
    for r in ("r1", "r2"):
        rec, cand = read(f"{runs}/{val}-val-{r}")
        if r == "r1":
            diag["val_r1"] = taste_rank_of_targets(cand)
        R = rec.copy()
        for name, (m, f) in models.items():
            c = rk(cand) if name.endswith("rank") else cand
            lr = learned_recalls(m, c, rec, f)
            for k in KS:
                R[f"{name}@{k}"] = lr[f"@{k}"].to_numpy()
            if name == "e_learn":
                bl = blend_recalls(m.predict(c[f]), cand, rec)
                for k in KS:
                    R[f"b_e_learn@{k}"] = bl[f"@{k}"].to_numpy()
        arms = sorted({c.split("@")[0] for c in R.columns if "@" in c})
        res[f"ruler_{r}"] = {"all_cases": summarise(R, arms), "select_half": summarise(R[R.half == "select"], arms)}
    os.makedirs(os.path.dirname(out) or ".", exist_ok=True)
    json.dump(res, open(out, "w"))
    return res
