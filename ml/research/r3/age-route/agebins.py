"""H0: the parents' paired deltas by first-sale age bin (age of the target's first dated edge in G before T).
    ml/bin/py research/r3/age-route/agebins.py <rows dir> <strata parquet> [out.md]
Rows: rescore.py-shaped (ranker, fan, origin, target, rank, first_edge; TC rows carry T). Micro R@100 over in-bin targets,
uniform val by default, cluster bootstrap by fan (TC also fan x cutoff)."""
import glob, sys
import numpy as np, pandas as pd
DAY = 86_400_000
BINS = [(0, 14), (14, 30), (30, 60), (60, 90), (90, 365), (365, 1e9)]
PAIRS = [("pop60m", "ease1000"), ("pop60m", "RP3*"), ("pop60m", "rp3"), ("pop2", "ease1000"), ("pop2", "rp3"),
         ("012s-nofill", "ease1000"), ("RP3*", "rp3"), ("pop2", "pop60m")]


def load(d):
    out = {}
    for m in ("rh", "rhc"):
        p = f"{d}/{m}.parquet"
        if glob.glob(p):
            R = pd.read_parquet(p); R["T"] = R.origin; out[m] = R
    tc = sorted(glob.glob(f"{d}/tc_*.parquet"))
    if tc:
        out["tc"] = pd.concat([pd.read_parquet(p) for p in tc])
    for R in out.values():
        R["age"] = (R["T"] - R.first_edge) / DAY
        R["hit"] = R["rank"].astype(float).fillna(np.inf) < 100
        R["hit20"] = R["rank"].astype(float).fillna(np.inf) < 20
    return out


def cmp(R, a, b, two_way=False, col="hit", boot=2000, seed=0):
    A = R[R.ranker == a].sort_values(["fan", "origin", "target"]); B = R[R.ranker == b].sort_values(["fan", "origin", "target"])
    assert (A[["fan", "origin", "target"]].values == B[["fan", "origin", "target"]].values).all()
    if not len(A):
        return None
    d = A[col].values.astype(float) - B[col].values.astype(float)
    fc, fi = pd.factorize(A.fan.values); rng = np.random.default_rng(seed)
    S = np.bincount(fc, d, len(fi)); N = np.bincount(fc, minlength=len(fi)).astype(float)
    if two_way:
        tc, ti = pd.factorize(A["T"].values)
        key = fc * len(ti) + tc
        S2 = np.bincount(key, d, len(fi) * len(ti)).reshape(len(fi), len(ti)); N2 = np.bincount(key, minlength=len(fi) * len(ti)).reshape(len(fi), len(ti)).astype(float)
    Bs = []
    for _ in range(boot):
        k = np.bincount(rng.integers(0, len(fi), len(fi)), minlength=len(fi)).astype(float)
        if two_way:
            kt = np.bincount(rng.integers(0, len(ti), len(ti)), minlength=len(ti)).astype(float)
            W = np.outer(k, kt); Bs.append((S2 * W).sum() / max((N2 * W).sum(), 1))
        else:
            Bs.append((S * k).sum() / max((N * k).sum(), 1))
    return 100 * d.mean(), 100 * np.quantile(Bs, .025), 100 * np.quantile(Bs, .975), len(A), int(A[col].sum()), int(B[col].sum())


if __name__ == "__main__":
    d, sp = sys.argv[1], sys.argv[2]
    S = pd.read_parquet(sp); uni = set(S[S.stratum == "uniform"].fan)
    from_ = lambda f: f if "bucket" not in S else f
    L = []
    say = lambda *a: (print(*a), L.append(" ".join(map(str, a))))
    for m, R in load(d).items():
        R = R[R.fan.isin(uni)]
        say(f"\n## {m.upper()} uniform: {R.fan.nunique()} fans, {int((R.ranker == 'pop60m').sum())} targets; in G {int(((R.ranker == 'pop60m') & R.first_edge.notna()).sum())}")
        say("| bin (days) | targets | " + " | ".join(f"{a} - {b}" for a, b in PAIRS) + " |")
        say("|---" * (len(PAIRS) + 2) + "|")
        for lo, hi in BINS:
            sub = R[(R.age > lo) & (R.age <= hi)] if lo else R[(R.age >= 0) & (R.age <= hi)]
            cells = []
            for a, b in PAIRS:
                c = cmp(sub, a, b, two_way=(m == "tc"))
                cells.append("" if c is None else f"{c[0]:+.1f} [{c[1]:+.1f}, {c[2]:+.1f}] ({c[4]}:{c[5]})")
            say(f"| ({lo:g}, {hi:g}] | {int((sub.ranker == 'pop60m').sum())} | " + " | ".join(cells) + " |")
    if len(sys.argv) > 3:
        open(sys.argv[3], "w").write("\n".join(L) + "\n")
