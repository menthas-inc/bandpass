"""Round 3's pure parts (prereg-addendum-4.md and -5.md): the radio's own tracks, their nearness to a candidate, and the score. No torch, no Modal;
tested by test_radio_tracks.py."""
from __future__ import annotations
import hashlib
import numpy as np, pandas as pd

READ_LO, LOCKED = 70, 80      # 70-79 is read once, behind --read; 80-99 is spent by round 2 and is never built here


def guard(lo: int, hi: int, read: bool) -> None:
    if hi > LOCKED: raise PermissionError(f"hash {lo}-{hi - 1}: 80-99 is never built in round 3")
    if hi > READ_LO and not read: raise PermissionError(f"hash {lo}-{hi - 1} reaches 70-79: --read")


def rstar_tracks(ec: pd.DataFrame, floor: int) -> pd.DataFrame:
    """`ec`: album, track, n (single-track buyers before T). One row an album: its most bought track with `floor` buyers or more (ties: the lower id); an album with none is not there."""
    ec = ec[ec.n >= floor].sort_values(["album", "n", "track"], ascending=[True, False, True], kind="stable")
    return ec.drop_duplicates("album")


def radio_valid(rk, rc, bought) -> np.ndarray:
    """[cases, radio columns]: a column is out for a case when it is the case album's own place in the radio's list (`rc`: its
    position, or -1 when it is not in the list), and where `bought` = (row, column) says the case's fan bought that track."""
    valid = np.asarray(rk)[None, :] != np.asarray(rc)[:, None]
    rows, cols = bought; valid[np.asarray(rows, int), np.asarray(cols, int)] = False
    return valid


def nearness(cand, R, valid, k: int = 10) -> tuple:
    """Per candidate: `near`, the mean cosine to its k nearest valid radio tracks, and `centre`, the cosine to the mean of the valid ones. All unit rows; nan with none valid."""
    sims = np.asarray(cand, np.float32) @ np.asarray(R, np.float32).T; r = sims.shape[1]
    if not r: return np.full(len(cand), np.nan), np.full(len(cand), np.nan)
    kk = min(k, r); top = np.partition(np.where(valid, sims, -np.inf), r - kk, axis=1)[:, r - kk:]; ok = np.isfinite(top)
    cnt = ok.sum(1); near = np.where(cnt > 0, np.where(ok, top, 0).sum(1) / np.maximum(cnt, 1), np.nan)
    s = valid.astype(np.float32) @ np.asarray(R, np.float32); m = np.linalg.norm(s, axis=1)
    centre = np.where(m > 1e-9, np.einsum("ij,ij->i", np.asarray(cand, np.float32), s) / np.maximum(m, 1e-9), np.nan)
    return near, centre


def radio_score(d: pd.DataFrame, b: float, k: float, floor: int) -> pd.DataFrame:
    """n exp(b s n / (n + k)); s = the nearness less its buyer-weighted mean over the case's tracks, over the standard deviation of s over all `d`'s rows.
    `d`: case, track, n, near (nan: no radio, s = 0 and the score is n). A track under the floor has no score; b = 0 is the count."""
    ok = d.near.notna().to_numpy(); w = np.where(ok, d.n.to_numpy(float), 0.0); near = d.near.fillna(0).to_numpy(float)
    g = pd.DataFrame({"case": d.case.to_numpy(), "wn": w * near, "w": w}).groupby("case").transform("sum")
    s = np.where(ok & (g.w.to_numpy() > 0), near - g.wn.to_numpy() / np.maximum(g.w.to_numpy(), 1e-12), 0.0)
    sd = s[ok].std() if ok.any() else 0.0; s = s / sd if sd > 0 else s * 0
    n = d.n.to_numpy(float)
    return d.assign(score=n * np.exp(b * s * n / (n + k)))[d.n.to_numpy() >= floor][["case", "track", "score"]]


def split_a(fans, salt: str) -> np.ndarray:
    """Which fans are in half A of the buyers: a salted hash of the fan, its own (not the h of 60-69 etc.)."""
    return np.array([int(hashlib.md5(f"{salt}{f}".encode()).hexdigest(), 16) % 2 == 0 for f in fans], bool)


def counted(picks: dict, nb: pd.Series) -> pd.Series:
    """Each case (a radio's album) counts only where EVERY arm's picked track has a buyer in half B (`nb`: B buyers with a vector, by track)."""
    ok = None
    for p in picks.values():
        o = pd.Series(nb.reindex(p.to_numpy()).fillna(0).to_numpy() >= 1, index=p.index)
        ok = o if ok is None else ok & o.reindex(ok.index)
    return ok


def _sums(W, grp, n):
    return pd.DataFrame(np.asarray(W, np.float64)).groupby(np.asarray(grp)).sum().reindex(range(n), fill_value=0.0).to_numpy()


def radio_consistency(W, grp, n: int, min_albums: int = 3) -> np.ndarray:
    """Per radio, the mean dot product over all pairs of its albums' picked tracks: W their vectors (unit: the mean cosine; plain means of
    unit vectors: the mean cosine between one buyer of each, addendum 6), grp the radio of each; nan under `min_albums`."""
    S = _sums(W, grp, n); m = np.bincount(grp, minlength=n).astype(float); own = np.bincount(grp, weights=(np.asarray(W, np.float64) ** 2).sum(1), minlength=n)
    return np.where(m >= min_albums, ((S ** 2).sum(1) - own) / np.maximum(m * (m - 1), 1), np.nan)


def mixed_part(W, grp, n: int, mixed, min_albums: int = 3) -> np.ndarray:
    """Per radio, the mean over its mixed albums of the cosine of the album's track to the radio's other tracks; nan with no mixed album."""
    W = np.asarray(W, np.float64); grp = np.asarray(grp); S = _sums(W, grp, n); m = np.bincount(grp, minlength=n).astype(float)
    c = np.einsum("ij,ij->i", W, S[grp] - W) / np.maximum(m[grp] - 1, 1); keep = np.asarray(mixed, bool) & (m[grp] >= min_albums)
    t = np.bincount(grp[keep], weights=c[keep], minlength=n); k = np.bincount(grp[keep], minlength=n)
    return np.where(k > 0, t / np.maximum(k, 1), np.nan)
