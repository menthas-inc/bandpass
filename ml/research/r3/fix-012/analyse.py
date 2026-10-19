"""r3-fix-012 tables (prereg D1 to D4) from score.py's rows. 0 calls.
    ml/bin/py research/r3/fix-012/analyse.py       -> out/tables.md
Per-case means weighted 1/pi; paired fan bootstrap 2,000 draws seed 0 (TC also fan x cutoff); R@ in points."""
import glob, os, sys
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from scipy.stats import kendalltau
from lib import evalkit as ek

D = "/work/research/r3/fix-012/out/"
GRID = (0.0, 0.1, 0.2, 0.25, 0.3, 0.4, 0.5)
MET = ["recall@100", "recall@20", "ndcg@20", "ceiling", "reached"]
L = []
say = lambda *a: (print(*a, flush=True), L.append(" ".join(str(x) for x in a)))
S = pd.read_parquet(D + "strata.parquet")
POPS = {"train uniform": ("train", "uniform"), "val uniform": ("val", "uniform"), "val R0": ("val", "R0"), "val ooe": ("val", "ooe")}


def load(mode):
    if mode == "tc":
        ps = sorted(glob.glob(D + "tc_*.parquet")); ps = [p for p in ps if not p.endswith("_w.pkl")]
        return pd.concat([pd.read_parquet(p) for p in ps]) if ps else None
    ps = [D + f"{mode}{x}.parquet" for x in ("", "_ease", "_blend") if os.path.exists(D + f"{mode}{x}.parquet")]
    return pd.concat([pd.read_parquet(p) for p in ps]) if ps else None


def per_case(R):
    M = pd.concat({n: ek.case_metrics(g).set_index(["fan", "origin"])[MET] for n, g in R.groupby("ranker")}, axis=1)
    keep = [n for n in M.columns.get_level_values(0).unique() if M[(n, "recall@100")].notna().mean() > 0.5]
    return M[keep].dropna()  # a ranker scored on part of the strata only (blend: uniform) is left out elsewhere


def pop(R, name):
    b, st = POPS[name]
    s = S[(S.bucket == b) & (S.stratum == st)]; w = dict(zip(s.fan, 1 / s.pi))
    Rs = R[R.fan.isin(w)]
    if Rs.empty:
        return None
    M = per_case(Rs)
    T = Rs.groupby(["fan", "origin"]).T.first().reindex(M.index).values if "T" in Rs else None
    return M, np.array([w[f] for f in M.index.get_level_values(0)]), T


def lev(P, n, m="recall@100"):
    M, wt, _ = P
    return 100 * (M[(n, m)].values * wt).sum() / wt.sum()


def boot(P, a, b, m="recall@100", two_way=False, n=2000, seed=0, mask=None):
    M, wt, T = P
    d = 100 * (M[(a, m)].values - (M[(b, m)].values if isinstance(b, str) else 0))
    if mask is not None:
        d, wt_, fans = d[mask], wt[mask], M.index.get_level_values(0).values[mask]; T = None if T is None else T[mask]
    else:
        wt_, fans = wt, M.index.get_level_values(0).values
    pt = (d * wt_).sum() / wt_.sum()
    fc, fi = pd.factorize(fans); rng = np.random.default_rng(seed)
    tc, ti = pd.factorize(T) if (two_way and T is not None) else (None, None)
    B = []
    for _ in range(n):
        k = np.bincount(rng.integers(0, len(fi), len(fi)), minlength=len(fi))[fc].astype(float)
        if tc is not None:
            k *= np.bincount(rng.integers(0, len(ti), len(ti)), minlength=len(ti))[tc]
        B.append((d * wt_ * k).sum() / max((wt_ * k).sum(), 1e-12))
    return pt, np.quantile(B, .025), np.quantile(B, .975)


fmt = lambda t: f"{t[0]:+.2f} [{t[1]:+.2f}, {t[2]:+.2f}]"
R = {m: load(m) for m in ("rh", "rhc", "tc", "rhfull", "shuf", "rhsub0.5", "rhsub0.25")}
P = {(m, p): pop(R[m], p) for m in ("rh", "rhc", "tc") if R[m] is not None for p in POPS}
P = {k: v for k, v in P.items() if v is not None}
say("# r3-fix-012 tables (score.py on pin crawl-20261018T183556; 0 calls)")
say("R@ in points; 95% paired fan bootstrap, 2,000 draws (TC: fan, and fan x cutoff in brackets after); weights 1/pi.")

# D2 first: b per protocol on val uniform
bsel = {}
say("\n## D2: RP3 (alpha 0.5) R@100 by b, val uniform (selection)")
for m in ("rh", "rhc", "tc"):
    if (m, "val uniform") in P:
        v = {b: lev(P[(m, "val uniform")], f"rp3b{b}") for b in GRID}
        bsel[m] = max(v, key=v.get)
        say(f"- {m}: " + ", ".join(f"b {b}: {x:.2f}" for b, x in v.items()) + f" -> b_{m} = {bsel[m]}")

say("\n## RP3 R@100 by b, train uniform (descriptive: nothing is selected here)")
for m in ("rh", "rhc", "tc"):
    if (m, "train uniform") in P:
        say(f"- {m}: " + ", ".join(f"b {b}: {lev(P[(m, 'train uniform')], f'rp3b{b}'):.2f}" for b in GRID))

# D1: levels and 012f against the best of ease1000 and RP3 at b_P
SHOW = ["012f", "012bug", "ease1000", "rp3b0.0", "rp3b0.25", "pop60m"]
for m in ("rh", "rhc", "tc"):
    if m not in bsel:
        continue
    rb = f"rp3b{bsel[m]}"
    say(f"\n## D1, {m.upper()} (RP3b* = {rb})")
    for p in POPS:
        if (m, p) not in P:
            continue
        PP = P[(m, p)]; M = PP[0]
        has = lambda n: (n, "recall@100") in M
        names = [n for n in dict.fromkeys(SHOW[:3] + [rb] + SHOW[3:]) if has(n)]
        best = max([n for n in ("ease1000", rb) if has(n)], key=lambda n: lev(PP, n))
        say(f"\n### {m.upper()} {p}: {M.index.get_level_values(0).nunique()} fans, {len(M)} cases, ceiling {lev(PP, '012f', 'ceiling'):.1f}%, best_P {best}")
        say("| ranker | R@100 | R@20 | nDCG@20 | targets ranked at all |"); say("|---|---|---|---|---|")
        for n in names:
            say(f"| {n} | {lev(PP, n):.2f} | {lev(PP, n, 'recall@20'):.2f} | {lev(PP, n, 'ndcg@20'):.2f} | {lev(PP, n, 'reached'):.1f} |")
        for a, b in dict.fromkeys((("012f", best), ("012f", "ease1000"), ("012f", rb), ("ease1000", rb), ("012f", "012bug"), ("012f", "pop60m"))):
            if a == b or not has(a) or not has(b):
                continue
            parts = []
            for met in ("recall@100", "recall@20", "ndcg@20"):
                x = f"{met.replace('recall', 'R')} {fmt(boot(PP, a, b, met))}"
                if m == "tc":
                    t2 = boot(PP, a, b, met, two_way=True); x += f" two-way [{t2[1]:+.2f}, {t2[2]:+.2f}]"
                parts.append(x)
            say(f"- {a} - {b}: " + "; ".join(parts))

# D2 on train uniform: b_RH vs b_TC under each protocol
if "rh" in bsel and "tc" in bsel and bsel["rh"] != bsel["tc"]:
    say(f"\n## D2 confirmation, train uniform: rp3b{bsel['rh']} - rp3b{bsel['tc']} (R@100)")
    for m in ("rh", "rhc", "tc"):
        if (m, "train uniform") in P:
            x = boot(P[(m, "train uniform")], f"rp3b{bsel['rh']}", f"rp3b{bsel['tc']}", two_way=m == "tc")
            say(f"- {m}: {fmt(x)}")
elif "rh" in bsel and "tc" in bsel:
    say(f"\n## D2: val selects b {bsel['rh']} under both RH and TC")

# D3 ablations, val uniform (and train uniform, descriptive)
for m in ("rh", "rhc"):
    for p in ("val uniform", "train uniform"):
        if (m, p) not in P:
            continue
        PP = P[(m, p)]
        abl = [c for c in PP[0].columns.get_level_values(0).unique() if c.startswith("012f-")]
        say(f"\n## D3, {m.upper()} {p}: variant minus 012f (012f R@100 {lev(PP, '012f'):.2f}, R@20 {lev(PP, '012f', 'recall@20'):.2f})")
        for a in abl:
            say(f"- {a}: R@100 {fmt(boot(PP, a, '012f'))}; R@20 {fmt(boot(PP, a, '012f', 'recall@20'))}")
        for x in ("rp3b0.0", "ease1000"):
            if (x, "recall@100") in PP[0]:
                say(f"- reference: {x} - 012f R@100 {fmt(boot(PP, x, '012f'))}")

# weights
import pickle
for m in ("rh", "rhc", "rhfull"):
    if os.path.exists(D + f"{m}_w.pkl"):
        w = pickle.load(open(D + f"{m}_w.pkl", "rb"))
        say(f"\n## Learned weights, {m}")
        for k in ("012f", "012bug"):
            say(f"- {k}: " + ", ".join(f"{n} {x:+.2f}" for n, x in w[k].items()))

# shuffle control
if R["shuf"] is not None and R["rh"] is not None:
    say("\n## Control: 012f trained and scored on the degree-preserving shuffled graph (val, RH cases)")
    for p in ("val uniform", "val R0"):
        A = pop(R["shuf"], p); B = P.get(("rh", p))
        if A and B:
            Ma, Mb = A[0], B[0]
            ix = Ma.index.intersection(Mb.index)
            J = pd.concat({"shuf": Ma.loc[ix, "012f"], "real": Mb.loc[ix, "012f"]}, axis=1)
            PP = (J, np.ones(len(J)) / 1.0, None)
            say(f"- {p}: 012f shuffled R@100 {lev(PP, 'shuf'):.2f} vs real {lev(PP, 'real'):.2f}; shuffled - real {fmt(boot(PP, 'shuf', 'real'))}; "
                f"rp3b0.0 shuffled {100 * Ma.loc[ix, ('rp3b0.0', 'recall@100')].mean():.2f}")

# D4 history terciles and density
if ("rh", "train uniform") in P:
    PP = P[("rh", "train uniform")]; M = PP[0]
    rb = f"rp3b{bsel['rh']}"
    hl = R["rh"].groupby(["fan", "origin"]).hist_len.first().reindex(M.index).values
    q = np.quantile(hl, [1 / 3, 2 / 3])
    terc = np.digitize(hl, q, right=True)
    say(f"\n## D4: history terciles, RH train uniform (cut points {q.tolist()} history albums)")
    for b in [x for x in ("ease1000", rb) if (x, "recall@100") in M]:
        out = []
        for t in range(3):
            out.append(f"T{t + 1} (n {int((terc == t).sum())}) {fmt(boot(PP, '012f', b, mask=terc == t))}")
        say(f"- 012f - {b}: " + "; ".join(out))
        # contrast: (top - bottom) of the paired difference, fan bootstrap
        d = 100 * (M[("012f", "recall@100")] - M[(b, "recall@100")]).values
        fans = M.index.get_level_values(0).values; fc, fi = pd.factorize(fans); rng = np.random.default_rng(0); Bs = []
        for _ in range(2000):
            k = np.bincount(rng.integers(0, len(fi), len(fi)), minlength=len(fi))[fc].astype(float)
            Bs.append((d * k * (terc == 2)).sum() / max((k * (terc == 2)).sum(), 1) - (d * k * (terc == 0)).sum() / max((k * (terc == 0)).sum(), 1))
        pt = d[terc == 2].mean() - d[terc == 0].mean()
        say(f"  top minus bottom tercile: {pt:+.2f} [{np.quantile(Bs, .025):+.2f}, {np.quantile(Bs, .975):+.2f}]")
if R["rhfull"] is not None and ("rh", "train uniform") in P:
    say("\n## D4: density, the same RH cases on the full graph (every crawled fan) vs the admissible graph, train uniform")
    A = pop(R["rhfull"], "train uniform"); B = P[("rh", "train uniform")]
    rb = f"rp3b{bsel['rh']}"
    for b in [x for x in dict.fromkeys(("ease1000", rb, "rp3b0.25")) if (x, "recall@100") in A[0]]:
        say(f"- full graph: 012f - {b} {fmt(boot(A, '012f', b))}; admissible graph: {fmt(boot(B, '012f', b))}")
    for n in ("012f", "ease1000", rb):
        if (n, "recall@100") in A[0]:
            ix = A[0].index.intersection(B[0].index)
            J = pd.concat({"full": A[0].loc[ix, n], "adm": B[0].loc[ix, n]}, axis=1)
            say(f"- {n}: full {100 * J[('full', 'recall@100')].mean():.2f} vs adm {100 * J[('adm', 'recall@100')].mean():.2f}, full - adm {fmt(boot((J, np.ones(len(J)), None), 'full', 'adm'))}")

# H5 (prereg addendum 1): the blend
say("\n## H5: BLEND = RP3 b 0.2 + 1.0 x own-band (addendum 1), R@100 / R@20 / nDCG@20")
for m in ("rh", "rhc", "tc"):
    for p in ("train uniform", "val uniform"):
        if (m, p) not in P or ("blend", "recall@100") not in P[(m, p)][0] or m not in bsel:
            continue
        PP = P[(m, p)]; rb = f"rp3b{bsel[m]}"
        best = max([n for n in ("ease1000", rb) if (n, "recall@100") in PP[0]], key=lambda n: lev(PP, n))
        say(f"- {m.upper()} {p}: blend {lev(PP, 'blend'):.2f} / {lev(PP, 'blend', 'recall@20'):.2f} / {lev(PP, 'blend', 'ndcg@20'):.2f}; best_P {best} {lev(PP, best):.2f}")
        for b in (best, "012f"):
            parts = []
            for met in ("recall@100", "recall@20", "ndcg@20"):
                x = f"{met.replace('recall', 'R')} {fmt(boot(PP, 'blend', b, met))}"
                if m == "tc":
                    t2 = boot(PP, "blend", b, met, two_way=True); x += f" two-way [{t2[1]:+.2f}, {t2[2]:+.2f}]"
                parts.append(x)
            say(f"  - blend - {b}: " + "; ".join(parts))

# D4 post hoc: fan subsamples
if ("rh", "train uniform") in P and any(R[f"rhsub{x}"] is not None for x in ("0.5", "0.25")):
    say("\n## D4 post hoc: the RH train-uniform cases on graphs with a seeded share of the non-design fans (R@100)")
    for name, Rm in (("25%", R["rhsub0.25"]), ("50%", R["rhsub0.5"]), ("100% (admissible)", R["rh"]), ("full (+12%)", R["rhfull"])):
        if Rm is None:
            continue
        A = pop(Rm, "train uniform")
        say(f"- {name}: 012f {lev(A, '012f'):.2f}, rp3b0.25 {lev(A, 'rp3b0.25'):.2f}, rp3b0.0 {lev(A, 'rp3b0.0'):.2f}; "
            f"012f - rp3b0.25 {fmt(boot(A, '012f', 'rp3b0.25'))}; R@20 {fmt(boot(A, '012f', 'rp3b0.25', 'recall@20'))}")

# Kendall tau between protocol orders
RK = ["012f", "012bug", "ease1000", "pop60m"] + [f"rp3b{b}" for b in GRID]
say("\n## Agreement: Kendall tau of the R@100 orders of " + ", ".join(RK))
for p in POPS:
    for a, b in (("rh", "tc"), ("rhc", "tc"), ("rh", "rhc")):
        if (a, p) in P and (b, p) in P:
            RK = [n for n in RK if (n, "recall@100") in P[(a, p)][0] and (n, "recall@100") in P[(b, p)][0]]
            x = [lev(P[(a, p)], n) for n in RK]; y = [lev(P[(b, p)], n) for n in RK]
            say(f"- {p}, {a} vs {b}: tau {kendalltau(x, y)[0]:+.2f}; {a}: {' > '.join(sorted(RK, key=lambda n: -lev(P[(a, p)], n))[:5])}; {b}: {' > '.join(sorted(RK, key=lambda n: -lev(P[(b, p)], n))[:5])}")
open(D + "tables.md", "w").write("\n".join(L) + "\n")
