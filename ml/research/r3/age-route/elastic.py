"""H6: elasticity per unit of density (RH, uniform val). The full RH run and the runs keeping 25% / 50% of the non-case
fans; per level the cold model's young-slice gain over pop60m, the catalog model's catalog-slice gain over pop60m and the
routed list's gain over its best parent; the slope per 10,000 graph fans and per unit of edges per album, with a fan
bootstrap shared across levels (the same val fans and hidden items at every level).
    ml/bin/py research/r3/age-route/elastic.py COLD CAT B Q      -> out/elastic.md"""
import glob, sys
sys.path.insert(0, "/work/research/r3/age-route")
import numpy as np, pandas as pd
from lib_an import *
from analyse import Pop

cold, cat, B, q = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
BASE = sys.argv[5] if len(sys.argv) > 5 else "pop60m"   # critique 1: pop60m is the weakest RH baseline; RP3* beside it
runs = [("rh", "")] + [("rh", p[len(D) + 2:-8]) for p in sorted(glob.glob(D + "rh_f*.parquet"))]
L = []
say = lambda *a: (print(*a, flush=True), L.append(" ".join(map(str, a))))
lev = []
for mode, sfx in runs:
    R, S = load(mode, sfx)
    dens = (R.fans_g.iloc[0], R.nnz.iloc[0], R.ents.iloc[0])
    class P2(Pop):
        def __init__(self):
            self.mode = "rh"; self.key, self.cols, self.names = wide(R.drop(columns=["fans_g", "nnz", "ents"]))
            self.codes, self.fans, self.Ts = case_index(self.key); self.n = len(self.fans)
            st = S.groupby("fan").stratum.apply(set).to_dict()
            import hashlib
            bk = lambda f: (lambda h: "train" if h < 60 else "val" if h < 80 else "locked")(int(hashlib.md5(f"bandpass-r0-bucket:{int(f)}".encode()).hexdigest(), 16) % 100)
            self.bucket = np.array([bk(f) for f in self.fans]); self.strat = [st.get(f, set()) for f in self.fans]; self.two = False
    P = P2(); m = P.sel("uniform", "val")
    parents = [n for n in ("pop60m", "pop2", "rp3", "RP3*", "012") if n in P.names]
    allv = {n: P.slice(n, B, "all") for n in parents}
    bp = max(parents, key=lambda n: level(allv[n][m]))
    v = {"cold_young": (P.slice(cold, B, "young"), P.slice(BASE, B, "young")),
         "cat_cat": (P.slice(cat, B, "cat"), P.slice(BASE, B, "cat")),
         "route_all": (P.route(cold, cat, B, q), allv[bp])}
    f = P.fans[m]
    lev.append((sfx or "full", dens, f, {k: (a[m], b[m]) for k, (a, b) in v.items()}, bp))
    say(f"- {sfx or 'full'}: fans {dens[0]}, edges {dens[1]}, albums {dens[2]}, edges per album {dens[1] / dens[2]:.2f}; " +
        "; ".join(f"{k} {fmt(boot_diff(a[m], b[m], f))}" for k, (a, b) in v.items()) + f" (route vs {bp})")
# slopes with a shared fan bootstrap
fans = np.unique(np.concatenate([x[2] for x in lev]))
xs_f = np.array([x[1][0] / 1e4 for x in lev]); xs_e = np.array([x[1][1] / x[1][2] for x in lev])
rng = np.random.default_rng(0)
for k in ("cold_young", "cat_cat", "route_all"):
    def pts(wf):
        out = []
        for _, _, f, d, _ in lev:
            a, b = d[k]; ok = np.isfinite(a) & np.isfinite(b); w = wf[np.searchsorted(fans, f)][ok]
            out.append(100 * ((a - b)[ok] * w).sum() / max(w.sum(), 1e-12))
        return np.array(out)
    p0 = pts(np.ones(len(fans)))
    sf, se = [], []
    for _ in range(1000):
        wf = np.bincount(rng.integers(0, len(fans), len(fans)), minlength=len(fans)).astype(float)
        y = pts(wf); sf.append(np.polyfit(xs_f, y, 1)[0]); se.append(np.polyfit(xs_e, y, 1)[0])
    say(f"- {k}: deltas {np.round(p0, 2).tolist()} at fans {np.round(xs_f * 1e4).astype(int).tolist()}; slope per 10,000 fans "
        f"{np.polyfit(xs_f, p0, 1)[0]:+.2f} [{np.quantile(sf, .025):+.2f}, {np.quantile(sf, .975):+.2f}]; per edge/album "
        f"{np.polyfit(xs_e, p0, 1)[0]:+.2f} [{np.quantile(se, .025):+.2f}, {np.quantile(se, .975):+.2f}]")
open(D + ("elastic.md" if BASE == "pop60m" else f"elastic_{BASE.replace('*', 's')}.md"), "w").write(f"# H6 elasticity (RH, uniform val): cold {cold}, catalog {cat}, B {B}, q {q}, slices against {BASE}; 1 seed per level\n" + "\n".join(L) + "\n")
