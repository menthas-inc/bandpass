"""B-artefact: (pop2 - X on full) - (pop2 - X on variant), paired by cart."""
import sys; sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r2/attack-pop")
import numpy as np
import analyse as A
rng = np.random.default_rng(0)
F = A.load("full", "idx")
for v in sys.argv[1:]:
    R = A.load(v, "idx")
    for k in ("all", "U", "E"):
        pf, pv = A.per_cart(F, A.strata(F)[k], "hit"), A.per_cart(R, A.strata(R)[k], "hit")
        for x in A.XS[:4]:
            dd = ((pf[A.BASE] - pf[x]) - (pv[A.BASE] - pv[x])).dropna().values * 100
            B = dd[rng.integers(0, len(dd), (4000, len(dd)))].mean(1)
            print(f"{v} {k:3s} Δfull - Δ{v} for pop2 - {x:14s} {dd.mean():+.2f} [{np.percentile(B,2.5):+.2f}, {np.percentile(B,97.5):+.2f}] carts {len(dd)}")
