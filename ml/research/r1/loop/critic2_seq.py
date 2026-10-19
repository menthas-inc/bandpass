"""Critic 2: rerun the author's frozen plan (seq3.py, --bonf) with the 8-calendar-week cap applied to active days.
The log has 5 active days in the 11 calendar days 2026-10-07..10-17, so 8 weeks is about 25 active days, not 56."""
import sys; sys.argv.append("--bonf"); sys.path.insert(0, "/work/research/r1/loop")
import numpy as np, seq3
P3 = ((1, 2), (0, 1), (0, 2))
def run(q, share, maxdays, scale=1.0, reps=2000, pairs=P3):
    seq3.MAXDAYS = maxdays
    C, act = seq3.simulate(q, 0.0, share, reps, scale)
    lev = seq3.OBF / len(pairs); rej = np.zeros((reps, len(pairs)), bool); sign = np.zeros((reps, len(pairs)))
    for li, k in enumerate(seq3.LOOKS):
        have = ~np.isnan(C[:, k - 1, 0])
        for pi, (x, y) in enumerate(pairs):
            live = have & ~rej[:, pi]
            if not live.any(): continue
            D = C[live, :k, x] - C[live, :k, y]; hit = seq3.pvals(D) <= lev[li]
            ids = np.flatnonzero(live)[hit]; rej[ids, pi] = True; sign[ids, pi] = np.sign(D[hit].sum(1))
    reach = [(~np.isnan(C[:, k - 1, 0])).mean() for k in seq3.LOOKS]
    return rej, sign, reach
for maxd in (56, 31, 25):
    print(f"\n== max {maxd} active days")
    for name, q in {"null 1/3": (1/3, 1/3, 1/3), "012 at 0.25": (0.25, 0.375, 0.375), "P1 60/40": (1/3, 0.40, 0.2667), "anchor 0.56": (1/3, 0.373, 0.293)}.items():
        for share in (1.0, 0.5, 0.25):
            rej, sign, reach = run(q, share, maxd)
            # decision rule of amendment 2: replace if P2 (0 vs 1) or P3 (0 vs 2) rejects with 012 below
            below = (rej[:, 1] & (sign[:, 1] < 0)) | (rej[:, 2] & (sign[:, 2] < 0))
            p1win = np.where(rej[:, 0], np.where(sign[:, 0] > 0, 1, 2), 2)   # pop60m (team 2) if P1 not rejected
            shipped_pop_unbeaten = (below & (p1win == 2) & ~(rej[:, 2] & (sign[:, 2] < 0))).mean()
            print(f"  {name:12s} share {share:4}: P1/P2/P3 power {rej.mean(0).round(3).tolist()}  replace {below.mean():.3f}"
                  f"  replaced-by-pop60m-that-did-not-beat-012 {shipped_pop_unbeaten:.3f}  reach 6/12/18/24 {np.round(reach, 2).tolist()}")
print("\n== BRIEF pace (~65 plays a week: credited albums x 0.2), 25 active days")
for share in (1.0, 0.5, 0.25):
    rej, sign, reach = run((0.10, 0.45, 0.45), share, 25, 0.2)
    print(f"  port-like share {share}: power {rej.mean(0).round(3).tolist()} reach 6/12/18/24 {np.round(reach, 2).tolist()}")
    rej, sign, reach = run((0.25, 0.375, 0.375), share, 25, 0.2)
    print(f"  012 at 0.25 share {share}: power {rej.mean(0).round(3).tolist()}")
