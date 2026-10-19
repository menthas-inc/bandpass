"""Critic 1 reruns. (1) power of the frozen two-team go/no-go calculation when the per-session preference is
overdispersed (Beta-binomial, concentration kappa; kappa = inf is power.py's multinomial). (2) the two-team null at the
top-60 window with position-biased examination inside the window (PBM, exam(p) = 1/(1+p/c)).
    bin/py research/r2/trial/critic1_sim.py power|pbm <reps>"""
import sys, pickle
sys.path.insert(0, "/work/research/r2/trial")
import numpy as np, sim
MODE, REPS = sys.argv[1], int(sys.argv[2])
rng = np.random.default_rng(11)
LEVEL = 0.05 / 3

def power(q0, kappa, h, scale, weeks, cap=30):
    S = int(112 * sim.RATE + 6 * np.sqrt(112 * sim.RATE * (1 - sim.RATE)) + 5)
    C = np.zeros((REPS, S, 3), np.int32); day = np.full((REPS, S), np.inf); pid = np.zeros((REPS, S), np.int8)
    for r in range(REPS):
        d = np.flatnonzero(rng.random(112) < sim.RATE)[:S]; ns = len(d); day[r, :ns] = d
        n = np.minimum(rng.binomial(np.round(rng.choice(sim.SIZES, ns) * scale).astype(int), h), cap)
        p = np.full(ns, q0) if not np.isfinite(kappa) else rng.beta(kappa * q0, kappa * (1 - q0), ns)
        c0 = rng.binomial(n, p); C[r, :ns, 0] = c0; C[r, :ns, 2] = n - c0
    rej, sign, at, nq = sim.run_tests(C, day, pid, [(0, 2)], [[0]], 1, weeks * 7, LEVEL, rng, final_max=999)
    return (rej[:, 0] & (sign[:, 0] < 0)).mean(), rej[:, 0].mean()

if MODE == "power":
    for scale, pace in ((1.0, "logged"), (0.2, "BRIEF")):
        for h in (1.0, 0.5):
            for kappa in (np.inf, 50, 10, 3, 1):
                out = []
                for weeks in (8, 16):
                    rp, _ = power(0.40, kappa, h, scale, weeks); out.append(rp)
                _, t1 = power(0.50, kappa, h, scale, 16)
                print(f"{pace} h {h} kappa {kappa}: P(replace|0.40) 8wk {out[0]:.3f} 16wk {out[1]:.3f} | null two-sided reject 16wk {t1:.3f}", flush=True)
else:
    X = pickle.load(open("/work/research/r2/trial/lists.pkl", "rb"))
    CLICK = X["clicks"]["pre1014"] - X["engaged"]
    K = 60
    for U in ("ext", "pin"):
        LISTS = {0: X["served"], 2: X[U]["pop60m"]}
        P = sim.Pool({0: LISTS[0], 1: [], 2: LISTS[2]}, [0, 2], K, rng, 3000)
        r1, a1, Q1 = sim.calibrate_n1(LISTS, K)
        for c in (np.inf, 20, 5):
            exam = np.ones(K) if not np.isfinite(c) else 1 / (1 + np.arange(K) / c)
            w = np.array([r1.get(a, 0.0) for a in P.union] + [0.0])
            Cs = np.zeros((REPS, 60, 3), np.int32); day = np.full((REPS, 60), np.inf); pid = np.zeros((REPS, 60), np.int8)
            for r in range(REPS):
                d = np.flatnonzero(rng.random(56) < sim.RATE); ns = len(d); day[r, :ns] = d
                n = np.minimum(rng.binomial(rng.choice(sim.SIZES, ns), 0.5), K // 2)
                for s in range(ns):
                    dr = rng.integers(len(P.I)); items = P.I[dr, :K]; ww = w[items] * exam
                    key = np.where(ww > 0, np.log(np.maximum(ww, 1e-300)) + rng.gumbel(size=K), -np.inf)
                    pick = np.argsort(-key)[:n[s]]; pick = pick[np.isfinite(key[pick])]
                    np.add.at(Cs[r, s], P.T[dr, pick], 1)
            rej, sign, at, nq = sim.run_tests(Cs, day, pid, [(0, 2)], [[0]], 1, 56, LEVEL, rng)
            sh = Cs.sum((0, 1)); print(f"{U} N1 K60 h0.5 PBM c={c}: share012 {sh[0]/sh.sum():.3f} type I {rej[:,0].mean():.4f} (bound 0.05, +2SE {0.05+2*np.sqrt(.0475/REPS):.4f})", flush=True)
