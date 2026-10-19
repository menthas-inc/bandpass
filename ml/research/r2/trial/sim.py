"""The trial simulator shared by nullsim.py and power.py (prereg.md, common setup). Teams are global ids
0 = 012.1, 1 = rp3, 2 = pop60m. A design is a list of draft pools (each pool a set of teams drafted together); a session
uses one pool (pool 0 always, or a uniform pool for pair-per-session)."""
import itertools
import numpy as np

SIZES = np.array([128, 72, 31, 97, 6])     # credited albums per 6 h session in the log (lists.py)
RATE = 5 / 11                               # sessions per calendar day in the log
G20 = lambda p: 1 / (1 + p / 20)


def tdm(lists, k, rng):
    """Team-draft multileaving (Schuth et al. 2014): fewest picks first, ties random; returns items and teams (local)."""
    n = len(lists); ptr = [0] * n; cnt = [0] * n; out = []; team = []; placed = set()
    while len(out) < k:
        moved = False
        for t in sorted(range(n), key=lambda t: (cnt[t], rng.random())):
            if len(out) >= k: break
            src = lists[t]
            while ptr[t] < len(src) and src[ptr[t]] in placed: ptr[t] += 1
            if ptr[t] < len(src):
                out.append(src[ptr[t]]); team.append(t); placed.add(src[ptr[t]]); cnt[t] += 1; ptr[t] += 1; moved = True
        if not moved: break
    return out, team


class Pool:
    """n_drafts precomputed drafts of `teams` (global ids) over `lists` (dict team -> list), top k."""
    def __init__(self, lists, teams, k, rng, n_drafts=3000):
        self.teams = list(teams); L = [lists[t] for t in teams]
        self.union = sorted(set().union(*[set(l[:200]) for l in L]), key=str)
        idx = {a: i for i, a in enumerate(self.union)}
        I = np.full((n_drafts, k), -1); Tm = np.full((n_drafts, k), -1)
        for d in range(n_drafts):
            out, team = tdm([l[:200] for l in L], k, rng)
            I[d, :len(out)] = [idx[a] for a in out]; Tm[d, :len(out)] = [self.teams[t] for t in team]
        self.I, self.T, self.k = I, Tm, k
        # depth: per team, the deepest own-list rank (0-based) it placed in the top k, averaged over drafts
        rank = {t: {a: r for r, a in enumerate(lists[t][:200])} for t in teams}
        self.depth = {t: float(np.mean([max([rank[t][self.union[i]] for i, tt in zip(I[d], Tm[d]) if tt == t] or [-1]) for d in range(min(n_drafts, 500))])) for t in teams}


def calibrate_n1(lists, K, a_max=0.5, iters=500):
    """N1: r_i = 1 - prod_X (1 - a_X g(rank_X i)); a_X so that Q_X(K) = sum of r over X's top K are equal."""
    teams = sorted(lists); union = sorted(set().union(*[set(lists[t][:200]) for t in teams]), key=str)
    a = {t: a_max for t in teams}
    rank = {t: {x: r for r, x in enumerate(lists[t][:200])} for t in teams}
    def r_of():
        return {x: 1 - np.prod([1 - a[t] * G20(rank[t][x]) for t in teams if x in rank[t]]) for x in union}
    for _ in range(iters):
        r = r_of(); Q = {t: sum(r[x] for x in lists[t][:K]) for t in teams}; q = np.mean(list(Q.values()))
        if max(abs(Q[t] - q) for t in teams) < 1e-6 * q: break
        a = {t: a[t] * (q / Q[t]) ** 0.7 for t in teams}; m = max(a.values()); a = {t: a[t] * a_max / m for t in teams}
    r = r_of(); Q = {t: sum(r[x] for x in lists[t][:K]) for t in teams}
    return r, a, Q


def sessions(pools, r_fn, K, h, scale, ndays, reps, rng, pair_per_session=False, per_click=False):
    """-> credits (reps x S x 3), day (reps x S, calendar day of the session, inf if none), pool id (reps x S).
    r_fn(rep_rng) -> dict album -> relevance for this replicate (N2 thins per replicate)."""
    S = int(ndays * RATE + 6 * np.sqrt(ndays * RATE * (1 - RATE)) + 5)
    C = np.zeros((reps, S, 3), np.int32); day = np.full((reps, S), np.inf); pid = np.zeros((reps, S), np.int8)
    for rep in range(reps):
        r = r_fn(rng)
        W = [np.array([r.get(a, 0.0) for a in p.union] + [0.0]) for p in pools]   # index -1 -> weight 0
        d = np.flatnonzero(rng.random(ndays) < RATE)[:S]; ns = len(d); day[rep, :ns] = d
        n = rng.binomial(np.round(rng.choice(SIZES, ns) * scale).astype(int), h); n = np.minimum(n, K // 2)
        p_of = rng.integers(0, len(pools), ns) if pair_per_session else np.zeros(ns, int); pid[rep, :ns] = p_of
        for s in range(ns):
            if n[s] == 0: continue
            P = pools[p_of[s]]; w = W[p_of[s]]
            if not per_click:
                dr = rng.integers(len(P.I)); items = P.I[dr, :K]; ww = w[items]
                key = np.where(ww > 0, np.log(np.maximum(ww, 1e-300)) + rng.gumbel(size=K), -np.inf)
                pick = np.argsort(-key)[:n[s]]; pick = pick[np.isfinite(key[pick])]
                np.add.at(C[rep, s], P.T[dr, pick], 1)
            else:   # a fresh draft per click; an album credited once per session (its first click)
                got = set()
                for _ in range(n[s] * 3):
                    if len(got) >= n[s]: break
                    dr = rng.integers(len(P.I)); items = P.I[dr, :K]; ww = w[items]
                    j = rng.choice(K, p=ww / ww.sum())
                    if items[j] in got: continue
                    got.add(items[j]); C[rep, s, P.T[dr, j]] += 1
    return C, day, pid


EX = {k: np.array(list(itertools.product([-1, 1], repeat=k)), np.float32) for k in range(1, 15)}


def signflip_p(D, rng, M=20000):
    """two-sided sign-flip p per row of D (rows x k)."""
    k = D.shape[1]; Sabs = np.abs(D.sum(1))
    F = EX[k] if k in EX else rng.choice([-1.0, 1.0], size=(M, k)).astype(np.float32)
    cnt = np.zeros(len(D))
    for i in range(0, len(F), 4096):
        cnt += (np.abs(D.astype(np.float32) @ F[i:i + 4096].T) >= Sabs[:, None] - 1e-6).sum(1)
    return cnt / len(F) if k in EX else (1 + cnt) / (1 + M)


def run_tests(C, day, pid, pairs, pair_pools, q_min, cap, level, rng, looks=(10, 17), final_max=24):
    """Per pair (x, y): sessions whose pool holds both teams and whose credits (all teams of the pool) >= q_min, with
    day < cap. Looks at the 10th and 17th, final at min(24th, last before cap). Returns rej (reps x pairs) bool, sign
    (reps x pairs; +1 if x above y), look index of the first rejection (reps x pairs), n qualifying (reps x pairs)."""
    reps = C.shape[0]; P = len(pairs)
    rej = np.zeros((reps, P), bool); sign = np.zeros((reps, P)); at = np.full((reps, P), -1); nq = np.zeros((reps, P), int)
    drej = np.full((reps, P), np.inf)
    tot = C.sum(2)
    for pi, (x, y) in enumerate(pairs):
        ok = np.isin(pid, pair_pools[pi]) & (tot >= q_min) & (day < cap)
        Dall = C[:, :, x] - C[:, :, y]
        seqs = [Dall[r][ok[r]] for r in range(reps)]; dseq = [day[r][ok[r]] for r in range(reps)]
        nq[:, pi] = [len(s) for s in seqs]
        fin = np.minimum(nq[:, pi], final_max)
        last = np.array([max([l for l in looks if l <= n] or [0]) for n in nq[:, pi]])
        plan = [(li, np.where(nq[:, pi] >= kk, kk, 0)) for li, kk in enumerate(looks)] + [(len(looks), np.where(fin > last, fin, 0))]
        for li, ks in plan:
            for k in np.unique(ks[ks > 0]):
                rows = np.flatnonzero((ks == k) & ~rej[:, pi])
                if not len(rows): continue
                D = np.stack([seqs[r][:k] for r in rows])
                p = signflip_p(D, rng)
                hit = rows[p <= level]
                rej[hit, pi] = True; at[hit, pi] = li; sign[hit, pi] = np.sign(D[p <= level].sum(1))
                drej[hit, pi] = [dseq[r][k - 1] for r in hit]
    run_tests.drej = drej   # calendar day of each first rejection (inf if none); read by power.py
    return rej, sign, at, nq
