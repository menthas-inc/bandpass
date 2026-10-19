"""H2 (prereg.md): power under the calendar cap, and the A/A go/no-go calculation (H3 reruns this file unchanged with
the A/A's measured rate, recs share and session sizes passed as argv).

    ml/bin/py research/r2/trial/power.py <design 3team|2team|pairs> <reps> [rate=<s>] [sizes=a,b,c] [h=<share>] [real]
Writes power_<design>.csv."""
import sys, pickle
sys.path.insert(0, "/work/research/r2/trial")
import numpy as np, pandas as pd
import sim

DES, REPS = sys.argv[1], int(sys.argv[2])
kw = dict(a.split("=") for a in sys.argv[3:] if "=" in a)
if "rate" in kw: sim.RATE = float(kw["rate"])
if "sizes" in kw: sim.SIZES = np.array([int(v) for v in kw["sizes"].split(",")])
HS = (float(kw["h"]),) if "h" in kw else (1.0, 0.5, 0.25)
REAL = "real" in sys.argv
FINAL = int(kw.get("final", 24))
CAP = int(kw.get("cap", 10**9))   # amendment 1: at most 30 credits a session inside the top-60 window; final=999 takes every session at the cap
KAPPA = float(kw.get("kappa", "inf"))   # amendment 2: per-session 012.1 share ~ Beta(kappa q, kappa (1 - q)); inf = multinomial
WEIGHT = kw.get("weight") == "1"        # amendment 2: D_s * w(n_s), w(n) = 1 / (1 + (n - 1) / 11)
QMINS = tuple(int(v) for v in kw.get("qmin", "1,5,10").split(","))
D = "/work/research/r2/trial/"
rng = np.random.default_rng(7)
PAIRS = {"3team": [(1, 2), (0, 1), (0, 2)], "2team": [(0, 2)], "pairs": [(1, 2), (0, 1), (0, 2)]}[DES]
PAIR_POOLS = {"3team": [[0]] * 3, "2team": [[0]], "pairs": [[0], [1], [2]]}[DES]
TEAMS = {"3team": [[0, 1, 2]], "2team": [[0, 2]], "pairs": [[1, 2], [0, 1], [0, 2]]}[DES]
LEVEL = 0.05 / 9 if DES != "2team" else 0.05 / 3
SCEN3 = {"012 at 0.25": (0.25, 0.375, 0.375), "port-like 0.10": (0.10, 0.45, 0.45), "P1 60/40": (1 / 3, 0.40, 0.2667),
         "anchor 0.56": (1 / 3, 0.373, 0.293), "null": (1 / 3, 1 / 3, 1 / 3)}
SCEN2 = {"012 at 0.40": (0.40, 0, 0.60), "port-like 0.18": (0.18, 0, 0.82), "null": (0.5, 0, 0.5)}


def multinomial_sessions(q, h, scale, ndays, reps):
    """Credit-share alternative: per session n credits split multinomially by q over the session's pool's teams."""
    S = int(ndays * sim.RATE + 6 * np.sqrt(ndays * sim.RATE * (1 - sim.RATE)) + 5)
    C = np.zeros((reps, S, 3), np.int32); day = np.full((reps, S), np.inf); pid = np.zeros((reps, S), np.int8)
    for rep in range(reps):
        d = np.flatnonzero(rng.random(ndays) < sim.RATE)[:S]; ns = len(d); day[rep, :ns] = d
        n = np.minimum(rng.binomial(np.round(rng.choice(sim.SIZES, ns) * scale).astype(int), h), CAP)
        p_of = rng.integers(0, len(TEAMS), ns) if DES == "pairs" else np.zeros(ns, int); pid[rep, :ns] = p_of
        for s in range(ns):
            tm = TEAMS[p_of[s]]; qq = np.array([q[t] for t in tm]); qq = qq / qq.sum()
            if np.isfinite(KAPPA) and len(tm) == 2:
                p0 = rng.beta(KAPPA * qq[0], KAPPA * qq[1]); c0 = rng.binomial(n[s], p0); C[rep, s, tm] = (c0, n[s] - c0)
            else:
                C[rep, s, tm] = rng.multinomial(n[s], qq)
    if WEIGHT:   # w depends only on n_s, which a team swap leaves unchanged: the sign-flip stays exact
        tot = C.sum(2); C = C * (1 / (1 + np.maximum(tot - 1, 0) / 11))[:, :, None]
    return C, day, pid


def decide(rej, sign, drej):
    """The frozen rule: stop at the first day some arm has beaten 012.1; ship it, or P1's winner (pop60m if P1 has not
    rejected by then) when both have. Returns replace (bool), shipped team, decision day."""
    reps = len(rej); idx = {p: i for i, p in enumerate(PAIRS)}
    beat = {}
    for x in (1, 2):
        if (0, x) in idx:
            i = idx[(0, x)]; beat[x] = np.where(rej[:, i] & (sign[:, i] < 0), drej[:, i], np.inf)
    t = np.min(np.stack(list(beat.values())), 0)
    rep_ = np.isfinite(t)
    ship = np.full(reps, 0)
    for r in np.flatnonzero(rep_):
        R = [x for x in beat if beat[x][r] <= t[r]]
        if len(R) == 1: ship[r] = R[0]
        else:
            i = idx.get((1, 2))
            ship[r] = (1 if sign[r, i] > 0 else 2) if i is not None and rej[r, i] and drej[r, i] <= t[r] else 2
    return rep_, ship, t


rows = []
for scale, pace in ((1.0, "logged"), (0.2, "BRIEF")):
    for h in HS:
        scen = SCEN2 if DES == "2team" else SCEN3
        for name, q in scen.items():
            C, day, pid = multinomial_sessions(q, h, scale, 112, REPS)
            for q_min in QMINS:
                for weeks in (8, 12, 16):
                    rej, sign, at, nq = sim.run_tests(C, day, pid, PAIRS, PAIR_POOLS, q_min, weeks * 7, LEVEL, rng, final_max=FINAL)
                    drej = sim.run_tests.drej
                    rp, ship, t = decide(rej, sign, drej)
                    i1 = PAIRS.index((1, 2)) if (1, 2) in PAIRS else None
                    rows.append(dict(design=DES, pace=pace, h=h, scenario=name, q_min=q_min, weeks=weeks, replace=rp.mean(),
                                     ship_rp3=(ship == 1).mean(), ship_pop=(ship == 2).mean(),
                                     p1_power=rej[:, i1].mean() if i1 is not None else np.nan,
                                     any_reject=rej.any(1).mean(), med_decision_day=np.median(t[rp]) if rp.any() else np.nan,
                                     reach10=(nq.min(1) >= 10).mean(), reach17=(nq.min(1) >= 17).mean(), reach24=(nq.min(1) >= 24).mean(),
                                     med_qual=np.median(nq.min(1))))
            r = [x for x in rows if x["pace"] == pace and x["h"] == h and x["scenario"] == name and x["q_min"] == QMINS[0]]
            print(f"{pace} h {h} {name:15s} q_min {QMINS[0]} replace 8/12/16 wk: " + " ".join(f"{x['replace']:.3f}" for x in r)
                  + f"  P1 {[round(x['p1_power'], 3) for x in r]} reach10 {[round(x['reach10'], 2) for x in r]}", flush=True)
pd.DataFrame(rows).to_csv(D + f"power_{DES}{'_' + '_'.join(f'{k}{v}' for k, v in kw.items()) if kw else ''}.csv", index=False)

if REAL:
    # real-list alternative: N1 with 012.1's per-list confidence scaled down until its placed relevance share is the target
    X = pickle.load(open(D + "lists.pkl", "rb")); LISTS = {0: X["served"], 1: X["ext"]["rp3"], 2: X["ext"]["pop60m"]}
    target = 0.25 if DES != "2team" else 0.40
    for K in (60, 200):
        pools = [sim.Pool(LISTS, tm, K, rng, 2000) for tm in TEAMS]
        active = sorted(set().union(*TEAMS)); sub = {t: LISTS[t] for t in active}
        r1, a1, _ = sim.calibrate_n1(sub, K)
        rank = {t: {x: i for i, x in enumerate(sub[t][:200])} for t in active}
        def r_with(f):
            a = dict(a1); a[0] *= f
            return {x: 1 - np.prod([1 - a[t] * sim.G20(rank[t][x]) for t in active if x in rank[t]]) for x in pools[0].union}
        def share0(f):
            r = r_with(f); m = {t: 0.0 for t in active}
            for P in pools:
                w = np.array([r.get(a, 0) for a in P.union] + [0.0])
                for t in P.teams: m[t] += (w[P.I[:, :K]] * (P.T[:, :K] == t)).sum(1).mean()
            return m[0] / sum(m.values())
        lo, hi = 0.0, 1.0
        for _ in range(30):
            mid = (lo + hi) / 2; lo, hi = (mid, hi) if share0(mid) < target else (lo, mid)
        r = r_with(lo)
        for h in HS:
            C, day, pid = sim.sessions(pools, lambda rg: r, K, h, 1.0, 56, REPS, rng, DES == "pairs")
            sh = C.sum((0, 1)) / C.sum()
            for q_min in (1, 5, 10):
                rej, sign, at, nq = sim.run_tests(C, day, pid, PAIRS, PAIR_POOLS, q_min, 56, LEVEL, rng)
                rp, ship, t = decide(rej, sign, sim.run_tests.drej)
                print(f"real-list N1, 012 scaled x{lo:.3f}, K {K} h {h} q_min {q_min}: realised shares {np.round(sh, 3).tolist()} replace {rp.mean():.3f} ship rp3/pop {(ship == 1).mean():.3f}/{(ship == 2).mean():.3f}", flush=True)
