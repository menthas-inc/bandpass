"""Models for r3-embed. Every scorer returns dense (cases x G entities) float32, <= 0 unranked (evalkit's contract).

    EASEChol(X, drop_rows, min_deg)   EASE^R in the dual with a Cholesky per lambda (36k fans: eigh does not fit in 16 GB)
    ials(X, d, alpha0, lam, ...)      iALS with frequency-scaled L2 (Rendle et al. 2022), exact block solves
    lightgcn(X, ...)                  LightGCN (He et al. 2020), full-graph propagation, BPR
    gfcf(X, k, alpha)                 GF-CF (Shen et al. 2021): normalised item-item filter + rank-k ideal low-pass
    ppr(...)                          walk with restart over fan, album, band, label nodes
"""
import time
import numpy as np, scipy.sparse as sp, torch

torch.set_num_threads(int(__import__("os").environ.get("BP_THREADS", 4)))


def core_items(X, k):
    """Bipartite k-core over all rows: columns that survive (rows are pruned only to find them)."""
    X = X.tocsr().astype(np.float32)
    r = np.ones(X.shape[0], bool); c = np.ones(X.shape[1], bool)
    while True:
        Xs = sp.diags(r.astype(np.float32)) @ X @ sp.diags(c.astype(np.float32))
        rd = np.asarray(Xs.sum(1)).ravel(); cd = np.asarray(Xs.sum(0)).ravel()
        r2, c2 = r & (rd >= k), c & (cd >= k)
        if (r2 == r).all() and (c2 == c).all():
            return np.flatnonzero(c), np.flatnonzero(r)
        r, c = r2, c2


class EASEChol:
    """EASE^R: B = I - P diag(1/diag P), P = (Xc'Xc + lam I)^-1 = (I - Xc' K^-1 Xc) / lam, K = Xc Xc' + lam I."""
    def __init__(self, X, drop_rows=(), min_deg=2):
        keep = np.ones(X.shape[0], bool); keep[list(drop_rows)] = False
        Xk = X[keep]
        self.core = np.flatnonzero(np.asarray(Xk.sum(0)).ravel() >= min_deg)
        Xc = Xk[:, self.core].tocsr(); self.Xc = Xc[np.asarray(Xc.sum(1)).ravel() > 0].astype(np.float32)
        self.n = X.shape[1]; self.lam = None

    def set_lam(self, lam):
        """In-place float32 LAPACK (spotrf / strsm): peak about one n x n matrix. The out-of-place torch path peaked at
        two and was OOM-killed twice in the 16 GB slot while the Docker VM (24 GB) was shared with 3 GB jobs."""
        import scipy.linalg as sl
        t = time.time()
        Xc = self.Xc
        n = Xc.shape[0]; K = np.empty((n, n), np.float32, order="F")
        for j in range(0, n, 1024):
            K[:, j:j + 1024] = (Xc @ Xc[j:j + 1024].T).toarray()
        K[np.diag_indices(n)] += lam
        self.L = sl.cholesky(K, lower=True, overwrite_a=True, check_finite=False); del K
        XT = Xc.T.tocsr(); dg = np.empty(Xc.shape[1], np.float32)
        for i in range(0, Xc.shape[1], 2048):
            Z = sl.solve_triangular(self.L, np.asfortranarray(XT[i:i + 2048].toarray().T), lower=True, overwrite_b=True, check_finite=False)
            dg[i:i + 2048] = (Z ** 2).sum(0)
        self.den = 1 - dg            # lam * diag(P)
        self.lam = lam
        print(f"  EASE lam {lam}: fans {Xc.shape[0]} core {Xc.shape[1]} in {time.time() - t:.0f}s", flush=True)

    def scores(self, H):
        x = H[:, self.core].toarray().astype(np.float32)
        import scipy.linalg as sl
        z = sl.cho_solve((self.L, True), np.asarray(self.Xc @ x.T), check_finite=False)   # K^-1 Xc x'
        num = x - np.asarray(self.Xc.T @ z).T                                      # lam * x P
        s = x - num / self.den; s = s - s.min(1, keepdims=True) + 1e-6
        out = np.zeros((H.shape[0], self.n), np.float32); out[:, self.core] = s
        return out


def _solve_side(R, F, alpha0, lam, nu, budget=None):
    """Rows of R (csr, binary) given the other side's factors F (n_other x d): exact iALS block solves."""
    n, d = R.shape[0], F.shape[1]
    budget = budget or (1 << 26) // d          # B x L x d floats <= 64 M (256 MB)
    Gm = alpha0 * (F.T @ F)
    deg = np.diff(R.indptr)
    reg = torch.from_numpy((lam * (deg + alpha0 * F.shape[0]) ** nu).astype(np.float32))
    out = torch.zeros(n, d)
    order = np.argsort(deg, kind="stable")
    order = order[deg[order] > 0]
    i = 0
    I = torch.eye(d)
    while i < len(order):
        L = deg[order[min(len(order) - 1, i + max(1, budget // max(deg[order[i]], 1)) - 1)]]
        B = max(1, min(4096, (1 << 26) // (d * d), budget // max(L, 1)))
        rows = order[i:i + B]; L = deg[rows].max()
        idx = np.zeros((len(rows), L), np.int64); m = np.zeros((len(rows), L), np.float32)
        for j, r in enumerate(rows):
            c = R.indices[R.indptr[r]:R.indptr[r + 1]]; idx[j, :len(c)] = c; m[j, :len(c)] = 1
        Fp = F[torch.from_numpy(idx)] * torch.from_numpy(m)[:, :, None]
        A = torch.bmm(Fp.transpose(1, 2), Fp) + Gm + reg[rows][:, None, None] * I
        b = Fp.sum(1)
        out[rows] = torch.cholesky_solve(b[:, :, None], torch.linalg.cholesky(A))[:, :, 0]
        i += len(rows)
    return out


def _cg_side(R, F, W, alpha0, lam, nu, steps=4, chunk=None):
    """The same normal equations as _solve_side, by batched conjugate gradient warm-started at W (Takacs et al. 2011;
    implicit's solver): one matvec costs O(nnz d + n d^2) instead of O(nnz d^2). torch.bmm on (L x d)'(L x d) blocks was
    57 s a call on this CPU (prof.py)."""
    chunk = chunk or (1 << 25) // F.shape[1]      # edge temporaries ~ 128 MB each (d 512 at 256 k edges was OOM at 3 GB)
    coo = R.tocoo(); r = torch.from_numpy(coo.row.astype(np.int64)); c = torch.from_numpy(coo.col.astype(np.int64))
    n = R.shape[0]
    Gm = alpha0 * (F.T @ F)
    deg = np.diff(R.tocsr().indptr)
    reg = torch.from_numpy((lam * (deg + alpha0 * F.shape[0]) ** nu).astype(np.float32))[:, None]

    def Av(P):
        out = P @ Gm + reg * P
        for a in range(0, len(r), chunk):
            rr, cc = r[a:a + chunk], c[a:a + chunk]
            Fc = F[cc]
            out.index_add_(0, rr, (P[rr] * Fc).sum(1, keepdim=True) * Fc)
        return out
    b = torch.zeros(n, F.shape[1])
    for a in range(0, len(r), chunk):
        b.index_add_(0, r[a:a + chunk], F[c[a:a + chunk]])
    x = W.clone(); res = b - Av(x); p = res.clone(); rs = (res * res).sum(1, keepdim=True)
    for _ in range(steps):
        Ap = Av(p)
        al = rs / (p * Ap).sum(1, keepdim=True).clamp_min(1e-20)
        x += al * p; res -= al * Ap
        rs2 = (res * res).sum(1, keepdim=True)
        p = res + (rs2 / rs.clamp_min(1e-20)) * p; rs = rs2
    return x


def ials(X, d=128, alpha0=0.1, lam=0.003, nu=1.0, epochs=16, seed=0, std=0.1, cb=None, cg=4):
    """X csr (users x items, binary). cb(epoch, U, V) after each epoch. Returns U, V (torch)."""
    g = torch.Generator().manual_seed(seed)
    X = X.tocsr().astype(np.float32); Xt = X.T.tocsr()
    U = torch.randn(X.shape[0], d, generator=g) * std / d ** 0.5
    V = torch.randn(X.shape[1], d, generator=g) * std / d ** 0.5
    for ep in range(epochs):
        if cg:
            U = _cg_side(X, V, U, alpha0, lam, nu, cg)
            V = _cg_side(Xt, U, V, alpha0, lam, nu, cg)
        else:
            U = _solve_side(X, V, alpha0, lam, nu)
            V = _solve_side(Xt, U, alpha0, lam, nu)
        if ep == 0:
            print(f"  ials epoch 1 done ({X.shape}, nnz {X.nnz}, d {d})", flush=True)
        if cb:
            cb(ep, U, V)
    return U, V


def norm_adj(X):
    """Symmetric-normalised bipartite adjacency over users then items (torch sparse csr)."""
    nu_, ni = X.shape
    A = sp.bmat([[None, X], [X.T, None]]).tocsr().astype(np.float32)
    d = np.asarray(A.sum(1)).ravel(); di = np.where(d > 0, d ** -0.5, 0).astype(np.float32)
    A = (sp.diags(di) @ A @ sp.diags(di)).tocsr()
    return torch.sparse_csr_tensor(torch.from_numpy(A.indptr.astype(np.int64)), torch.from_numpy(A.indices.astype(np.int64)),
                                   torch.from_numpy(A.data), size=A.shape)


def lightgcn(X, d=64, layers=3, lr=0.005, l2=1e-4, epochs=30, batch=524288, seed=0, cb=None):
    """BPR over (user, pos, uniform neg). cb(epoch, U, V) with propagated embeddings."""
    torch.manual_seed(seed); rng = np.random.default_rng(seed)
    X = X.tocsr(); nu_, ni = X.shape
    A = norm_adj(X)
    E0 = torch.nn.Parameter(torch.randn(nu_ + ni, d) * 0.1)
    opt = torch.optim.Adam([E0], lr=lr)
    coo = X.tocoo(); us, its = coo.row.astype(np.int64), coo.col.astype(np.int64)

    def prop():
        E, acc = E0, E0
        for _ in range(layers):
            E = A @ E; acc = acc + E
        return acc / (layers + 1)

    t1 = time.time()
    for ep in range(epochs):
        perm = rng.permutation(len(us)); tl = 0
        for b in range(0, len(us), batch):
            p = perm[b:b + batch]
            u = torch.from_numpy(us[p]); i = torch.from_numpy(its[p]) + nu_
            j = torch.from_numpy(rng.integers(0, ni, len(p))) + nu_
            E = prop()
            x = (E[u] * (E[i] - E[j])).sum(1)
            reg = l2 * (E0[u].pow(2).sum() + E0[i].pow(2).sum() + E0[j].pow(2).sum()) / len(p)
            loss = torch.nn.functional.softplus(-x).mean() + reg
            opt.zero_grad(); loss.backward(); opt.step(); tl += float(loss.detach())
        if ep == 0:
            print(f"  lightgcn epoch 1: {time.time() - t1:.0f}s, loss {tl:.2f}", flush=True)
        if cb:
            with torch.no_grad():
                E = prop()
            cb(ep, E[:nu_], E[nu_:], tl)
    with torch.no_grad():
        E = prop()
    return E[:nu_], E[nu_:]


def gfcf(X, H=None, k=256, alpha=0.3):
    """GF-CF: returns score(Hb, alpha=alpha) for history rows Hb (cases x items, the columns of X)."""
    from scipy.sparse.linalg import svds
    X = X.tocsr().astype(np.float32)
    du = np.asarray(X.sum(1)).ravel(); di = np.asarray(X.sum(0)).ravel()
    Rn = sp.diags(np.where(du > 0, du ** -0.5, 0)) @ X @ sp.diags(np.where(di > 0, di ** -0.5, 0))
    _, _, vt = svds(Rn.astype(np.float64), k=k)
    Dm = np.where(di > 0, di ** -0.5, 0); Dp = np.where(di > 0, di ** 0.5, 0)
    def score(Hb, alpha=alpha):
        h = Hb.toarray().astype(np.float32)
        lin = np.asarray((Rn.T @ (Rn @ sp.csr_matrix(h).T)).T.todense())
        ideal = ((h * Dm) @ vt.T @ vt) * Dp
        return lin + alpha * ideal
    return score
