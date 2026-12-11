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


def grid(cutoffs: list, n: int = N_CUTOFFS, lag: int = HORIZON) -> dict:
    """{benchmark cutoff: its `n` training cutoffs, oldest first}. `lag`: the days of labels a training cutoff needs
    (a longer label window pushes training further back: R3). One grid for all of them, STEP days apart and
    anchored GAP days before the newest benchmark cutoff, so cutoffs share tables (and, later, candidate models). A
    cutoff trains on the newest grid days whose labels end SLACK days before it: nothing it is scored on is a label."""
    anchor = max(day_ms(d) for d in cutoffs) - GAP * DAY
    days = [anchor - k * STEP * DAY for k in range(60)]
    return {d: [day_of(T) for T in [T for T in days if T + (lag + SLACK) * DAY <= day_ms(d)][:n]][::-1] for d in cutoffs}


def first_fans(fans, day: str, n: int) -> set:
    """The first `n` of a cutoff's training fans in the order the night samples them (recs.sample_fans with the day as its
    seed): a table built for many fans holds every smaller sample, so one table serves every size."""
    import hashlib
    return set(sorted(fans, key=lambda f: hashlib.md5(f"cases:{day}:{f}".encode()).hexdigest())[:n])


def table(C: pd.DataFrame, T: int, fans: list, first: pd.Series, extra: dict | None = None, wide: int = 0) -> pd.DataFrame:
    """The night's candidates and features for `fans` as of T, with the label. `C`: the round's purchases (bench.purchases);
    `first`: album -> its first sale. Nothing dated T or later reaches a feature: recs.Graph and its histories cut at T.
    `extra`: {fan: album ids} from an outside source (R1: the candidate model's lists), joined to the night's candidates.
    `wide`: the walk and EASE list this many albums each instead of the night's 300 (R6: a table wide enough to cut any
    ratio of sources from, with `take`); the night's own constants are put back before this returns."""
    import recs
    assert recs.HORIZON == HORIZON
    A = pd.DataFrame({"ent_type": "a", "ent_id": first.index.to_numpy(), "first_purchase": first.to_numpy()})
    night = recs.N_WALK, recs.N_EASE
    try:
        if wide: recs.N_WALK = recs.N_EASE = wide
        F = recs.cases(recs.Graph(C, T), C.assign(ent=C.album), list(fans), A, extra=extra)   # `ent` is the scenes' item, unused without them
    finally:
        recs.N_WALK, recs.N_EASE = night
    F["y"], _ = recs.labels(F, C, T)
    return F


CG_FEATURES = ["cg", "cg_rank"]


# Since spec 025 these four are the night's own (ml/local/recs2.py), where the weekly training uses them; the round calls them there.
def extras(*a, **k):
    import recs2; return recs2.extras(*a, **k)


def with_cg(*a, **k):
    import recs2; return recs2.with_cg(*a, **k)


def graded(*a, **k):
    import recs2; return recs2.graded(*a, **k)


def fit(tables, feats=None, seed=0, grade=None, gain=2.0, **params):
    import recs2; assert recs2.PARAMS == PARAMS, "the night's settings moved: the round's fit is the night's"
    return recs2.fit(tables, feats, seed, grade, gain, **params)


NICHE_BUYERS = 50                                             # recs2.NICHE_BUYERS, restated: fan_features reads it




def take(F: pd.DataFrame, walk: int = 300, ease: int = 300, cg: int = 300, thin: int = 300, more: tuple = ()) -> pd.DataFrame:
    """A wide table cut to so many albums a source (R6): a row stays if some source still lists it (the walk's and EASE's
    first `walk` and `ease` by their own rank among the candidates, the model's first `cg`, its thin list's first
    `thin`, or the new releases, which are never cut), and the listed-by flags say what is true after the cut. The
    night's rank features were computed on the wide table and are not recomputed (`rerank` does). `more`: other
    sources' flags (round 3's, more.FLAGS) whose rows stay too."""
    w = (F.src_walk.to_numpy() > 0) & (F.rp3_rank.to_numpy() <= walk)
    e = (F.src_ease.to_numpy() > 0) & (F.ease_rank.to_numpy() <= ease)
    c = (F.cg_top.to_numpy() > 0) & (F.cg_top.to_numpy() <= cg)
    t = (F.thin_top.to_numpy() > 0) & (F.thin_top.to_numpy() <= thin)
    keep = w | e | c | t | (F.src_new.to_numpy() > 0)
    for s in more:
        keep |= F[s].to_numpy() > 0
    out = F.assign(src_walk=w.astype(np.int8), src_ease=e.astype(np.int8), src_cg=c.astype(np.int8), src_thin=t.astype(np.int8))
    return out[keep].reset_index(drop=True)


def rerank(F: pd.DataFrame) -> pd.DataFrame:
    """The rank features again over the rows a fan has now (recs.cases ranks the walk and EASE among the candidates,
    recs2.with_cg the model's score), as they would be had the table been built with these rows."""
    by = F.fan.to_numpy()
    return F.assign(rp3_rank=(-F.rp3_b02).groupby(by).rank().astype(np.float32),
                    ease_rank=(-F.ease.fillna(-np.inf)).groupby(by).rank().astype(np.float32),
                    cg_rank=F.cg.groupby(by).rank(ascending=False).astype(np.float32))


def drop_thin_only(F: pd.DataFrame) -> pd.DataFrame:
    """A table built with the model's top list and its thin list, as it would be with the top list alone: the rows only
    the thin list named are dropped, and `src_thin` with them. One build serves both arms; the night's rank features were
    computed with those rows present, at the bottom of the walk's order, which moves the other rows' ranks little."""
    only = (F.src_thin == 1) & (F.src_cg == 0) & (F[["src_walk", "src_ease", "src_new"]].sum(axis=1) == 0)
    return F[~only].drop(columns="src_thin").reset_index(drop=True)


def label(F: pd.DataFrame, C: pd.DataFrame, T: int, days: int = HORIZON) -> np.ndarray:
    """1 where the fan bought the row's album in the `days` from T: recs.labels with the window as an argument."""
    fut = C[(C.t >= T) & (C.t < T + days * DAY)][["fan_id", "album"]]
    key = set(zip(fut.fan_id[fut.fan_id.isin(F.fan.unique())], fut.album[fut.fan_id.isin(F.fan.unique())]))
    return np.fromiter(((f, a) in key for f, a in zip(F.fan, F.album)), np.int8, len(F))


FAN_FEATURES = ["fan_pop", "fan_niche", "fan_age", "fan_label", "fan_rate", "pop_gap", "age_gap"]


def fan_features(C: pd.DataFrame, T: int, fans, first: pd.Series) -> pd.DataFrame:
    """A fan's taste as of T, from purchases before T only (R4), indexed by fan: `fan_pop` the mean log buyers of the
    albums they hold, `fan_niche` the share of them with under NICHE_BUYERS buyers, `fan_age` the median days between an
    album's first sale and their buying it, `fan_label` how much they return to the same labels (1 - labels / purchases
    with a label), `fan_rate` log1p of their purchases in the last 90 days."""
    E = C[C.t < T]
    pop = E.album.value_counts()
    h = E[E.fan_id.isin(set(fans))]
    h = h.assign(pop=h.album.map(pop).to_numpy(), age=((h.t - h.album.map(first)) / DAY).to_numpy())
    g = h.groupby("fan_id")
    lab = h.dropna(subset=["label_id"]).groupby("fan_id").label_id
    out = pd.DataFrame({"fan_pop": np.log1p(h["pop"]).groupby(h.fan_id).mean(), "fan_niche": (h["pop"] < NICHE_BUYERS).groupby(h.fan_id).mean(),
                        "fan_age": g.age.median(), "fan_label": (1 - lab.nunique() / lab.size()),
                        "fan_rate": np.log1p((h.t >= T - 90 * DAY).groupby(h.fan_id).sum())})
    return out.astype(np.float32)


def with_fan(F: pd.DataFrame, fan: pd.DataFrame) -> pd.DataFrame:
    """A table with the fan's taste on every row, and the row set against it: `pop_gap` the album's log buyers minus the
    fan's usual, `age_gap` its age in days minus the age at which the fan usually buys."""
    out = F.join(fan, on="fan")
    out["pop_gap"] = (out["pop"] - out.fan_pop).astype(np.float32)
    out["age_gap"] = (out.age_days - out.fan_age).astype(np.float32)
    return out


def hits(F: pd.DataFrame, score, k: int = 100, only=None) -> float:
    """A tuning yardstick on a labelled table: the bought candidates in a fan's top `k` by a score, averaged over the
    table's fans. Recall's denominator (a fan's purchases, most of them outside the candidates) does not change with the
    order, so settings rank the same by this. `only`: a row mask, to count one kind of purchase (the little-bought)."""
    y = (F.y.to_numpy() > 0) & (np.ones(len(F), bool) if only is None else np.asarray(only))
    G = pd.DataFrame({"fan": F.fan.to_numpy(), "s": np.asarray(score, float), "y": y}).sort_values(["fan", "s"], ascending=[True, False], kind="stable")
    return float(G.groupby("fan", sort=False).head(k).groupby("fan").y.sum().reindex(pd.unique(F.fan), fill_value=0).mean())


def better_everywhere(a: list, b: list) -> bool:
    """Is a setting ahead of another at every cutoff it was tuned on? `a`, `b`: one yardstick value a cutoff. The bar a
    single change has to clear to be kept: a mean can be one cutoff's luck."""
    return len(a) == len(b) and all(x > y for x, y in zip(a, b))


def ranked(F: pd.DataFrame, score, k: int = 300) -> dict:
    """{fan: albums, best first, the top k} of a score over a table's candidates."""
    G = F.assign(s=np.asarray(score, float)).sort_values(["fan", "s"], ascending=[True, False], kind="stable")
    return {int(f): x.album.to_numpy()[:k] for f, x in G.groupby("fan", sort=False)}


def bag(scores: list) -> np.ndarray:
    """Several fits' scores for the same rows, averaged a row (stage B's bag5)."""
    return np.mean([np.asarray(s, float) for s in scores], axis=0)


def keep(path: str, job: dict, result: dict) -> None:
    """A finished fit's result beside its lists, with the job it answers: what a restarted run reads before fitting again."""
    import json, os
    with open(path + ".part", "w") as f: json.dump({"job": job, "result": result}, f)
    os.replace(path + ".part", path)


def _held_at(folder: str, job: dict) -> str:
    import hashlib, json, os
    return os.path.join(folder, hashlib.sha256(json.dumps(job, sort_keys=True).encode()).hexdigest()[:20] + ".json")


def hold(folder: str, job: dict, result: dict) -> None:
    """A tried setting's result, by the whole of its job: what a pass that starts again reads instead of fitting it again."""
    import os
    os.makedirs(folder, exist_ok=True); keep(_held_at(folder, job), job, result)


def held(folder: str, job: dict):
    """The result held for exactly this job, or None."""
    import json
    try:
        with open(_held_at(folder, job)) as f: was = json.load(f)
        return was["result"] if was["job"] == job else None
    except (OSError, ValueError, KeyError):
        return None


def started(folder: str, most: int):
    """Counts one more start of the pass that works in `folder` and returns the count, or None when it would pass `most`: Modal
    starts a function again when it takes its container back and names no limit to it, and a pass that starts from
    nothing each time is paid for each time (R5b, 2026-12-03: twice, a third queued, $25 over its budget)."""
    import os
    p = os.path.join(folder, "starts")
    try:
        with open(p) as f: n = int(f.read() or 0)
    except (OSError, ValueError): n = 0
    if n >= most: return None
    os.makedirs(folder, exist_ok=True)
    with open(p, "w") as f: f.write(str(n + 1))
    return n + 1


def ended(folder: str) -> None:
    """The pass ended, whole or not: its count goes, so the next one by that name is its own."""
    import os
    try: os.remove(os.path.join(folder, "starts"))
    except OSError: pass


def kept(path: str, job: dict):
    """The result kept for this job, or None: the same release, cutoffs, seed, validation half and configuration."""
    import json
    same = lambda j: {k: j.get(k) for k in ("name", "arm", "release", "cutoffs", "seed", "config")} | {"val_kind": j.get("val_kind", "val")}
    try:
        with open(path) as f: was = json.load(f)
        return was["result"] if same(was["job"]) == same(job) else None
    except (OSError, ValueError, KeyError):
        return None
