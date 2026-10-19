"""Prereg amendments 1-2: the frozen sequential plan, vectorised. Credit per album per day, qualifying days >= 10 credited
albums, sign-flip randomisation over days per pair of teams, O'Brien-Fleming per-look levels (divided by the number of
pairs). Two designs: two teams (rp3 vs pop60m) and three teams (012.1, rp3, pop60m). Day sizes from the listen log."""
import sys, itertools
sys.path.insert(0, "/work")
import numpy as np, pandas as pd, pickle
import lib.evalkit as ek
from lib.bpdata import load_export
W = pickle.load(open("/work/research/r1/loop/world.pkl", "rb"))
alb = ek.unit_of(W, "album")
L = load_export().listens
L["day"] = pd.to_datetime(L["at"], unit="ms").dt.date
SIZES = L[L.seconds >= 30].assign(a=lambda d: d.key.map(alb)).groupby("day").a.nunique().reindex(L.day.unique()).fillna(0).astype(int).values
print("credited albums per active day:", SIZES.tolist())
import os
LOOKS = np.array([6, 12, 18, 24])
# --bonf: the fallback amendment 1 fixed, applied because one OBF cell (share 0.5, icc 0.05) read 0.0585 > 0.05 + 2 SE
OBF = np.full(4, 0.0125) if "--bonf" in sys.argv else np.array([0.00005, 0.0042, 0.0194, 0.0430])
print("per-look levels", OBF.tolist())
QUAL, MAXDAYS, M = 10, 56, 4000
rng = np.random.default_rng(11)
EXACT = {k: np.array(list(itertools.product([-1, 1], repeat=k)), float) for k in (6, 12)}
FL = rng.choice([-1.0, 1.0], size=(M, 24))

def pvals(D):                      # D: reps x k (complete rows only)
    k = D.shape[1]; S = np.abs(D.sum(1))
    if k in EXACT:
        return (np.abs(D @ EXACT[k].T) >= S[:, None] - 1e-9).mean(1)
    return (1 + (np.abs(D @ FL[:, :k].T) >= S[:, None] - 1e-9).sum(1)) / (1 + M)

def simulate(q, rho, share, reps, scale=1.0):
    """q: team credit probabilities. Returns counts (reps x 24 x teams, nan-padded), active days used to reach each count."""
    T = len(q)
    n = rng.binomial(np.round(rng.choice(SIZES, (reps, MAXDAYS)) * scale).astype(int), share)
    if rho > 0:
        qd = rng.dirichlet(np.asarray(q) * (1 - rho) / rho, (reps, MAXDAYS))
    else:
        qd = np.broadcast_to(np.asarray(q, float), (reps, MAXDAYS, T))
    C = rng.multinomial(n, qd)                                   # reps x days x teams
    ok = n >= QUAL
    out = np.full((reps, 24, T), np.nan); act = np.full((reps, 24), np.nan)
    for r in range(reps):
        idx = np.flatnonzero(ok[r])[:24]
        out[r, :len(idx)] = C[r, idx]; act[r, :len(idx)] = idx + 1
    return out, act

def trial(q, rho, share, reps=4000, scale=1.0, pairs=((0, 1),)):
    C, act = simulate(q, rho, share, reps, scale)
    lev = OBF / len(pairs)
    rej = np.zeros((reps, len(pairs)), bool); at = np.full((reps, len(pairs)), np.nan); atA = at.copy()
    for li, k in enumerate(LOOKS):
        have = ~np.isnan(C[:, k - 1, 0])
        for pi, (x, y) in enumerate(pairs):
            live = have & ~rej[:, pi]
            if not live.any(): continue
            D = C[live, :k, x] - C[live, :k, y]
            hit = pvals(D) <= lev[li]
            ids = np.flatnonzero(live)[hit]
            rej[ids, pi] = True; at[ids, pi] = k; atA[ids, pi] = act[ids, k - 1]
    full = (~np.isnan(C[:, 23, 0])).mean()
    return rej.mean(0), np.nanmedian(at, 0) if np.isfinite(at).any() else None, np.nanmedian(atA, 0) if np.isfinite(atA).any() else None, full, rej.any(1).mean()

if __name__ == "__main__":
    se = np.sqrt(0.05 * 0.95 / 4000)
    print(f"\n== two teams (rp3 vs pop60m), type I at OBF levels; 4,000 reps, MC SE {se:.4f}")
    for share in (1.0, 0.5, 0.25):
        for rho in (0.0, 0.02, 0.05):
            r = trial((0.5, 0.5), rho, share)
            print(f"  share {share:4} icc {rho:4}: type I {r[0][0]:.4f}  (reach 24 qualifying days in 56 active: {r[3]:.2f})")
    print("\n== two teams, power (2,000 reps): power | median qualifying days at crossing | median active days | reach 24")
    for p in (0.56, 0.60, 0.65):
        for share in (1.0, 0.5, 0.25):
            for rho in (0.0, 0.05):
                r = trial((1 - p, p), rho, share, 2000)
                print(f"  p {p} share {share:4} icc {rho:4}: power {r[0][0]:.3f}  q {r[1]}  active {r[2]}  reach24 {r[3]:.2f}")
    P3 = ((1, 2), (0, 1), (0, 2))     # P1 rp3-pop60m, P2 012-rp3, P3 012-pop60m; teams (012, rp3, pop60m)
    print("\n== three teams (012.1, rp3, pop60m), levels / 3. Columns per pair: P1 rp3-pop60m, P2 012-rp3, P3 012-pop60m")
    for share in (1.0, 0.5, 0.25):
        for rho in (0.0, 0.05):
            r = trial((1/3, 1/3, 1/3), rho, share, pairs=P3)
            print(f"  null share {share:4} icc {rho:4}: per-pair type I {np.round(r[0], 4).tolist()}, family-wise {r[4]:.4f}")
    scen = {"port-like (012 gets 0.10)": (0.10, 0.45, 0.45), "012 weaker (0.25)": (0.25, 0.375, 0.375),
            "P1 alt 60/40": (1/3, 0.40, 0.2667), "anchor-tie 0.56": (1/3, 0.293, 0.373)}
    for name, q in scen.items():
        for share in (1.0, 0.5, 0.25):
            r = trial(q, 0.0, share, 2000, pairs=P3)
            print(f"  {name:26s} share {share:4}: power {np.round(r[0], 3).tolist()}  q {None if r[1] is None else r[1].tolist()}  active {None if r[2] is None else r[2].tolist()}")
    print("\n== quiet scenario (credited albums x 0.3, BRIEF's ~65 plays a week): share of trials reaching 24 qualifying days, and power")
    for share in (1.0, 0.5):
        r = trial((0.5, 0.5), 0.0, share, 2000, 0.3); r2 = trial((0.4, 0.6), 0.0, share, 2000, 0.3)
        r3 = trial((0.10, 0.45, 0.45), 0.0, share, 2000, 0.3, P3)
        print(f"  share {share}: two-team type I {r[0][0]:.4f}, power at 0.6 {r2[0][0]:.3f}, reach24 {r[3]:.2f}; three-team port-like power {np.round(r3[0], 3).tolist()}")
