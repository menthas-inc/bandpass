"""critic 2 copy of nullsim.py with weight=1 (the amendment-2 weighted statistic). H1 / H1b (prereg.md): the trial's per-pair type I under click models with equal standalone quality, on the real lists.

    ml/bin/py research/r2/trial/nullsim.py <universe ext|pin> <design 3team|2team|pairs> <reps> [per_click] [smoke]
Writes null_<universe>_<design>[_pc].csv: one row per (model, K, h, q_min, horizon, pair)."""
import sys, pickle, time
sys.path.insert(0, "/work/research/r2/trial")
import numpy as np, pandas as pd
import sim

U, DES, REPS = sys.argv[1], sys.argv[2], int(sys.argv[3])
PC, SMOKE = "per_click" in sys.argv, "smoke" in sys.argv
EQ = "eqown" in sys.argv   # exploratory (not in prereg): equal quality at the depth each team fills, K / teams
D = "/work/research/r2/trial/"
# amendment 2 options (defaults reproduce every stored run): K=<k> lists=<pkl> arm=<rp3|pop60m> caps=<d,d> final=<n> qmin=<q,..>
kw = dict(a.split("=") for a in sys.argv[4:] if "=" in a)
X = pickle.load(open(D + kw.get("lists", "lists.pkl"), "rb"))
LISTS = {0: X["served"], 1: X[U]["rp3"], 2: X[U][kw.get("arm", "pop60m")]}
CAPS = tuple((f"{c}d", int(c)) for c in kw["caps"].split(",")) if "caps" in kw else (("8wk", 56), ("uncapped", np.inf))
FINAL = int(kw.get("final", 24)); QMINS = tuple(int(v) for v in kw.get("qmin", "1,5,10").split(","))
CLICK = X["clicks"]["pre1014"] - X["engaged"]
rng = np.random.default_rng(2026)
PAIRS = {"3team": [(1, 2), (0, 1), (0, 2)], "2team": [(0, 2)], "pairs": [(1, 2), (0, 1), (0, 2)]}[DES]
TEAMS = {"3team": [[0, 1, 2]], "2team": [[0, 2]], "pairs": [[1, 2], [0, 1], [0, 2]]}[DES]
PAIR_POOLS = {"3team": [[0]] * 3, "2team": [[0]], "pairs": [[0], [1], [2]]}[DES]
LEVEL = 0.05 / 9 if DES != "2team" else 0.05 / 3
BOUND = 3 * LEVEL                       # per-pair bound over the three looks
Ks = (int(kw["K"]),) if "K" in kw else (60,) if SMOKE or PC else (60, 200) if EQ else (20, 60, 200)
Hs = (1.0,) if SMOKE or PC else (1.0, 0.5, 0.25)
MODELS = ("N1",) if PC else ("N0", "N1", "N2")


def n2_fn(K, lists):
    """N2: click-set items r = 1, else 0.02, thinned per replicate so each list's click count in its top K is equal."""
    teams = sorted(lists)
    def f(rg):
        keep = set(CLICK)
        while True:
            cnt = {t: [a for a in lists[t][:K] if a in keep] for t in teams}
            m = min(len(v) for v in cnt.values()); over = [t for t in teams if len(cnt[t]) > m]
            if not over: break
            t = max(over, key=lambda t: len(cnt[t])); lo = [u for u in teams if len(cnt[u]) == m]
            cand = [a for a in cnt[t] if not any(a in cnt[u] for u in lo)] or cnt[t]
            keep.discard(cand[rg.integers(len(cand))])
        return {a: (1.0 if a in keep else 0.02) for a in set().union(*[set(lists[t][:200]) for t in teams])}
    return f


rows = []
t0 = time.time()
for K in Ks:
    pools = [sim.Pool(LISTS, tm, K, rng, 400 if SMOKE else 3000) for tm in TEAMS]
    # the null is equal standalone quality among the teams this design compares
    active = sorted(set().union(*TEAMS)); sub = {t: LISTS[t] for t in active}
    KE = K // len(TEAMS[0]) if EQ else K
    r1, a1, Q1 = sim.calibrate_n1(sub, KE)
    shared = {a for a in set().union(*[set(l[:200]) for l in sub.values()]) if sum(a in set(l[:200]) for l in sub.values()) > 1}
    for model in MODELS:
        if model == "N0":
            if K != 60: continue
            r_fn = lambda rg: {a: 1.0 for p in pools for a in p.union}
        elif model == "N1":
            r_fn = lambda rg, r1=r1: r1
        else:
            r_fn = n2_fn(KE, sub)
        for h in Hs:
            if model == "N0" and h != 1.0: continue
            C, day, pid = sim.sessions(pools, r_fn, K, h, 1.0, 200, REPS, rng, DES == "pairs", PC)
            if kw.get("weight") == "1":   # critic 2: the adopted go statistic, D_s * w(n_s), as power.py applies it
                tot_ = C.sum(2); C = C * (1 / (1 + np.maximum(tot_ - 1, 0) / 11))[:, :, None]
            tot = C.sum((0, 1)).astype(float); share = tot / tot.sum()
            for q in QMINS:
                for hz, cap in CAPS:
                    rej, sign, at, nq = sim.run_tests(C, day, pid, PAIRS, PAIR_POOLS, q, cap, LEVEL, rng, final_max=FINAL)
                    fw = rej.any(1).mean()
                    for pi, (x, y) in enumerate(PAIRS):
                        ok = (C.sum(2) >= q) & np.isin(pid, PAIR_POOLS[pi]) & (day < cap)
                        dx = (C[:, :, x] - C[:, :, y])[ok].sum() / max(1, C[:, :, [x, y]].sum(2)[ok].sum())
                        rows.append(dict(universe=U, design=DES, model=model, K=K, h=h, q_min=q, horizon=hz, pair=f"{x}-{y}",
                                         type1=rej[:, pi].mean(), se=np.sqrt(BOUND * (1 - BOUND) / REPS), bound=BOUND,
                                         familywise=fw, drift=dx, med_qual=np.median(nq[:, pi]),
                                         share0=share[0], share1=share[1], share2=share[2],
                                         depth0=pools[0].depth.get(0, np.nan), depth1=pools[0].depth.get(1, np.nan), depth2=pools[0].depth.get(2, np.nan),
                                         a=str({k: round(v, 3) for k, v in a1.items()}), Q=str({k: round(v, 2) for k, v in Q1.items()})))
            last = rows[-1]
            print(f"K {K} {model} h {h}: shares {np.round(share, 3).tolist()} depth {pools[0].depth} | "
                  + " ".join(f"{r['pair']}:{r['type1']:.4f}" for r in rows if r['K'] == K and r['model'] == model and r['h'] == h and r['q_min'] == QMINS[-1] and r['horizon'] == CAPS[0][0])
                  + f"  [{time.time() - t0:.0f}s]", flush=True)
    # credits on shared items, N1, per team (where the draft spends its overlap)
    if not SMOKE:
        P = pools[0]; Ish = np.array([P.union[i] in shared if i >= 0 else False for i in range(len(P.union))] + [False])
        w = np.array([r1.get(a, 0) for a in P.union] + [0.0])
        for t in P.teams:
            m = P.T[:, :K] == t
            print(f"   K {K} team {t}: N1 expected relevance mass placed {(w[P.I[:, :K]] * m).sum(1).mean():.2f}, of it on shared items {(w[P.I[:, :K]] * m * Ish[P.I[:, :K]]).sum(1).mean():.2f}")
out = pd.DataFrame(rows)
sfx = "".join(f"_{k}{v.replace('.pkl', '').replace(',', '-')}" for k, v in kw.items())
out.to_csv(D + f"null_{U}_{DES}{'_pc' if PC else ''}{'_eqown' if EQ else ''}{'_smoke' if SMOKE else ''}{sfx}.csv", index=False)
