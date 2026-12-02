"""The ranker's benchmark (round 2, R0): the night's candidates, features and labels as one table a cutoff, the night's
fit, and the ranker's list a fan for the benchmark's row. The night's code (ml/local/recs.py) is called, not copied:
what changes there changes here.

A table is one row a (fan, candidate) as of T: recs.FEATURES, `y` (bought in the 30 days from T), `fan`, `album`, `T`.
"""
from __future__ import annotations
import numpy as np, pandas as pd

DAY = 86_400_000
STEP, GAP, SLACK, N_CUTOFFS = 30, 45, 14, 5   # days between training cutoffs; the newest one's distance from the newest benchmark cutoff; labels end this long before a cutoff that trains on them; cutoffs a fit
HORIZON = 30                                   # recs.HORIZON, restated so `grid` needs no import of the night's code
# The night's fit (recs.train), nothing tuned.
PARAMS = dict(objective="lambdarank", n_estimators=400, learning_rate=0.05, num_leaves=63, min_child_samples=50,
              subsample=0.8, subsample_freq=1, colsample_bytree=0.8, lambdarank_truncation_level=100, verbose=-1)


def day_ms(day: str) -> int:
    return int(pd.Timestamp(day, tz="UTC").timestamp() * 1000)


def day_of(T: int) -> str:
    return str(pd.Timestamp(T, unit="ms").date())


def grid(cutoffs: list, n: int = N_CUTOFFS) -> dict:
    """{benchmark cutoff: its `n` training cutoffs, oldest first}. One grid for all of them, STEP days apart and
    anchored GAP days before the newest benchmark cutoff, so cutoffs share tables (and, later, candidate models). A
    cutoff trains on the newest grid days whose labels end SLACK days before it: nothing it is scored on is a label."""
    anchor = max(day_ms(d) for d in cutoffs) - GAP * DAY
    days = [anchor - k * STEP * DAY for k in range(60)]
    return {d: [day_of(T) for T in [T for T in days if T + (HORIZON + SLACK) * DAY <= day_ms(d)][:n]][::-1] for d in cutoffs}


def first_fans(fans, day: str, n: int) -> set:
    """The first `n` of a cutoff's training fans in the order the night samples them (recs.sample_fans with the day as its
    seed): a table built for many fans holds every smaller sample, so one table serves every size."""
    import hashlib
    return set(sorted(fans, key=lambda f: hashlib.md5(f"cases:{day}:{f}".encode()).hexdigest())[:n])


def table(C: pd.DataFrame, T: int, fans: list, first: pd.Series) -> pd.DataFrame:
    """The night's candidates and features for `fans` as of T, with the label. `C`: the round's purchases (bench.purchases);
    `first`: album -> its first sale. Nothing dated T or later reaches a feature: recs.Graph and its histories cut at T."""
    import recs
    assert recs.HORIZON == HORIZON
    A = pd.DataFrame({"ent_type": "a", "ent_id": first.index.to_numpy(), "first_purchase": first.to_numpy()})
    F = recs.cases(recs.Graph(C, T), C.assign(ent=C.album), list(fans), A)   # `ent` is the scenes' item, unused without them
    F["y"], _ = recs.labels(F, C, T)
    return F


def fit(tables: list, feats: list | None = None, seed: int = 0, **params):
    """The night's ranker on training tables: one group a (cutoff, fan). `params` override PARAMS."""
    import lightgbm as lgb, recs
    t = pd.concat(tables, ignore_index=True).sort_values(["T", "fan"], kind="stable")
    grp = t.groupby(["T", "fan"], sort=False).size().to_numpy()
    m = lgb.LGBMRanker(**{**PARAMS, **params}, random_state=seed)
    m.fit(t[feats or recs.FEATURES], t.y, group=grp)
    return m


def ranked(F: pd.DataFrame, score, k: int = 300) -> dict:
    """{fan: albums, best first, the top k} of a score over a table's candidates."""
    G = F.assign(s=np.asarray(score, float)).sort_values(["fan", "s"], ascending=[True, False], kind="stable")
    return {int(f): x.album.to_numpy()[:k] for f, x in G.groupby("fan", sort=False)}
