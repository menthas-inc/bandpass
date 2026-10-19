"""RP3* (r3-density's train-tuned RP3beta: alpha 0.5, beta 0.25, dg.rp3's form) and R@100 on a bench Split. 0 calls."""
import numpy as np, pandas as pd, scipy.sparse as sp


def rp3_recall(s, alpha=0.5, beta=0.25, k=100, chunk=64, mask=None, query="row"):
    """Per-case R@100 over s.cases (rows with row < 0 or not evaluable score 0). History and the person's entities are
    never ranked; a score <= 0 is unranked. mask: bool over s.cases rows to score (others nan).
    query="history": the case's history entities in the graph are the query (TC: a fan the strict ego graph does not
    admit has no row but is still a case, as in the harness's carts.cases_at); "row": the fan's own graph row."""
    X, fans, ents = s.matrix()
    eidx = pd.Index(ents)
    deg = np.asarray(X.sum(0)).ravel()
    fdeg = np.asarray(X.sum(1)).ravel()
    Pui = (sp.diags(np.where(fdeg > 0, 1 / np.maximum(fdeg, 1) ** alpha, 0)) @ X).tocsr()
    XT = X.T.tocsr()
    d = deg - 1
    w = np.where(d > 0, 1 / np.maximum(d, 1) ** alpha, 0)
    excl = eidx.get_indexer(list(s.excluded)); excl = excl[excl >= 0]
    C = s.cases.reset_index(drop=True)
    ok = ((C.row.values >= 0) | (query == "history")) & (C.evaluable.values if "evaluable" in C else True)
    if query == "history":
        hi = [eidx.get_indexer(h) for h in C.history]; hi = [h[h >= 0] for h in hi]
        Q = sp.csr_matrix((np.ones(sum(map(len, hi)), np.float32), (np.repeat(np.arange(len(C)), list(map(len, hi))), np.concatenate(hi))),
                          shape=(len(C), X.shape[1]))
    if mask is not None:
        ok &= mask
    out = np.full(len(C), np.nan); out[~ok & (mask if mask is not None else True)] = 0.0
    idx = np.flatnonzero(ok)
    for a in range(0, len(idx), chunk):
        ii = idx[a:a + chunk]; rows = C.row.values[ii]
        H = Q[ii] if query == "history" else X[rows]; hs = np.asarray(H.sum(1)).ravel()
        S1 = (sp.diags(1 / np.maximum(hs, 1)) @ H @ sp.diags(w) @ XT).toarray()
        own = rows >= 0
        S1[np.flatnonzero(own), rows[own]] = 0
        S = np.asarray((Pui.T @ S1.T).T) / np.maximum(deg, 1) ** beta
        for j, i in enumerate(ii):
            sc = S[j]
            sc[H[j].indices] = -np.inf
            sc[excl] = -np.inf
            top = np.argpartition(-sc, k)[:k]
            top = top[sc[top] > 0]
            t = eidx.get_indexer(C.targets[i])
            out[i] = np.isin(t[t >= 0], top).sum() / len(C.targets[i])
    return out


def boot(v, B=2000, seed=0):
    v = np.asarray(v, float); v = v[~np.isnan(v)]; rng = np.random.default_rng(seed)
    bs = v[rng.integers(0, len(v), (B, len(v)))].mean(1)
    return float(v.mean()), float(np.percentile(bs, 2.5)), float(np.percentile(bs, 97.5))


fmt = lambda t, s=100: f"{t[0] * s:+.3f} [{t[1] * s:+.3f}, {t[2] * s:+.3f}]"
