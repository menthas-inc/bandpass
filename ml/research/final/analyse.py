"""The locked bucket's tables, as manifest.md registers them. 0 calls.
    ml/bin/py research/final/analyse.py   -> research/final/out/tables.md
Per-case R@ in points, weighted 1/pi; paired fan bootstrap 2,000 draws seed 0 (TC and A1 under TC: fan x cutoff);
95% and Bonferroni 99% (five registered comparisons)."""
import glob, os, sys
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from scipy.stats import kendalltau
from lib import evalkit as ek

O = "/work/research/final/out/"; FX = "/work/research/r3/fix-012/out/"
MET = ["recall@100", "recall@20", "ndcg@20", "ceiling"]
L = []
say = lambda *a: (print(*a, flush=True), L.append(" ".join(str(x) for x in a)))
S = pd.read_parquet(O + "strata.parquet")
VP = pd.read_csv(O + "valpick.csv").set_index(["protocol", "stratum"]).best.to_dict()
BEST = lambda p, st: VP[(p, st)] if p != "tc" or st == "uniform" else VP[("tc", "uniform")]
KEY = ["fan", "origin", "target"]


def load(mode):
    if mode == "tc":
        ps = [p for p in glob.glob(O + "tc_*.parquet") if not p.endswith("_kind.parquet")]
        ks = glob.glob(O + "tc_*_kind.parquet")
    else:
        ps = [O + f"{mode}.parquet", O + f"{mode}_ease.parquet"]; ks = [O + f"{mode}_kind.parquet"]
    ps = [p for p in ps if os.path.exists(p)]; ks = [k for k in ks if os.path.exists(k)]
    if not ps:
        return None, None
    return pd.concat([pd.read_parquet(p) for p in ps]), (pd.concat([pd.read_parquet(k) for k in ks]) if ks else None)


def per_case(R):
    M = pd.concat({n: ek.case_metrics(g).set_index(["fan", "origin"])[MET] for n, g in R.groupby("ranker")}, axis=1).dropna()
    if "T" in R:
        M[("T", "")] = R.groupby(["fan", "origin"]).T.first().reindex(M.index).values
    return M


def strat(M, st):
    s = S[S.stratum == st]; w = dict(zip(s.fan, 1 / s.pi))
    f = M.index.get_level_values(0)
    return M[f.isin(w)], np.array([w[x] for x in f[f.isin(w)]])


def boot(units_fan, d, wt, T=None, n=2000, seed=0):
    """Weighted mean of d with fan (and, given T, cutoff) bootstrap: point, 95%, 99%."""
    fc, fi = pd.factorize(units_fan); rng = np.random.default_rng(seed)
    tc, ti = pd.factorize(T) if T is not None else (None, None)
    B = []
    for _ in range(n):
        k = np.bincount(rng.integers(0, len(fi), len(fi)), minlength=len(fi))[fc].astype(float)
        if T is not None:
            k = k * np.bincount(rng.integers(0, len(ti), len(ti)), minlength=len(ti))[tc]
        k = k * wt
        B.append((d * k).sum() / max(k.sum(), 1e-12))
    pt = (d * wt).sum() / wt.sum()
    return pt, np.quantile(B, .025), np.quantile(B, .975), np.quantile(B, .005), np.quantile(B, .995)


f95 = lambda x: f"{x[0]:+.2f} [{x[1]:+.2f}, {x[2]:+.2f}]"
f99 = lambda x: f"{x[0]:+.2f} [{x[1]:+.2f}, {x[2]:+.2f}] (99%: [{x[3]:+.2f}, {x[4]:+.2f}])"


def delta(M, wt, a, b, m="recall@100", two=False):
    d = 100 * (M[(a, m)].values - M[(b, m)].values)
    return boot(M.index.get_level_values(0).values, d, wt, M[("T", "")].values if two else None)


def lev(M, wt, n, m="recall@100"):
    return 100 * (M[(n, m)].values * wt).sum() / wt.sum()


say("# The locked bucket, opened once (manifest.md, sha256 dc098ab9...)\n")
say("Pin crawl-20261018T183556; fix-012's ego graph; locked-bucket fans; R@ in points, weighted 1/pi. 0 calls.\n")
P = {}
for mode in ("rh", "rhc", "tc", "rhc5k"):
    R, K = load(mode)
    if R is None:
        say(f"- {mode}: no rows"); continue
    P[mode] = (R, K, per_case(R))
VAL = {}  # val levels (uniform) of the rankers fix-012 stored, for the transfer tau


def val_levels(mode):
    s = pd.read_parquet(FX + "strata.parquet"); s = s[(s.bucket == "val") & (s.stratum == "uniform")]
    if mode == "tc":
        ps = glob.glob(FX + "tc_*.parquet")
    else:
        ps = [FX + f"{mode}{x}.parquet" for x in ("", "_ease", "_ease300", "_blend")]
    R = pd.concat([pd.read_parquet(p) for p in ps if os.path.exists(p) and not p.endswith("_w.pkl")])
    R = R.assign(ranker=R.ranker.replace({"ease": "ease1000"}))
    R = R[R.fan.isin(set(s.fan)) & R.ranker.isin(["pop60m", "rp3b0.0", "rp3b0.1", "rp3b0.2", "rp3b0.25", "012f", "ease300", "ease1000", "blend"])]
    M = per_case(R)
    return {n: 100 * M[(n, "recall@100")].mean() for n in M.columns.get_level_values(0).unique() if n != "T"}


for mode, (R, K, M) in P.items():
    two = mode == "tc"
    say(f"\n## {mode.upper()}{' (two-way fan x cutoff intervals)' if two else ''}\n")
    names = [n for n in M.columns.get_level_values(0).unique() if n != "T" and not n.endswith("|m")]
    for st in ("uniform", "R0", "ooe"):
        Ms, wt = strat(M, st)
        if len(Ms) == 0:
            continue
        bb = BEST(mode.replace("5k", ""), st) if mode != "rhc5k" else "012f"
        say(f"### {st}: {Ms.index.get_level_values(0).nunique()} fans, {len(Ms)} cases, ceiling {lev(Ms, wt, names[0], 'ceiling'):.1f}; best baseline (val pick) {bb}")
        say("| ranker | R@100 | R@20 | nDCG@20 | R@100 minus " + bb + " |")
        say("| --- | --- | --- | --- | --- |")
        for n in sorted(names, key=lambda n: -lev(Ms, wt, n)):
            dd = f95(delta(Ms, wt, n, bb, two=two)) if (bb, "recall@100") in Ms and n != bb else ""
            say(f"| {n} | {lev(Ms, wt, n):.2f} | {lev(Ms, wt, n, 'recall@20'):.2f} | {lev(Ms, wt, n, 'ndcg@20'):.2f} | {dd} |")
    if mode != "rhc5k":
        try:
            V = val_levels(mode); Ms, wt = strat(M, "uniform")
            sh = [n for n in V if (n, "recall@100") in Ms]
            tau = kendalltau([V[n] for n in sh], [lev(Ms, wt, n) for n in sh])
            say(f"\n- Transfer, val order vs locked order (uniform, R@100, {len(sh)} rankers {sh}): Kendall tau {tau.statistic:+.2f} (p {tau.pvalue:.2f})")
        except Exception as e:  # noqa: BLE001 (a missing val file only drops the tau)
            say(f"- transfer tau not computed: {e}")

say("\n## Registered comparisons\n")


def micro_new(R, K, names, at):
    X = R[R.ranker.isin(names)].merge(K[KEY + ["kind"]], on=KEY)
    X = X[X.kind == "new"].copy(); X["h"] = 100.0 * (X["rank"].fillna(np.inf) < at)
    idx = KEY + (["T"] if "T" in X else [])
    return X.pivot_table(index=idx, columns="ranker", values="h", aggfunc="first").dropna().reset_index()


uni = set(S[S.stratum == "uniform"].fan)
say("### C1, discovery (fix-012 A1): rp3b0.2|m minus 012f|m, hits per 100 in-graph new-band targets, locked uniform")
for mode in ("tc", "rh", "rhc"):
    if mode not in P or P[mode][1] is None:
        continue
    R, K, _ = P[mode]
    for at in (100, 20):
        X = micro_new(R, K, ["rp3b0.2|m", "012f|m", "rp3b0.1|m"], at); X = X[X.fan.isin(uni)]
        x = boot(X.fan.values, (X["rp3b0.2|m"] - X["012f|m"]).values, np.ones(len(X)), X["T"].values if mode == "tc" else None)
        say(f"- {mode} @{at}: {len(X)} targets, {X.fan.nunique()} fans; levels rp3b0.2|m {X['rp3b0.2|m'].mean():.2f}, 012f|m {X['012f|m'].mean():.2f}, rp3b0.1|m {X['rp3b0.1|m'].mean():.2f}; delta {f99(x)}"
            + (f" -> **{'survives' if x[1] > 0 else 'does not survive'}** (TC lower bound > 0)" if mode == "tc" and at == 100 else ""))


def cmp(mode, st, a, b=None, two=None):
    if mode not in P:
        return None
    M = P[mode][2]; Ms, wt = strat(M, st)
    b = b or (BEST(mode, st) if mode != "rhc5k" else "012f")
    if (a, "recall@100") not in Ms or (b, "recall@100") not in Ms:
        return None
    return delta(Ms, wt, a, b, two=mode == "tc" if two is None else two), b


say("\n### C2, RRF(012f, iALS) minus the best baseline (embed A5.8), R@100")
c = {k: cmp(*k, "rrf012ials") for k in [("rhc", "uniform"), ("tc", "uniform"), ("rhc", "ooe"), ("rhc", "R0"), ("rh", "uniform"), ("rh", "R0"), ("rh", "ooe")]}
for k, v in c.items():
    say(f"- {k[0]} {k[1]} vs {v[1]}: {f99(v[0])}" if v else f"- {k}: missing")
if all(c[k] for k in [("rhc", "uniform"), ("tc", "uniform"), ("rhc", "ooe"), ("rhc", "R0")]):
    kills = [c[("rhc", "uniform")][0][1] < 0.5, c[("tc", "uniform")][0][0] <= 0, c[("rhc", "ooe")][0][1] < -1.0, c[("rhc", "R0")][0][1] <= -0.5]
    say(f"- kills (RHC uniform LB < +0.5, TC point <= 0, RHC ooe LB < -1, RHC R0 LB <= -0.5): {kills} -> **{'killed' if any(kills) else 'survives'}**")

say("\n### C3, the 5,000-fan graph (extension Normal), RHC, locked uniform")
a = cmp("rhc5k", "uniform", "rrf012ials", "012f"); b_ = cmp("rhc5k", "uniform", "rrf012ials", "rrf012rp3")
if a:
    say(f"- RRF(012f, iALS) minus 012f: {f99(a[0])} -> **{'killed for the shipped size' if a[0][0] < 0.5 and a[0][1] <= 0 else 'not killed'}**")
if b_:
    say(f"- RRF(012f, iALS) minus RRF(012f, rp3): {f99(b_[0])} -> iALS increment **{'material' if b_[0][0] >= 0.5 and b_[0][1] > 0 else 'not material'}**")
for x in ("rrf012rp3", "rp3b0.25", "ease1000", "blend"):
    v = cmp("rhc5k", "uniform", x, "012f")
    if v:
        say(f"- {x} minus 012f (beside): {f95(v[0])}")
for st in ("R0", "ooe"):
    v = cmp("rhc5k", st, "rrf012ials", "012f")
    if v:
        say(f"- {st}: RRF(012f, iALS) minus 012f {f95(v[0])}")

say("\n### C5, BLEND minus the best baseline, R@100, locked uniform")
v1, v2 = cmp("rhc", "uniform", "blend"), cmp("tc", "uniform", "blend")
for nm, v in (("rhc", v1), ("tc", v2), ("rh", cmp("rh", "uniform", "blend"))):
    if v:
        say(f"- {nm} vs {v[1]}: {f99(v[0])}")
if v1 and v2:
    say(f"- **{'holds' if v1[0][1] > 0 and v2[0][0] > 0 else 'does not hold'}** (RHC LB > 0 and TC point > 0)")

say("\n### Protocol agreement on locked uniform (R@100 orders over shared rankers)")
orders = {}
for mode in ("rh", "rhc", "tc"):
    if mode in P:
        Ms, wt = strat(P[mode][2], "uniform")
        orders[mode] = {n: lev(Ms, wt, n) for n in Ms.columns.get_level_values(0).unique() if n != "T" and not n.endswith("|m")}
for a_, b2 in (("rh", "tc"), ("rhc", "tc"), ("rh", "rhc")):
    if a_ in orders and b2 in orders:
        sh = sorted(set(orders[a_]) & set(orders[b2]))
        t = kendalltau([orders[a_][n] for n in sh], [orders[b2][n] for n in sh])
        say(f"- {a_} vs {b2}, {len(sh)} rankers: tau {t.statistic:+.2f} (p {t.pvalue:.2f})")

# C4, forward at s
fp = O + "fwd_locked.parquet"
if os.path.exists(fp):
    R = pd.read_parquet(fp)
    Sp = pd.read_parquet(O + "spec_fwd_locked.parquet")
    BM = pd.read_parquet("/work/research/r3/break-graph/out/bandmap.parquet").set_index("ent").band.to_dict()
    hb = {int(f): {BM.get(e) for e in h} - {None} for f, h in zip(Sp.fan, Sp.history)}
    R["rep"] = [BM.get(t) in hb.get(int(f), set()) for f, t in zip(R.fan, R.target)]
    say("\n### C4, forward at the cart's start (break-graph B5), locked uniform")
    for lab, X in (("band-new targets", R[~R.rep]), ("all targets", R)):
        M = per_case(X); wt = np.ones(len(M))
        x = delta(M, wt, "rp3@s", "pop7@s"); x20 = delta(M, wt, "rp3@s", "pop7@s", "recall@20")
        say(f"- {lab}: {M.index.get_level_values(0).nunique()} fans, ceiling {lev(M, wt, 'rp3@s', 'ceiling'):.1f}; rp3@s {lev(M, wt, 'rp3@s'):.2f}, pop7@s {lev(M, wt, 'pop7@s'):.2f}, merge50@s {lev(M, wt, 'merge50@s'):.2f}, rp3@today {lev(M, wt, 'rp3@today'):.2f}")
        say(f"  - rp3@s minus pop7@s: R@100 {f99(x)}; R@20 {f95(x20)}"
            + (f" -> **{'survives' if x[1] > 0 else 'does not survive'}**{' (R@100 only)' if x[1] > 0 and x20[1] <= 0 else ''}" if lab.startswith("band") else ""))
        for o in ("merge50@s", "own", "RP3*@s"):
            say(f"  - rp3@s minus {o}: {f95(delta(M, wt, 'rp3@s', o))}")
        say(f"  - rp3@today minus rp3@s (later data): {f95(delta(M, wt, 'rp3@today', 'rp3@s'))}")
else:
    say("\n### C4: no rows yet")
open(O + "tables.md", "w").write("\n".join(L) + "\n")

# Post hoc (after the registered comparisons were read): the fusion and BLEND against the fixed 012, every graph.
L.append("\n## Post hoc, labelled: RRF(012f, rp3) and BLEND minus 012f\n")
for mode in ("rh", "rhc", "tc", "rhc5k"):
    for st in ("uniform", "R0", "ooe"):
        for a_ in ("rrf012rp3", "blend"):
            v = cmp(mode, st, a_, "012f")
            if v:
                say(f"- {mode} {st}: {a_} minus 012f {f95(v[0])}")
open(O + "tables.md", "w").write("\n".join(L) + "\n")
