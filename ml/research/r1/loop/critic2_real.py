"""Critic 2: (a) real012.py's comparison with the loop's engaged items removed from the clicks for every arm;
(b) the three lists' overlaps; (c) three-team team-draft multileaving replayed on the real lists (served 012.1, rp3,
pop60m at 2026-10-15): credit shares against each list's standalone click count."""
import sys, io, contextlib
sys.path.insert(0, "/work/research/r1/loop")
buf = io.StringIO()
with contextlib.redirect_stdout(buf):
    import real012 as R                       # reruns the author's script, reuses its lists
import numpy as np
O, clicks, L, ek, alb, owned_T = R.O, R.clicks, R.L, R.ek, R.alb, R.owned_T
pre = {alb(k) for k in L[(L["at"] < ek.ms("2026-10-14")) & (L.seconds >= 30)].key} - owned_T
print("engaged albums:", len(R.engA))
for name, c in (("all clicks", clicks), ("plays before 2026-10-14", pre)):
    ce = c - R.engA
    print(f"{name}: {len(c)}, without engaged {len(ce)}")
    for k, v in O.items():
        print(f"  {k:13s} top200 {len(c & set(v[:200])):3d} -> without engaged {len(ce & set(v[:200])):3d};  top40 {len(c & set(v[:40]))} -> {len(ce & set(v[:40]))}")
names = list(O)
print("top-200 overlaps:", {f"{a}&{b}": len(set(O[a][:200]) & set(O[b][:200])) for i, a in enumerate(names) for b in names[i+1:]})
rng = np.random.default_rng(5)
def tdm(lists, k):
    n = len(lists); ptr = [0]*n; cnt = [0]*n; out = {}; 
    while len(out) < k:
        order = sorted(range(n), key=lambda t: (cnt[t], rng.random()))
        moved = False
        for t in order:
            if len(out) >= k: break
            src = lists[t]
            while ptr[t] < len(src) and src[ptr[t]] in out: ptr[t] += 1
            if ptr[t] < len(src):
                out[src[ptr[t]]] = t; cnt[t] += 1; ptr[t] += 1; moved = True
        if not moved: break
    return out
def replay(lists, c, k, R_=2000):
    cr = np.zeros(len(lists))
    for _ in range(R_):
        out = tdm(lists, k)
        for a in c:
            if a in out: cr[out[a]] += 1
    return cr / R_
for name, c in (("plays before 10-14", pre), ("same, without engaged", pre - R.engA)):
    for k in (200, 60):
        sh = replay([O[n] for n in names], c, k)
        alone = [len(c & set(O[n][:k])) for n in names]
        print(f"TDM replay, {name}, top {k}: expected credits {dict(zip(names, sh.round(2)))}; standalone {dict(zip(names, alone))}")
# synthetic fidelity check: A and B share half their items, C is disjoint; equal quality in isolation
print("\nsynthetic: A, B overlap 50% of top 200, C disjoint; each list's item at own rank r relevant w.p. 0.3/(1+r/20)")
res = []
for rep in range(400):
    pool = np.arange(1000); rng.shuffle(pool)
    shared = list(pool[:100]); a_only = list(pool[100:200]); b_only = list(pool[200:300]); C = list(pool[300:500])
    A = [None]*200; B = [None]*200
    idxA = sorted(rng.choice(200, 100, replace=False)); idxB = sorted(rng.choice(200, 100, replace=False))
    for j, i in enumerate(idxA): A[i] = shared[j]
    for j, i in enumerate(idxB): B[i] = shared[j]
    ia = iter(a_only); ib = iter(b_only)
    A = [x if x is not None else next(ia) for x in A]; B = [x if x is not None else next(ib) for x in B]
    p = lambda r: 0.3 / (1 + r / 20)
    rel = set()
    # relevance per item: best own rank over the lists that hold it (equal marginal quality per list position)
    best = {}
    for lst in (A, B, C):
        for r, it in enumerate(lst): best[it] = min(best.get(it, 1e9), r)
    for it, r in best.items():
        if rng.random() < p(r): rel.add(it)
    out = tdm([A, B, C], 60)
    cr = np.zeros(3)
    for it in rel:
        if it in out: cr[out[it]] += 1
    res.append(cr)
res = np.array(res); print("mean credits A, B, C in a 60-slot page:", res.mean(0).round(3), "share C", round(res[:, 2].sum() / res.sum(), 3))
