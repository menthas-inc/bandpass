"""Critic 1: the pre-registered group-sequential plan as specified (z-scale OBF |t| boundaries 4.05/2.86/2.34/2.02 at 6/12/18/24
qualifying days, day-cluster ratio t), its type I error and power, under the author's own day-size model. Also A/A false-kill rate."""
import numpy as np
from scipy import stats
rng = np.random.default_rng(1)
day_sizes = np.array([61, 238, 43, 144, 11]); CREDIT = 0.748
LOOKS = [6, 12, 18, 24]; BND = [4.05, 2.86, 2.34, 2.02]
def days(n_days, share, p, rho):
    n = rng.binomial(rng.choice(day_sizes, n_days), share * CREDIT)
    pd_ = rng.beta(p*(1-rho)/rho, (1-p)*(1-rho)/rho, n_days) if rho > 0 else np.full(n_days, p)
    return n, rng.binomial(n, pd_)
def tstat(n, B):
    k = n > 0; n, B = n[k], B[k]
    if len(n) < 3: return 0.0, len(n)
    ph = B.sum()/n.sum(); r = B - ph*n
    se = np.sqrt(len(n)/(len(n)-1)*(r**2).sum())/n.sum()
    return (ph-0.5)/max(se,1e-9), len(n)
def run(p, rho, share, reps=4000, tcrit=False):
    rej = 0; stop_at = []
    for _ in range(reps):
        n, B = days(24, share, p, rho)
        for L, b in zip(LOOKS, BND):
            t, df = tstat(n[:L], B[:L])
            if abs(t) > b:
                rej += 1; stop_at.append(L); break
    return rej/reps, (np.mean(stop_at) if stop_at else None)
for share in (1.0, 0.25):
    for rho in (0.0, 0.02):
        print(f"share {share} icc {rho}: typeI {run(0.5, rho, share)[0]:.3f}; power p=.6 {run(0.6, rho, share)}; power p=.55 {run(0.55, rho, share)[0]:.3f}")
# single-look t at 6 days, what the report's '6 days' number is
def single(p, rho, share, L, reps=4000):
    w = 0
    for _ in range(reps):
        n, B = days(L, share, p, rho); t, df = tstat(n, B)
        if df >= 3 and abs(t) > stats.t.ppf(.975, df-1): w += 1
    return w/reps
print("single-look 6 days p=.6 share 1 icc 0:", single(0.6, 0, 1.0, 6))
print("single-look type I 6 days share .25 icc 0:", single(0.5, 0, 0.25, 6))
# A/A kill: pooled share outside [0.45, 0.55] at 6 qualifying days (>=10 credited plays), share 1 and 0.25
for share in (1.0, 0.5, 0.25):
    bad = 0; reps = 4000
    for _ in range(reps):
        got_n = []; got_B = []
        while len(got_n) < 6:
            n, B = days(1, share, 0.5, 0)
            if n[0] >= 10: got_n.append(n[0]); got_B.append(B[0])
        s = sum(got_B)/sum(got_n); bad += not (0.45 <= s <= 0.55)
    print(f"A/A false kill at recs share {share}: {bad/reps:.3f}")
# under A/A the per-day credit share has no day effect by construction: the ICC measured there is ~0 whatever the A/B ICC is
