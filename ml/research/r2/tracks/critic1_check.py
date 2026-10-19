"""critic-1 recheck of r2-tracks rows (0 calls)."""
import numpy as np, pandas as pd
D = "/work/research/r2/tracks/"
rng = np.random.default_rng(0)
for f in ("rows_person.parquet", "rows_person_strict.parquet"):
    P = pd.read_parquet(D + f); pre = P[(P.tag == "pre") & (P.n >= 2)].copy()
    print("\n==", f, "pre n>=2 targets", len(pre), "carts", pre.origin.nunique(), "all pre carts", P[P.tag=="pre"].origin.nunique())
    for r in ("rstar", "feat", "pos", "buyers"): pre["C_" + r] = (pre["w_" + r] == 0).astype(float)
    pre["C_rand"] = 1 / pre.n
    g = pre.groupby("origin")
    per = g[["C_rstar", "C_feat", "C_pos", "C_buyers", "C_rand"]].mean(); per["k"] = g.size()
    print(per.round(2).assign(date=pd.to_datetime(per.index, unit="ms").date).to_string())
    d = per.C_rstar - per.C_pos
    print("r*-pos per cart mean %.3f sd %.3f; micro r*-pos %.3f" % (d.mean(), d.std(), (pre.C_rstar - pre.C_pos).mean()))
    # power of the forward kill: 8 carts, kill if point<=0 or CI below 0; survival prob under true effect 0 and +5
    for mu in (0.0, 0.05, 0.10):
        surv = 0
        for _ in range(2000):
            s = rng.choice(d.values - d.mean() + mu, 8)
            surv += s.mean() > 0
        print(f"  true r*-pos {mu:+.2f}: P(survive 8-cart kill) ~ {surv/2000:.2f}")
    # how much of r*'s edge rests on buyers>0 targets
    pre["tgt_has_b"] = pre.buyers_t > 0
    print(pre.groupby("tgt_has_b")[["C_rstar", "C_pos", "C_feat", "C_rand"]].mean().round(3), pre.tgt_has_b.mean().round(3))
    print("n_src", pre.n_src.value_counts().to_dict())
    # largest cart share
    print("largest cart share of targets", (per.k.max() / per.k.sum()).round(2))
P = pd.read_parquet(D + "rows_person.parquet")
o = sorted(P.origin.unique()); dd = pd.to_datetime(o, unit="ms")
print("\ncart dates", [str(x.date()) for x in dd])
print("carts per year since 2024:", len(o) / ((dd[-1] - dd[0]).days / 365.25))
F = pd.read_parquet(D + "rows_fans.parquet"); F = F[F.n >= 2].copy()
for r in ("rstar", "feat", "pos", "buyers"): F["C_" + r] = (F["w_" + r] == 0).astype(float)
F["C_rand"] = 1 / F.n
print("\nfans n_src", F.n_src.value_counts().to_dict())
print(F.groupby("n_src")[["C_rstar", "C_pos", "C_feat", "C_buyers", "C_rand"]].mean().round(3))
F["tgt_has_b"] = F.buyers_t > 0
print(F.groupby("tgt_has_b")[["C_rstar", "C_pos", "C_feat", "C_rand"]].mean().round(3), F.tgt_has_b.mean().round(3))
# unknown-size albums: n is the count of known keys, which always includes the target
u = F[F.n_src == "unknown"]
print("unknown-size: median n", u.n.median(), "share n==2", (u.n == 2).mean().round(3))
