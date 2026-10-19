"""Learned models on the k-core's albums of a split: grid on val (pooled strata, R@100 per epoch), then the selected
config's evaluate() rows for every val and train case. 0 calls.

    ml/bin/py [--heavy] research/r3/embed/learn.py <mode> <k> ials-grid            -> out/<mode>_k<k>_ials_grid.csv
    ml/bin/py [--heavy] research/r3/embed/learn.py <mode> <k> ials d a0 lam ep [shuffle]  -> out/<mode>_k<k>_<name>.parquet
    ml/bin/py [--heavy] research/r3/embed/learn.py <mode> <k> lgcn-grid | lgcn lr l2 ep
    ml/bin/py [--heavy] research/r3/embed/learn.py <mode> <k> gfcf-grid | gfcf kk alpha
"""
import itertools, os, pickle, sys, time
sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r3/embed")
import numpy as np, pandas as pd, scipy.sparse as sp, torch
from lib import evalkit as ek
import models as M
O = "/work/research/r3/embed/out/"
t0 = time.time(); log = lambda *a: print(f"[{time.time() - t0:6.0f}s]", *a, flush=True)
mode, k, what = sys.argv[1], int(sys.argv[2]), sys.argv[3]
S = pickle.load(open(O + f"split_{mode}.pkl", "rb")); G, cs = S["G"], S["cases"]; G.Tm = None; del S
ci, _ = M.core_items(G.X, k)
Xk = G.X[:, ci].tocsr().astype(np.float32)
col = np.full(len(G.ents), -1); col[ci] = np.arange(len(ci))
log(mode, f"k{k}: core albums", len(ci), "fans with a core edge", int((np.diff(Xk.indptr) > 0).sum()), "edges", Xk.nnz)
val = [c for c in cs if c.tag == "val"]
rows_v = np.array([c.self_row for c in val])
excl = col[[j for j in G.excluded if col[j] >= 0]]
mask_v = [col[[G.ent_index[e] for e in c.history if e in G.ent_index]] for c in val]
tg_v = [col[[G.ent_index[e] for e in c.targets if e in G.ent_index]] for c in val]
log("val cases", len(val), "targets in core", f"{np.mean([np.mean([t >= 0 for t in tt]) if len(tt) else 0 for tt in tg_v]):.3f} (case mean, of in-G targets)")


def fast_r100(U, V=None):
    """Mean over val cases of recall@100 (targets outside the core are misses), over core albums only; 200 cases at a
    time (1,234 x 265k scores is 1.3 GB: the k2 run was OOM-killed at 3 GB)."""
    r = []
    for i, c in enumerate(val):
        if i % 200 == 0:
            Sc = ((U[rows_v[i:i + 200]] @ V.T).numpy() if V is not None else U[i:i + 200].copy()); Sc[:, excl] = -np.inf
        s = Sc[i % 200]; s[mask_v[i][mask_v[i] >= 0]] = -np.inf
        top = set(np.argpartition(-s, 100)[:100].tolist())
        r.append(sum(int(t) in top for t in tg_v[i] if t >= 0) / len(c.targets))
    return float(np.mean(r))


def full_rows(score_fn, name):
    R = []
    for a in range(0, len(cs), 50):
        ck = cs[a:a + 50]
        sc = np.zeros((len(ck), len(G.ents)), np.float32)
        s = score_fn([c.self_row for c in ck], G.hist([c.history for c in ck])[:, ci])
        sc[:, ci] = s - s.min(1, keepdims=True) + 1e-6          # every core album ranked, the rest unranked
        R.append(ek.evaluate(G, ck, sc, name))
    out = pd.concat(R); out.to_parquet(O + f"{mode}_k{k}_{name}.parquet"); log(name, "rows", len(out))


def grid_csv(name, recs):
    pd.DataFrame(recs).to_csv(O + f"{mode}_k{k}_{name}.csv", index=False)


if what == "ials-grid":   # argv: d, cells "a0:lam,...", epochs, tag
    d = int(sys.argv[4]) if len(sys.argv) > 4 else 128
    cells = [(a, l) for a in (0.3, 0.1, 0.03, 0.01, 0.003) for l in (0.03, 0.01, 0.003, 0.001, 0.0003)]
    if len(sys.argv) > 5 and sys.argv[5] != "all":
        cells = [tuple(map(float, x.split(":"))) for x in sys.argv[5].split(",")]
    E = int(sys.argv[6]) if len(sys.argv) > 6 else 16
    tag = sys.argv[7] if len(sys.argv) > 7 else "0"
    recs = []
    for a0, lam in cells:
        def cb(ep, U, V):
            if ep % 2 == 1:
                recs.append(dict(d=d, alpha0=a0, lam=lam, epoch=ep + 1, r100=fast_r100(U, V)))
        M.ials(Xk, d=d, alpha0=a0, lam=lam, epochs=E, cb=cb)
        log("ials", d, a0, lam, [round(r["r100"], 4) for r in recs[-(E // 2):]]); grid_csv(f"ials_grid_d{d}_e{E}_{tag}", recs)
elif what == "ials":
    d, a0, lam, ep = int(sys.argv[4]), float(sys.argv[5]), float(sys.argv[6]), int(sys.argv[7])
    shuf = len(sys.argv) > 8
    X = Xk if not shuf else ek.shuffle_X(type("g", (), {"X": Xk})(), seed=0).astype(np.float32)
    U, V = M.ials(X, d=d, alpha0=a0, lam=lam, epochs=ep)
    if shuf:   # the cases keep their real histories: fold them in against the shuffled item factors
        Hc = G.hist([c.history for c in cs])[:, ci].tocsr()
        Uc = M._solve_side(Hc, V, a0, lam, 1.0)
        pos = {c.self_row: i for i, c in enumerate(cs)}
        U = U.clone(); U[[c.self_row for c in cs]] = Uc
    name = f"ials_d{d}_a{a0}_l{lam}_e{ep}" + ("_shuf" if shuf else "")
    full_rows(lambda s, h: (U[s] @ V.T).numpy(), name)
elif what == "ials-final":   # d a0 lam ep [bucket]: the selected cell, then its variants (prereg addendum 2) as rows
    from lib import baselines as bl
    d, a0, lam, ep = int(sys.argv[4]), float(sys.argv[5]), float(sys.argv[6]), int(sys.argv[7])
    which = sys.argv[8] if len(sys.argv) > 8 else "val"
    U, V = M.ials(Xk, d=d, alpha0=a0, lam=lam, epochs=ep)
    pop = np.maximum(G.pop[ci], 1).astype(np.float32)
    def rrf(s):
        o = np.argsort(-s, 1, kind="stable"); r = np.empty_like(o); np.put_along_axis(r, o, np.arange(s.shape[1])[None], 1)
        return 1 / (60 + r)
    def z(s):
        return (s - s.mean(1, keepdims=True)) / (s.std(1, keepdims=True) + 1e-9)
    fold = len(sys.argv) > 9 and sys.argv[9] == "fold"   # case vectors solved from history (16 CG steps), not trained
    sfx = "_fold" if fold else ""
    base = f"ials_d{d}_a{a0}_l{lam}_e{ep}" + sfx
    sel = [c for c in cs if c.tag == which]
    R = []
    for a in range(0, len(sel), 50):
        ck = sel[a:a + 50]; Hk = G.hist([c.history for c in ck])
        if fold:
            si = (M._cg_side(Hk[:, ci].tocsr(), V, torch.zeros(len(ck), d), a0, lam, 1.0, steps=16) @ V.T).numpy()
        else:
            si = (U[[c.self_row for c in ck]] @ V.T).numpy()
        rp = np.asarray(bl.rp3beta(G, Hk, [c.self_row for c in ck], 0.5, 0.25), np.float32)
        def full(x):
            o = np.zeros((len(ck), len(G.ents)), np.float32); o[:, ci] = x - x.min(1, keepdims=True) + 1e-6
            return o
        var = {base: full(si)}
        for g in (0.1, 0.25, 0.5):
            var[base + f"_pop{g}"] = full(np.where(si > 0, si / pop ** g, si))
        ri = np.zeros_like(rp); ri[:, ci] = si   # iALS on the core, nothing elsewhere
        var["blend_rrf" + sfx] = np.where(rp > 0, rrf(rp), 0) + np.where(ri != 0, rrf(np.where(ri != 0, ri, -np.inf)), 0)
        for w in (0.25, 0.5):
            m = rp > 0; zr = np.zeros_like(rp)
            for i in range(len(ck)):
                v = rp[i, m[i]]; zr[i, m[i]] = (v - v.mean()) / (v.std() + 1e-9)
            zi = np.zeros_like(rp); zi[:, ci] = z(si)
            b = (1 - w) * zr + w * zi
            var[f"blend_z{w}" + sfx] = np.where(m | (zi != 0), b - b.min() + 1e-6, 0)
        for n, v in var.items():
            R.append(ek.evaluate(G, ck, v, n))
        if a % 500 == 0:
            log("final", which, a)
    pd.concat(R).to_parquet(O + f"{mode}_k{k}_final_{base}_{which}.parquet"); log("final rows saved")
elif what == "lgcn-grid":
    recs = []
    cells = [(lr, l2) for lr in (0.01, 0.003) for l2 in (1e-4, 1e-6)]
    if len(sys.argv) > 4:
        cells = [tuple(map(float, x.split(":"))) for x in sys.argv[4].split(",")]
    for lr, l2 in cells:
        def cb(ep, U, V, tl):
            if ep % 5 == 4:
                recs.append(dict(lr=lr, l2=l2, epoch=ep + 1, loss=tl, r100=fast_r100(U, V)))
                log("lgcn", lr, l2, ep + 1, round(tl, 2), round(recs[-1]["r100"], 4)); grid_csv("lgcn_grid", recs)
        M.lightgcn(Xk, lr=lr, l2=l2, epochs=int(os.environ.get("EPOCHS", 40)), cb=cb)
elif what == "lgcn":
    lr, l2, ep = float(sys.argv[4]), float(sys.argv[5]), int(sys.argv[6])
    U, V = M.lightgcn(Xk, lr=lr, l2=l2, epochs=ep)
    full_rows(lambda s, h: (U[s] @ V.T).numpy(), f"lgcn_lr{lr}_l2{l2}_e{ep}")
elif what == "gfcf-grid":
    recs = []
    Hv = G.hist([c.history for c in val])[:, ci]
    for kk in (64, 256):
        f = M.gfcf(Xk, k=kk)
        for al in (0.0, 0.1, 0.3, 1.0, 3.0):
            sc = np.concatenate([f(Hv[a:a + 200], al) for a in range(0, Hv.shape[0], 200)])
            recs.append(dict(k=kk, alpha=al, r100=fast_r100(sc))); log("gfcf", kk, al, round(recs[-1]["r100"], 4))
        grid_csv("gfcf_grid", recs)
elif what == "gfcf":
    kk, al = int(sys.argv[4]), float(sys.argv[5])
    f = M.gfcf(Xk, k=kk)
    full_rows(lambda s, h: f(h, al), f"gfcf_k{kk}_a{al}")
log("done")
