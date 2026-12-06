"""Summaries of the atlas's nodes for naming (2026-12-05): a node holds every album below it. Its artists ranked by
buyers, its most bought albums, its tags as the share of its tagged albums and times over the whole atlas's rate, and
its places (location tags) by share. `parent` is the two-stage tree: sub-leaves 0..F-1 first."""
from __future__ import annotations
import numpy as np
import scipy.sparse as sp


def under(parent, F: int) -> sp.csr_matrix:
    """Nodes x sub-leaves: 1 where the sub-leaf is the node or below it."""
    parent = np.asarray(parent); rows, cols = [], []
    for f in range(F):
        n = f
        while n >= 0: rows.append(n); cols.append(f); n = int(parent[n])
    return sp.csr_matrix((np.ones(len(rows), np.int8), (rows, cols)), shape=(len(parent), F))


def summarise(M, fine, buyers, artist, title, tags, top=10, albums=None, nodes=None, min_share=0.03) -> dict:
    """`tags`: (album row, tag, is a place) triples. Returns node -> summary, for `nodes` (default every node)."""
    fine = np.asarray(fine); buyers = np.asarray(buyers, np.float64); F = M.shape[1]; albums = albums or top
    ok = np.flatnonzero(fine >= 0)
    count = M @ np.bincount(fine[ok], minlength=F)
    names, code = np.unique(np.asarray(artist, dtype=object)[ok].astype(str), return_inverse=True)
    AB = M @ sp.csr_matrix((buyers[ok], (fine[ok], code)), shape=(F, len(names)))
    best = {}                                       # each sub-leaf's most bought albums, to merge upward
    order = ok[np.lexsort((-buyers[ok], fine[ok]))]
    for f, rows in zip(*_groups(fine[order], order)): best[f] = rows[:albums]
    tg = [(r, t, p) for r, t, p in tags if 0 <= r < len(fine) and fine[r] >= 0]
    tnames, tcode = np.unique([t for _, t, _ in tg], return_inverse=True)
    place = np.zeros(len(tnames), bool); place[tcode[[i for i, (_, _, p) in enumerate(tg) if p]]] = True
    rows_ = np.array([r for r, _, _ in tg]); T = sp.csr_matrix((np.ones(len(tg)), (rows_, tcode)), shape=(len(fine), len(tnames)))
    T.data = np.minimum(T.data, 1)                  # an album counts once a tag
    tagged_album = np.asarray(T.sum(1)).ravel() > 0
    by_fine = sp.csr_matrix((np.ones(len(fine)), (np.where(fine >= 0, fine, 0), np.arange(len(fine)))), shape=(F, len(fine)))
    by_fine = by_fine.multiply((fine >= 0)[None, :]).tocsr()
    NT = M @ (by_fine @ T); ntag = M @ (by_fine @ tagged_album.astype(float))
    base = np.asarray(T.sum(0)).ravel() / max(tagged_album.sum(), 1)
    out = {}
    for n in (range(M.shape[0]) if nodes is None else nodes):
        a = AB[n].toarray().ravel(); top_a = np.argsort(-a, kind="stable")[:top]
        subs = M[n].indices
        cand = np.concatenate([best.get(int(f), np.zeros(0, int)) for f in subs]) if len(subs) else np.zeros(0, int)
        cand = cand[np.argsort(-buyers[cand], kind="stable")][:albums]
        share = NT[n].toarray().ravel() / max(ntag[n], 1)
        keep = np.flatnonzero(share >= min_share)
        tag = sorted((i for i in keep if not place[i]), key=lambda i: -share[i] / base[i])[:8]
        loc = sorted((i for i in keep if place[i]), key=lambda i: -share[i])[:3]
        out[int(n)] = {"albums": int(count[n]), "artists": [str(names[i]) for i in top_a if a[i] > 0],
                       "top": [f"{artist[r]} - {title[r]}" for r in cand],
                       "tags": {str(tnames[i]): [round(float(share[i]), 2), round(float(share[i] / base[i]), 1)] for i in tag},
                       "places": {str(tnames[i]): round(float(share[i]), 2) for i in loc}}
    return out


def _groups(keys, values):
    if not len(keys): return [], []
    cut = np.flatnonzero(np.diff(keys)) + 1
    return [int(k[0]) for k in np.split(keys, cut)], np.split(values, cut)
