"""A Python port of the shipped 012 learned ranker (src/recommend/learned.ts), on evalkit's as-of graph.

    m = Port012(W, G, train_fans=True)        # builds the training rows once (train-bucket fans + the person, before G.T)
    m.fit(l2=0.01, steps=120)                 # the shipped hyperparameters; the grid varies l2 and steps
    S = m.scores(cases)                       # evalkit scores: the pool ranked by the learned weights, the rest 0

Same as shipped: the 3-step walk from the history (weights, the case's own row skipped, history zeroed for albums),
9 features (6 for labels), the pool (reached entities, plus the albums of the history's bands and of the 100 bands
with the most walk mass, 30 a band), top rows by the prior sum, training targets added, standardised features, full-batch
Adam on the softmax loss pulled toward the prior, each fan's newest fifth predicted from the rest, the person weighted
to a fifth of the training mass. Scoring pools: 1,000 for fans, 3,000 for the person (as served).

Changed, because the shipped version leaks under the evidence standard:
- popularity is the in-sample fan count before T (shipped: Bandcamp's current supporter totals);
- a fan's order is by dated edge time, buyer-list memberships included now they carry mod_date (shipped: page order,
  undated memberships never targets);
- the social term uses only the person's own dated follows (shipped: also other fans' undated follow lists);
- training fans are the train bucket only (shipped: a fixed 80% hash).
"""
from __future__ import annotations
import math
import numpy as np
import scipy.sparse as sp

DAY = 86_400_000
MAX_TRAIN, MIN_PAGE = 1500, {"album": 8, "label": 4}
TARGET_SHARE, MAX_TARGETS = 0.2, 10
TRAIN_CANDIDATES, SCORE_CANDIDATES, SERVE_CANDIDATES = 400, 1000, 3000
PER_BAND, NEIGHBOUR_BANDS = 30, 100
PERSON_SHARE, PERSON_WINDOW = 0.2, 90 * DAY
RATE = 0.05
FEATURES = {"album": ["walk", "pop", "social", "ownBand", "nbBand", "ownLabel", "nbLabel", "ownGenre", "nbGenre"],
            "label": ["walk", "pop", "social", "own", "ownGenre", "nbGenre"]}
PRIOR = {"walk": 1, "pop": -0.2, "social": 0.3, "own": 0.5, "ownBand": 0.5, "nbBand": 0.5, "ownLabel": 0.3, "nbLabel": 0.3, "ownGenre": 0.2, "nbGenre": 0.2}


def _codes(values, unknown):
    out = np.zeros(len(values), np.int64)
    idx = {}
    for i, v in enumerate(values):
        if unknown(v):
            continue
        out[i] = idx.setdefault(v, len(idx) + 1)
    return out, len(idx) + 1


class Port012:
    def __init__(self, W, G, person_follows: dict | None = None):
        from lib.evalkit import bucket
        assert G.unit in ("album", "label"), "012 ranks albums and labels"
        self.W, self.G, self.kind = W, G, G.unit
        self.names = FEATURES[self.kind]
        self.d = len(self.names)
        self.w0 = np.array([PRIOR[n] for n in self.names])
        a = G.attrs
        self.band, self.nb = _codes(a["band"].values, lambda v: not v or v.startswith("b?"))
        # a label falling back to its band is unknown to 012
        self.label, self.nl = _codes(a["label"].values, lambda v: not v or not v.startswith("l") or v == "lNone")
        self.genre, self.ng = _codes(a["genre"].values, lambda v: not v)
        self.pop = np.maximum(G.pop, 1)
        self.X, self.XT = G.X.tocsr(), G.X.T.tocsr()
        self.deg = np.asarray(G.X.sum(0)).ravel()
        self.fdeg = np.asarray(G.X.sum(1)).ravel()
        self.by_band = {}
        if self.kind == "album":
            for e in np.argsort(self.band, kind="stable"):
                if self.band[e]:
                    self.by_band.setdefault(self.band[e], []).append(e)
        # social: the person's dated follows before T, as rows of G
        self.followed = np.zeros(G.X.shape[0])
        for f, at in (person_follows or {}).items():
            if f in G.fan_index and 0 < at < G.T:
                self.followed[G.fan_index[f]] = 1
        self.social_ent = np.log1p(np.asarray(self.XT @ self.followed).ravel())
        # training cases: train-bucket fans' newest fifth before T, by edge time; then the person
        Tm = G.Tm.tocsr()
        cases = []
        order = sorted((f for f in range(len(G.fans)) if bucket(G.fans[f]) == "train"), key=lambda f: (hash((G.fans[f] * 2654435761) & 0xffffffff), f))
        for f in order:
            idx, t = Tm[f].indices, Tm[f].data
            if len(idx) < MIN_PAGE[self.kind]:
                continue
            page = idx[np.argsort(-t, kind="stable")]
            k = min(MAX_TARGETS, math.ceil(TARGET_SHARE * len(page)))
            cases.append((f, list(page[k:]), None, list(page[:k]), 1.0))
            if len(cases) >= MAX_TRAIN:
                break
        to_ent = G.ent_index
        from lib.evalkit import unit_of
        to = unit_of(W, G.unit)
        first = {}
        for key, at in W.owned.items():
            e = to_ent.get(to(key))
            if e is not None and at < G.T:
                first[e] = min(first.get(e, at), at)
        tg = [e for e, at in first.items() if at >= G.T - PERSON_WINDOW]
        hist = [e for e, at in first.items() if at < G.T - PERSON_WINDOW]
        if len(tg) >= 3 and len(hist) >= 3:
            cases.append((-1, hist, [1.0] * len(hist), tg, (PERSON_SHARE / (1 - PERSON_SHARE)) * max(1, len(cases))))
        self.train_rows = [(self._rows(f, h, w, TRAIN_CANDIDATES, tgt, None), tgt, wt) for f, h, w, tgt, wt in cases]

    def _walk(self, self_row, hist, weights):
        w = np.ones(len(hist)) if weights is None else np.asarray(weights, float)
        total = w.sum()
        if total <= 0 or not len(hist):
            return np.zeros(len(self.G.ents))
        hist = np.asarray(hist)
        others = self.deg[hist] - (1 if self_row >= 0 else 0)
        m = np.where(others > 0, w / (total * np.maximum(others, 1)), 0)
        acc = np.asarray(self.XT[hist].T @ m).ravel()
        if self_row >= 0:
            acc[self_row] = 0
        step = np.where(self.fdeg > 0, acc / np.maximum(self.fdeg, 1), 0)
        p3 = np.asarray(self.X.T @ step).ravel()
        if self.kind == "album":
            p3[hist] = 0
        return p3

    def _rows(self, self_row, hist, weights, size, extra, exclude):
        p3 = self._walk(self_row, hist, weights)
        hist = np.asarray(hist, np.int64)
        def cnt(attr, n):
            return np.bincount(attr[hist], minlength=n) * (np.arange(n) > 0)
        def mass(attr, n):
            return np.bincount(attr, weights=p3, minlength=n) * (np.arange(n) > 0)
        pool = set(np.flatnonzero(p3 > 0).tolist())
        if self.kind == "album":
            ob = cnt(self.band, self.nb)
            nbm = mass(self.band, self.nb)
            bands = set(np.flatnonzero(ob).tolist())
            top = np.lexsort((np.arange(self.nb), -nbm))
            bands |= {b for b in top[:NEIGHBOUR_BANDS].tolist() if nbm[b] > 0}
            for b in bands:
                pool.update(self.by_band.get(b, [])[:PER_BAND])
            pool -= set(hist.tolist())
        else:
            pool |= set(hist.tolist())
        if exclude:
            pool -= exclude
        E = np.array(sorted(pool), np.int64)
        hl = max(len(hist), 1)
        lg = lambda m, v, scale: np.where(v > 0, np.log1p(scale * m[v]), 0)
        walkF = np.log1p(1e4 * p3[E]); popF = np.log(self.pop[E]); soc = self.social_ent[E] if self_row < 0 else np.zeros(len(E))
        og, ng_ = cnt(self.genre, self.ng), mass(self.genre, self.ng)
        if self.kind == "album":
            ol, nl = cnt(self.label, self.nl), mass(self.label, self.nl)
            R = np.stack([walkF, popF, soc, lg(ob, self.band[E], 1), lg(nbm, self.band[E], 1e3), lg(ol, self.label[E], 1), lg(nl, self.label[E], 1e3),
                          np.where(self.genre[E] > 0, og[self.genre[E]] / hl, 0), lg(ng_, self.genre[E], 1e3)], 1)
        else:
            own = np.isin(E, hist).astype(float)
            R = np.stack([walkF, popF, soc, own, np.where(self.genre[E] > 0, og[self.genre[E]] / hl, 0), lg(ng_, self.genre[E], 1e3)], 1)
        prior = R.sum(1) - R[:, 1]
        keep = np.lexsort((E, -prior))[:size]
        E2, R2 = E[keep], R[keep]
        have = set(E2.tolist())
        add = [e for e in extra if e not in have]
        if add:
            # extra rows (training targets the sources missed): features computed the same way
            sub = self._rows_for(add, p3, hist, ob if self.kind == "album" else None, nbm if self.kind == "album" else None, self_row)
            E2, R2 = np.concatenate([E2, np.array(add)]), np.vstack([R2, sub])
        return E2, R2

    def _rows_for(self, E, p3, hist, ob, nbm, self_row):
        E = np.asarray(E, np.int64)
        hl = max(len(hist), 1)
        cnt = lambda attr, n: np.bincount(attr[hist], minlength=n) * (np.arange(n) > 0)
        mass = lambda attr, n: np.bincount(attr, weights=p3, minlength=n) * (np.arange(n) > 0)
        lg = lambda m, v, scale: np.where(v > 0, np.log1p(scale * m[v]), 0)
        og, ng_ = cnt(self.genre, self.ng), mass(self.genre, self.ng)
        walkF = np.log1p(1e4 * p3[E]); popF = np.log(self.pop[E]); soc = self.social_ent[E] if self_row < 0 else np.zeros(len(E))
        if self.kind == "album":
            ol, nl = cnt(self.label, self.nl), mass(self.label, self.nl)
            return np.stack([walkF, popF, soc, lg(ob, self.band[E], 1), lg(nbm, self.band[E], 1e3), lg(ol, self.label[E], 1), lg(nl, self.label[E], 1e3),
                             np.where(self.genre[E] > 0, og[self.genre[E]] / hl, 0), lg(ng_, self.genre[E], 1e3)], 1)
        return np.stack([walkF, popF, soc, np.isin(E, hist).astype(float), np.where(self.genre[E] > 0, og[self.genre[E]] / hl, 0), lg(ng_, self.genre[E], 1e3)], 1)

    def fit(self, l2: float = 0.01, steps: int = 120):
        rows = [(R, np.flatnonzero(np.isin(E, tgt)), wt) for (E, R), tgt, wt in self.train_rows]
        rows = [r for r in rows if len(r[0]) and len(r[1])]
        if not rows:
            self.w, self.mu, self.sd = self.w0.copy(), np.zeros(self.d), np.ones(self.d)
            return self
        allR = np.vstack([r[0] for r in rows])
        self.mu = allR.mean(0)
        sd = allR.std(0, ddof=1) if len(allR) > 1 else np.ones(self.d)
        self.sd = np.where(sd > 0, sd, 1)
        n, m = len(rows), max(len(r[0]) for r in rows)
        Z = np.zeros((n, m, self.d)); mask = np.zeros((n, m), bool); P = np.zeros((n, m))
        kw = np.array([r[2] for r in rows]); kw = kw / kw.sum()
        for i, (R, pos, _) in enumerate(rows):
            Z[i, :len(R)] = (R - self.mu) / self.sd; mask[i, :len(R)] = True; P[i, pos] = 1 / len(pos)
        w = self.w0.copy(); m1 = np.zeros(self.d); m2 = np.zeros(self.d)
        for step in range(1, steps + 1):
            s = np.where(mask, Z @ w, -np.inf)
            mx = s.max(1, keepdims=True)
            p = np.exp(s - mx); p /= p.sum(1, keepdims=True)
            grad = 2 * l2 * (w - self.w0) + np.einsum("n,nm,nmd->d", kw, p - P, Z)
            m1 = 0.9 * m1 + 0.1 * grad; m2 = 0.999 * m2 + 0.001 * grad ** 2
            w = w - RATE * (m1 / (1 - 0.9 ** step)) / (np.sqrt(m2 / (1 - 0.999 ** step)) + 1e-8)
        self.w = w
        return self

    def scores(self, cases, pools: dict | None = None):
        """evalkit scores for cases; pools caches the candidate rows between fits (they do not depend on the weights)."""
        out = np.zeros((len(cases), len(self.G.ents)), np.float32)
        for i, c in enumerate(cases):
            key = (c.fan, c.origin)
            if pools is None or key not in pools:
                hist = [self.G.ent_index[e] for e in c.history if e in self.G.ent_index]
                size = SERVE_CANDIDATES if c.self_row < 0 else SCORE_CANDIDATES
                excl = set(hist) if self.kind == "album" and c.self_row < 0 else None
                if c.self_row >= 0 and self.G.excluded:
                    # r1-structure fix: in the fan task the person's entities are never candidates (G.excluded); left in,
                    # they took 28% of the 1,000 cut and were then dropped by evalkit, shrinking the port's reach
                    excl = set(self.G.excluded)
                r = self._rows(c.self_row, hist, None, size, [], excl)
                if pools is not None:
                    pools[key] = r
            else:
                r = pools[key]
            E, R = r
            v = ((R - self.mu) / self.sd) @ self.w
            out[i, E] = v - v.min() + 1e-6 if len(v) else 0
        return out
