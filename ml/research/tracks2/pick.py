"""Which track of an album a list plays: the arms of prereg.md as plain arrays (no torch, no Modal), tested by test_pick.py.

    cases     one row a case: `case`, `album`, `fan`
    tracks    one row a candidate: `case`, `track`, `num`, `featured` (bool), `hit` (bool)
    pairs     one row a (candidate, earlier buyer): `case`, `track`, `z` (how near the buyer is to the case's context), `held`
"""
from __future__ import annotations
import numpy as np, pandas as pd

FLOOR = 2   # the person, 2026-12-15 (prereg-addendum-1.md)


def evidence(pairs: pd.DataFrame, weight, floor: int) -> pd.DataFrame:
    """(case, track) -> the weighted count of its buyers; a track under the floor of distinct buyers is not there."""
    g = pairs.assign(w=weight).groupby(["case", "track"], sort=False).w.agg(["sum", "size"])
    return g[g["size"] >= floor]["sum"].rename("score").reset_index()


def choose(tracks: pd.DataFrame, score: pd.DataFrame | None) -> pd.Series:
    """Each case's hit or miss: the best score, then the featured track, then the lowest number."""
    X = tracks if score is None else tracks.merge(score, on=["case", "track"], how="left")
    X = X.assign(score=(X.score.fillna(-np.inf) if score is not None else 0.0))
    top = X.sort_values(["case", "score", "featured", "num", "track"], ascending=[True, False, False, True, True], kind="stable").drop_duplicates("case")
    return top.set_index("case")


def soft(pairs, b, floor=FLOOR): return evidence(pairs, np.exp(b * pairs.z.to_numpy()), floor)
def linear(pairs, l, floor=FLOOR): return evidence(pairs, 1 + l * pairs.z.to_numpy(), floor)   # sum over buyers: n (1 + l mean z)
def held(pairs, g, floor=FLOOR): return evidence(pairs, 1 + g * pairs.held.to_numpy(float), floor)
def rstar(pairs, floor=FLOOR): return evidence(pairs, np.ones(len(pairs)), floor)


GRID = {"soft": (0.25, 0.5, 1.0, 2.0, 4.0), "linear": (0.1, 0.25, 0.5, 1.0, 2.0), "held": (1.0, 4.0, 16.0)}
ARMS = {"soft": soft, "linear": linear, "held": held}


def per_fan(hit: pd.Series, fan: pd.Series) -> pd.Series:
    return hit.astype(float).groupby(fan.reindex(hit.index)).mean()


def paired(a: pd.Series, b: pd.Series, fan: pd.Series, draws: int = 2000, seed: int = 0) -> dict:
    """a minus b in points, the mean over fans of each fan's mean, with a bootstrap over fans."""
    d = per_fan(a.astype(float) - b.astype(float), fan).to_numpy()
    if not len(d): return {"diff": None, "lo": None, "hi": None, "fans": 0}
    rng = np.random.default_rng(seed)
    m = np.array([d[rng.integers(0, len(d), len(d))].mean() for _ in range(draws)]) * 100
    return {"diff": round(d.mean() * 100, 2), "lo": round(float(np.quantile(m, .025)), 2), "hi": round(float(np.quantile(m, .975)), 2), "fans": len(d)}


def spread(u: np.ndarray, track: np.ndarray) -> float:
    """How far apart an album's tracks are by their buyers: the between-track F of the buyers' vectors; nan with no two tracks of 3."""
    names, at, n = np.unique(track, return_inverse=True, return_counts=True)
    keep = n[at] >= 3; u, at = u[keep], at[keep]
    k = int((n >= 3).sum())
    if k < 2 or len(u) <= k: return float("nan")
    mean = u.mean(0); between = within = 0.0
    for t in np.unique(at):
        x = u[at == t]; c = x.mean(0)
        between += len(x) * float(((c - mean) ** 2).sum()); within += float(((x - c) ** 2).sum())
    return (between / (k - 1)) / max(within / (len(u) - k), 1e-12)
