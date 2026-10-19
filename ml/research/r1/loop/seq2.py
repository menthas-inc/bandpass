"""A2/A3 (prereg amendment 1): the frozen sequential plan, simulated. Credit per album per day; sign-flip randomisation
over qualifying days; O'Brien-Fleming per-look levels on the p scale. Type I, power, days needed, A/A false-kill rate."""
import sys
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from scipy import stats
import lib.evalkit as ek
from lib.bpdata import load_export
import pickle
W = pickle.load(open("/work/research/r1/loop/world.pkl", "rb"))
alb = ek.unit_of(W, "album")
L = load_export().listens
L["day"] = pd.to_datetime(L["at"], unit="ms").dt.date
L["album"] = L.key.map(alb)
cred = L[L.seconds >= 30].groupby("day").album.nunique()
plays = L.groupby("day").size()
print("plays per active day", plays.to_dict())
print("credited albums per active day (>=30 s, distinct albums)", cred.to_dict())
SIZES = cred.reindex(plays.index).fillna(0).astype(int).values
LOOKS = [6, 12, 18, 24]; ALPHA = [0.00005, 0.0042, 0.0194, 0.0430]; BONF = [0.0125] * 4
QUAL = 10; MAXDAYS = 56          # calendar active days available (8 weeks, if every day were active)
rng = np.random.default_rng(7)
FLIPS = rng.choice([-1, 1], size=(4000, 24))

def pval(D):
    k = len(D); s = abs(D.sum())
    if k <= 12:   # exact
        F = np.array(np.meshgrid(*[[-1, 1]] * k)).reshape(k, -1).T
        return np.mean(np.abs(F @ D) >= s - 1e-9)
    return (1 + np.sum(np.abs(FLIPS[:, :k] @ D) >= s - 1e-9)) / (1 + len(FLIPS))

def trial(p, rho, share, levels, scale=1.0):
    """Active days until 24 qualifying days or MAXDAYS; returns (rejected, qualifying days used, active days used)."""
    D = []; active = 0
    while len(D) < LOOKS[-1] and active < MAXDAYS:
        active += 1
        n = rng.binomial(int(round(rng.choice(SIZES) * scale)), share)
        if n < QUAL: continue
        pd_ = rng.beta(p * (1 - rho) / rho, (1 - p) * (1 - rho) / rho) if rho > 0 else p
        b = rng.binomial(n, pd_); D.append(2 * b - n)
        if len(D) in LOOKS:
            i = LOOKS.index(len(D))
            if pval(np.array(D, float)) <= levels[i]:
                return True, len(D), active
    return False, len(D), active

def cell(p, rho, share, levels=ALPHA, reps=2000, scale=1.0):
    r = [trial(p, rho, share, levels, scale) for _ in range(reps)]
    rej = np.mean([x[0] for x in r])
    q = np.median([x[1] for x in r if x[0]]) if any(x[0] for x in r) else np.nan
    a = np.median([x[2] for x in r if x[0]]) if any(x[0] for x in r) else np.nan
    full = np.mean([x[1] >= LOOKS[-1] or x[0] for x in r])
    return rej, q, a, full

if __name__ == "__main__":
    print("\n== type I (p = 0.5), sign-flip, OBF levels; 4,000 reps; MC SE ~0.0034")
    worst = 0
    for share in (1.0, 0.5, 0.25):
        for rho in (0.0, 0.02, 0.05):
            rej, *_ = cell(0.5, rho, share, reps=4000)
            worst = max(worst, rej)
            print(f"  share {share:4} icc {rho:4}: type I {rej:.4f}")
    print("worst", worst, "fallback to Bonferroni needed:", worst > 0.05 + 2 * 0.0034)
    print("\n== power and stopping (2,000 reps): rejected share | median qualifying days at rejection | median active days | share reaching 24 qualifying days")
    for p in (0.55, 0.60, 0.65):
        for share in (1.0, 0.5, 0.25):
            for rho in (0.0, 0.05):
                rej, q, a, full = cell(p, rho, share)
                print(f"  p {p} share {share:4} icc {rho:4}: power {rej:.3f}  q {q}  active {a}  ")
    print("\n== quiet scenario: every day's credited albums x 0.3 (BRIEF's ~65 plays a week vs the log's 446)")
    for p in (0.5, 0.6):
        for share in (1.0, 0.5):
            rej, q, a, full = cell(p, 0.0, share, scale=0.3)
            print(f"  p {p} share {share}: rejected {rej:.3f}, reached 24 qualifying {full:.2f}")
    print("\n== A/A false kill: exact binomial p < 0.01 on 6 qualifying days, plus the first-pick check (independent, p < 0.01)")
    for share in (1.0, 0.5, 0.25):
        k = 0
        for _ in range(4000):
            n = []
            while len(n) < 6:
                x = rng.binomial(rng.choice(SIZES), share)
                if x >= QUAL: n.append(x)
            N = sum(n); B = rng.binomial(N, 0.5)
            k += stats.binomtest(B, N, 0.5).pvalue < 0.01
        print(f"  share {share}: credit test false kill {k/4000:.4f}; with the first-pick test at most {k/4000 + 0.01:.4f}")
    print("\n== the first report's plan for reference: ratio t, z-scale OBF |t| bounds, share 1, icc 0.02 (critic: 0.131)")
    def old(p, rho, share, reps=2000):
        rej = 0
        for _ in range(reps):
            n = rng.binomial(rng.choice(SIZES, 24), share); 
            pd_ = rng.beta(p*(1-rho)/rho, (1-p)*(1-rho)/rho, 24) if rho else np.full(24, p)
            B = rng.binomial(n, pd_)
            for Lk, bd in zip(LOOKS, [4.05, 2.86, 2.34, 2.02]):
                nn, BB = n[:Lk], B[:Lk]; k = nn > 0; nn, BB = nn[k], BB[k]
                ph = BB.sum() / nn.sum(); r = BB - ph * nn
                se = np.sqrt(len(nn) / (len(nn) - 1) * (r ** 2).sum()) / nn.sum()
                if abs((ph - .5) / max(se, 1e-9)) > bd: rej += 1; break
        return rej / reps
    print("  old plan type I on credited-album days:", old(0.5, 0.02, 1.0))
