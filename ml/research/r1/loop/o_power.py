"""O (prereg.md): what an online test can decide at the person's play rate. Measured rates from the listen log; power by
Monte Carlo for team-draft interleaving and an alternating-day A/B; off-policy effective sample size on the real SHIP rankings."""
import sys, pickle, collections
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
import lib.evalkit as ek, lib.baselines as bl
from lib.bpdata import load_export
W = pickle.load(open("/work/research/r1/loop/world.pkl", "rb"))
x = load_export()
L = x.listens.copy().rename(columns={"at": "ts"})
alb = ek.unit_of(W, "album")
L["day"] = pd.to_datetime(L.ts, unit="ms").dt.date
L["early"] = L.seconds < 30
span_days = (L.ts.max() - L.ts.min()) / ek.DAY
days = L.groupby("day").agg(n=("key", "size"), early=("early", "mean"))
print(f"plays {len(L)}, span {span_days:.1f} days, active days {len(days)}, per week {7 * len(L) / span_days:.0f}, per active day {len(L) / len(days):.0f}")
print("early-skip share", round(L.early.mean(), 3), "by day", days.early.round(3).to_dict())
# one-way ANOVA ICC of the early skip by day
k = len(days); N = len(L); n0 = (N - (days.n ** 2).sum() / N) / (k - 1)
m = L.early.mean()
msb = (days.n * (days.early - m) ** 2).sum() / (k - 1)
msw = (L.groupby("day").early.apply(lambda s: ((s - s.mean()) ** 2).sum()).sum()) / (N - k)
icc = max(0.0, (msb - msw) / (msb + (n0 - 1) * msw))
print(f"ICC(early skip | day) = {icc:.4f} (msb {msb:.3f}, msw {msw:.3f}, n0 {n0:.0f})")
# album-level outcome after a play, within 7 days (the metrics report's rule), on plays a week old by the export
bought = {}
for k_, t in W.owned.items():
    a = alb(k_); bought[a] = min(bought.get(a, 9e18), t)
wl = set(W.wished)
old = L[L.ts < L.ts.max() - 7 * ek.DAY]
old = old.assign(album=old.key.map(alb))
old["bought7"] = [(bought.get(a, 9e18) >= t) and (bought.get(a, 9e18) - t <= 7 * ek.DAY) for a, t in zip(old.album, old.ts)]
for col, name in ((old.seconds >= 30, ">=30s"), (old.seconds < 30, "<30s"), (old.outcome == "ended", "ended")):
    s = old[col]
    print(f"P(album bought within 7 d | play {name}) = {s.bought7.mean():.3f} ({int(s.bought7.sum())}/{len(s)})")
ab = old.groupby("album").agg(longest=("seconds", "max"), b=("bought7", "any"))
print(f"album level: P(bought | longest play >=60s) {ab[ab.longest >= 60].b.mean():.3f} (n={int((ab.longest >= 60).sum())}), P(bought | <60s) {ab[ab.longest < 60].b.mean():.3f} (n={int((ab.longest < 60).sum())})")

# ---------------- team-draft interleaving power (Monte Carlo)
rng = np.random.default_rng(0)
day_sizes = days.n.values
CREDIT = 1 - L.early.mean()        # a credited play: not an early skip

def sim_tdi(p, rho, share, n_days, reps=2000):
    """Each active day: plays ~ the observed day sizes x share (plays from the interleaved list); credited plays ~ CREDIT;
    B's credit share per day ~ Beta with mean p and ICC rho. Test: day-cluster t on the pooled share (two-sided 5%)."""
    from scipy import stats
    wins = 0
    for _ in range(reps):
        n = rng.binomial(rng.choice(day_sizes, n_days), share * CREDIT)
        if rho > 0:
            a = p * (1 - rho) / rho; b = (1 - p) * (1 - rho) / rho
            pd_ = rng.beta(a, b, n_days)
        else:
            pd_ = np.full(n_days, p)
        Bc = rng.binomial(n, pd_)
        keep = n > 0
        if keep.sum() < 3:
            continue
        n, Bc = n[keep], Bc[keep]
        ph = Bc.sum() / n.sum()
        # ratio-estimator variance over clusters
        r = Bc - ph * n
        se = np.sqrt(len(n) / (len(n) - 1) * (r ** 2).sum()) / n.sum()
        tstat = (ph - 0.5) / max(se, 1e-9)
        if abs(tstat) > stats.t.ppf(0.975, len(n) - 1):
            wins += 1
    return wins / reps

rows = []
for p in (0.6, 0.55):
    for rho in (0.0, 0.02, 0.05):
        for share in (1.0, 0.5, 0.25):
            need = None
            for nd in (3, 4, 6, 8, 12, 16, 24, 32, 48):
                if sim_tdi(p, rho, share, nd, 600) >= 0.8:
                    need = nd; break
            rows.append(dict(p=p, icc=rho, recs_share=share, active_days_80pct=need,
                             credited_plays=None if need is None else round(need * day_sizes.mean() * share * CREDIT)))
T = pd.DataFrame(rows)
print("\nteam-draft interleaving, active days for 80% power (two-sided 5%, day-cluster t):\n", T.to_string(index=False))

# ---------------- alternating-day A/B on the early skip (n-of-1 crossover)
def sim_ab(p0, d, rho, share, n_days, reps=1500):
    from scipy import stats
    wins = 0
    for _ in range(reps):
        arms = np.arange(n_days) % 2
        n = rng.binomial(rng.choice(day_sizes, n_days), share)
        p = np.where(arms == 1, p0 + d, p0)
        if rho > 0:
            a = p * (1 - rho) / rho; b = (1 - p) * (1 - rho) / rho
            p = rng.beta(a, b)
        y = rng.binomial(n, p)
        ok = n > 0
        r = y[ok] / n[ok]; g = arms[ok]
        if min((g == 0).sum(), (g == 1).sum()) < 2:
            continue
        if stats.ttest_ind(r[g == 1], r[g == 0]).pvalue < 0.05:
            wins += 1
    return wins / reps
ab_rows = []
for rho in (icc, 0.02):
    for share in (1.0, 0.5):
        need = None
        for nd in (4, 6, 8, 12, 16, 24, 32, 48, 64):
            if sim_ab(L.early.mean(), -0.10, rho, share, nd, 500) >= 0.8:
                need = nd; break
        ab_rows.append(dict(icc=round(rho, 4), recs_share=share, active_days_80pct=need))
print("\nalternating-day A/B, early skip 25% -> 15%:\n", pd.DataFrame(ab_rows).to_string(index=False))

# ---------------- off-policy: effective sample size on the real SHIP rankings
G = ek.as_of(W, ek.SHIP, "album")
hist = sorted({alb(k_) for k_, t in W.owned.items() if t < ek.SHIP})
H = G.hist([hist])
own = [G.ent_index[e] for e in hist if e in G.ent_index]
def top(s, k):
    s = np.asarray(s, dtype=float).copy(); s[own] = -np.inf
    return list(np.argsort(-s, kind="stable")[:k])
sp = np.asarray(bl.popularity(G, H, [-1], 60))[0]
sr = bl.rp3beta(G, H, [-1], 0.5, 0.0)[0]
K, POOL = 20, 400
tp, tr = top(sp, K), top(sr, K)
pool = top(sp, POOL)
print(f"\nSHIP rankings: |pop60 top20 & rp3 top20| = {len(set(tp) & set(tr))}; rp3 top20 inside pop60 top{POOL}: {len(set(tr) & set(pool))}")
# logging: deployed pop60 top-20, each slot replaced with prob eps by a uniform draw from the pool (logged propensity)
for eps in (0.05, 0.1, 0.2):
    pshow = {i: (1 - eps) for i in tp}
    for i in pool:
        pshow[i] = pshow.get(i, 0) + K * eps / POOL
    # independent-item IPS for the target's top-20: weight 1/pshow per target item shown; ESS per impression
    w = np.array([1 / pshow[i] if i in pshow else np.inf for i in tr])
    covered = np.isfinite(w)
    # per impression: each target item i is shown w.p. pshow[i] and then carries weight 1/pshow[i]
    ps = np.array([pshow.get(i, 0) for i in tr])
    shown_per_imp = ps.sum()
    print(f"eps {eps}: target items with support {covered.sum()}/{K}; expected target items shown per impression {shown_per_imp:.2f}; max weight {np.max(1/ps[covered]):.0f}")
