"""Round 2's context builders (prereg-addendum-2.md) as plain arrays: no torch, no Modal; tested by test_round2.py.

Vectors are unit rows (a row of zeros is "no vector"); a builder returns its vectors with an `ok` mask or only the cases that have one.
"""
from __future__ import annotations
import numpy as np, pandas as pd

LOCKED = 80          # fans whose hash is 80 or more are the locked bucket (recs.bucket: train < 60 <= val < 80 <= locked)


def guard(lo: int, hi: int, open_locked: bool) -> None:
    """No case is built for a hash of 80 or more without the explicit flag."""
    if hi > LOCKED and not open_locked: raise PermissionError(f"hash {lo}-{hi - 1} is the locked bucket: --open-locked")


def unit(x) -> tuple:
    x = np.asarray(x, np.float64); n = np.linalg.norm(x, axis=1, keepdims=True); ok = n[:, 0] > 1e-9
    return np.where(ok[:, None], x / np.maximum(n, 1e-12), 0).astype(np.float32), ok


def group_sums(X, idx, grp, n, w=None, chunk=1_000_000) -> np.ndarray:
    """out[g] = the sum of w[j] X[idx[j]] over the j with grp[j] == g, float64. One pass over sorted groups: no Python loop a row."""
    out = np.zeros((n, X.shape[1]), np.float64); grp, idx = np.asarray(grp), np.asarray(idx)
    o = np.argsort(grp, kind="stable"); grp, idx = grp[o], idx[o]; w = None if w is None else np.asarray(w, np.float64)[o]
    for a in range(0, len(grp), chunk):
        g = grp[a:a + chunk]; x = X[idx[a:a + chunk]].astype(np.float64)
        if w is not None: x *= w[a:a + chunk, None]
        s = np.r_[0, np.flatnonzero(np.diff(g)) + 1]
        out[g[s]] += np.add.reduceat(x, s, axis=0)       # a group cut by the chunk is added twice, to distinct calls
    return out


def last_mean(owner, t, rows, V, n, k=20) -> tuple:
    """`last20`: each owner's mean vector of their k newest holdings that have a vector; (unit vectors [n, d], ok)."""
    has = np.abs(V).sum(1) > 0; keep = has[rows]; owner, t, rows = owner[keep], t[keep], rows[keep]
    o = np.lexsort((rows, -t, owner)); owner, rows = owner[o], rows[o]
    first = np.r_[0, np.flatnonzero(np.diff(owner)) + 1]; rank = np.arange(len(owner)) - np.repeat(first, np.diff(np.r_[first, len(owner)]))
    return unit(group_sums(V, rows[rank < k], owner[rank < k], n))


def nearest_mean(cf, cvec, ptr, item, V, k=10, skip=None, chunk=2_000_000) -> tuple:
    """`near10`: per case, the mean vector of the k holdings of its fan nearest `cvec` (the case album's vector), never the row
    `skip` (the case album). The holdings of fan f are item[ptr[f]:ptr[f + 1]]. Cases go in chunks of about `chunk` (case, holding) pairs."""
    n = len(cf); cnt = ptr[cf + 1] - ptr[cf]; ends = np.cumsum(cnt); out = np.zeros((n, V.shape[1]), np.float64); a = 0
    while a < n:
        b = max(int(np.searchsorted(ends, (ends[a - 1] if a else 0) + chunk, side="right")), a + 1); b = min(b, n)
        c = cnt[a:b]; tot = int(c.sum())
        if tot:
            start = np.cumsum(c) - c; rep = np.repeat(np.arange(b - a), c)
            it = item[ptr[cf[a:b]][rep] + np.arange(tot) - start[rep]]
            sim = np.einsum("ij,ij->i", V[it], cvec[a:b][rep])
            if skip is not None: sim = np.where(it == skip[a:b][rep], -np.inf, sim)
            o = np.lexsort((it, -sim, rep)); rep, it, sim = rep[o], it[o], sim[o]
            take = (np.arange(tot) - start[rep] < k) & np.isfinite(sim)
            out[a:b] = group_sums(V, it[take], rep[take], b - a)
        a = b
    return unit(out)


def loo_sum(g, key, p, U, cg, ck) -> tuple:
    """Per case: the sum of U[p] over the members of its group `cg`, without the member whose key is the case's own `ck`,
    and how many are left. Members are (group, key) once each; p < 0 is a member with no vector, left out."""
    ok = p >= 0; g, key, p = g[ok], key[ok], p[ok]; cg = np.asarray(cg); n = len(cg)
    if not len(g): return np.zeros((n, U.shape[1])), np.zeros(n, np.int64)
    mem = pd.MultiIndex.from_arrays([g, key]); assert mem.is_unique, "a member twice"
    ug, gi = np.unique(g, return_inverse=True); S = group_sums(U, p, gi, len(ug)); N = np.bincount(gi, minlength=len(ug))
    at = np.searchsorted(ug, cg).clip(max=len(ug) - 1); has = ug[at] == cg
    s = np.where(has[:, None], S[at], 0.0); c = np.where(has, N[at], 0).astype(np.int64)
    own = mem.get_indexer(pd.MultiIndex.from_arrays([cg, ck])); hit = own >= 0
    s[hit] -= U[p[own[hit]]]; c[hit] -= 1
    return s, c


def leave_album_out(S, grp, row, V, w=None) -> tuple:
    """The scene's mean vector without the case album: the scene's sum `S[grp]` less the album's own vector (times its weight
    `w[row]` when the scene is weighted); an album with no row (0) was never in the sum. (unit vectors, ok)"""
    sub = V[row].astype(np.float64) * (row > 0)[:, None]
    if w is not None: sub = sub * np.asarray(w, np.float64)[row][:, None]
    return unit(S[grp] - sub)


def cap_sample(grp, key, cap, seed=0) -> np.ndarray:
    """A mask keeping at most `cap` of each group's rows, drawn by a fixed seed on the rows in (group, key) order."""
    grp, key = np.asarray(grp), np.asarray(key); o = np.lexsort((key, grp)); g = grp[o]
    r = np.random.default_rng(seed).random(len(g)); o2 = np.lexsort((r, g))      # by group, then by the draw
    first = np.r_[0, np.flatnonzero(np.diff(g[o2])) + 1]; rank = np.arange(len(g)) - np.repeat(first, np.diff(np.r_[first, len(g)]))
    keep = np.zeros(len(g), bool); keep[o2[rank < cap]] = True
    out = np.zeros(len(g), bool); out[o] = keep
    return out


def pair(defs: dict) -> tuple:
    """{definition: (case ids, vectors)} -> the sorted ids every definition has, and each definition's vectors on them: one set of cases for all."""
    common = None
    for ids, _ in defs.values():
        assert len(np.unique(ids)) == len(ids)
        common = np.sort(ids) if common is None else np.intersect1d(common, ids)
    out = {}
    for d, (ids, vec) in defs.items():
        o = np.argsort(ids); out[d] = vec[o[np.searchsorted(ids[o], common)]]
    return common, out


def mean_album_score(S, n, A, k, c, floor, chunk=1_000_000) -> np.ndarray:
    """`mean_album`: cosine of (the track's buyers' sum + k times the album buyers' mean) with the context; nan under the floor of buyers."""
    out = np.full(len(n), np.nan)
    for a in range(0, len(n), chunk):
        s = S[a:a + chunk] + k * A[a:a + chunk]; m = np.linalg.norm(s, axis=1)
        out[a:a + chunk] = np.where(m > 0, np.einsum("ij,ij->i", s, c[a:a + chunk]) / np.maximum(m, 1e-12), 0.0)
    return np.where(np.asarray(n) >= floor, out, np.nan)


def count_mean(pairs: pd.DataFrame, b: float, k: float, floor: int) -> pd.DataFrame:
    """`count_mean` (prereg-addendum-3.md): n exp(b d), n the track's buyers, d = sum over them of (z - the mean z of all the album's
    track buyers in the case, tracks under the floor included) / (n + k). `pairs`: case, track, z, one row a buyer. A track under the floor has no score."""
    m = pairs.groupby("case", sort=False).z.transform("mean")
    g = pairs.assign(d=pairs.z.to_numpy() - m.to_numpy()).groupby(["case", "track"], sort=False).d.agg(["sum", "size"])
    g = g[g["size"] >= floor]
    return (g["size"] * np.exp(b * g["sum"] / (g["size"] + k))).rename("score").reset_index()
