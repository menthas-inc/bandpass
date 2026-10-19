"""Prereg addendum 2 tables (A1 to A5) from r4.py's rows, EASE's lambda grid and the probe follows. 0 calls.
    ml/bin/py research/r3/fix-012/r4_an.py   -> out/tables_r4.md
Uniform fans; train confirms, val replicates. Micro rates (hits per 100 targets of a kind) for subsets, per-case
R@ means for all targets (as D1). Paired fan bootstrap 2,000 draws seed 0; TC also fan x cutoff (two-way)."""
import glob, os, sys
sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from lib import evalkit as ek

D = "/work/research/r3/fix-012/out/"
L = []
say = lambda *a: (print(*a, flush=True), L.append(" ".join(str(x) for x in a)))
S = pd.read_parquet(D + "strata.parquet"); S = S[S.stratum == "uniform"]
BK = dict(zip(S.fan, S.bucket))
KEY = ["fan", "origin", "target"]


def load(mode, pre="r4"):
    ps = sorted(glob.glob(D + f"{pre}_tc_*.parquet")) if mode == "tc" else sorted(glob.glob(D + f"{pre}_{mode}_p*.parquet"))
    ps = [p for p in ps if os.path.exists(p)]
    return pd.concat([pd.read_parquet(p) for p in ps]) if ps else None


def boot(units, d, two, n=2000, seed=0):
    """Point and 95% interval of the mean of d over units (rows with fan and, for two-way, T)."""
    fc, fi = pd.factorize(units.fan.values); rng = np.random.default_rng(seed)
    tc, ti = pd.factorize(units["T"].values) if two else (None, None)
    B = []
    for _ in range(n):
        k = np.bincount(rng.integers(0, len(fi), len(fi)), minlength=len(fi))[fc].astype(float)
        if two:
            k = k * np.bincount(rng.integers(0, len(ti), len(ti)), minlength=len(ti))[tc]
        B.append((d * k).sum() / max(k.sum(), 1e-12))
    return d.mean(), np.quantile(B, 0.025), np.quantile(B, 0.975)


fmt = lambda x: f"{x[0]:+.2f} [{x[1]:+.2f}, {x[2]:+.2f}]"


def micro(R, K, kind, names, at):
    """(units, hits per name) for targets of a kind: hit@at as 100 x 0/1."""
    X = R[R.ranker.isin(names)].merge(K[KEY + ["kind"]], on=KEY)
    X = X[X.kind == kind] if kind != "all" else X
    X["h"] = 100.0 * (X["rank"].fillna(np.inf) < at)
    P = X.pivot_table(index=KEY + (["T"] if "T" in X else []), columns="ranker", values="h", aggfunc="first").dropna().reset_index()
    return P


def cases(R, names, m="recall@100"):
    X = R[R.ranker.isin(names)]
    M = pd.concat({n: ek.case_metrics(g).set_index(["fan", "origin"])[m] for n, g in X.groupby("ranker")}, axis=1).dropna()
    M = 100 * M
    if "T" in X:
        M["T"] = X.groupby(["fan", "origin"]).T.first().reindex(M.index).values
    return M.reset_index()


def diff(P, a, b, bucket, two):
    U = P[P.fan.map(BK) == bucket]
    return fmt(boot(U, (U[a] - U[b]).values, two)), len(U)


MODES = ("rh", "rhc", "tc")
DATA = {m: (load(m), load(m, "r4kind")) for m in MODES}
DATA = {m: v for m, v in DATA.items() if v[0] is not None}
say("# Addendum 2 tables (r4.py)\n")
say("Rows per protocol:", {m: (len(v[0]), v[0].fan.nunique()) for m, v in DATA.items()})
for m, (R, K) in DATA.items():
    K2 = K[K.fan.map(BK) == "train"]
    say(f"- {m} train uniform target mix:", K2.kind.value_counts(normalize=True).round(3).to_dict(), "targets", len(K2))

say("\n## A1. Symmetric discovery test: both lists masked, in-graph new-band targets, hits per 100 targets\n")
for m, (R, K) in DATA.items():
    two = m == "tc"
    for at in (100, 20):
        P = micro(R, K, "new", ["012f|m", "rp3b0.2|m", "rp3b0.1|m", "rp3b0.25|m", "012f", "rp3b0.2"], at)
        for bk in ("train", "val"):
            U = P[P.fan.map(BK) == bk]
            lv = {n: round(U[n].mean(), 2) for n in ["012f|m", "rp3b0.2|m", "rp3b0.1|m", "rp3b0.25|m", "012f", "rp3b0.2"]}
            say(f"- {m} {bk} @{at} (n {len(U)}): levels {lv}; RP3 b0.2|m - 012f|m {diff(P, 'rp3b0.2|m', '012f|m', bk, two)[0]}"
                + (f" (two-way)" if two else "") + f"; RP3 b0.1|m - 012f|m {diff(P, 'rp3b0.1|m', '012f|m', bk, two)[0]}")
    X = R[R.ranker.isin(["012f|m", "rp3b0.2|m", "012rr|m", "012rr0|m"])].merge(K[KEY + ["kind"]], on=KEY)
    X = X[(X.kind == "new") & (X.fan.map(BK) == "train")]
    say(f"- {m} train: share of new-band targets ranked at all:", (100 * X.groupby("ranker")["rank"].apply(lambda s: s.notna().mean())).round(1).to_dict())

say("\n## A2. 012 as a reranker over RP3 b 0.2's top 3,000\n")
for m, (R, K) in DATA.items():
    two = m == "tc"
    for met in ("recall@100", "recall@20"):
        C = cases(R, ["012rr", "012rr0", "rp3b0.2", "012f", "blend"], met)
        for bk in ("train", "val"):
            U = C[C.fan.map(BK) == bk]
            say(f"- {m} {bk} all targets {met} (cases {len(U)}): levels", {n: round(U[n].mean(), 2) for n in ["012rr", "012rr0", "rp3b0.2", "012f", "blend"]},
                "| 012rr - RP3", diff(C, "012rr", "rp3b0.2", bk, two)[0], "| 012rr0 - RP3", diff(C, "012rr0", "rp3b0.2", bk, two)[0],
                "| 012rr - 012f", diff(C, "012rr", "012f", bk, two)[0])
    for at in (100, 20):
        P = micro(R, K, "new", ["012rr|m", "012rr0|m", "rp3b0.2|m"], at)
        for bk in ("train", "val"):
            say(f"- {m} {bk} masked new-band @{at}: 012rr|m - RP3|m", diff(P, "012rr|m", "rp3b0.2|m", bk, two)[0], "| 012rr0|m - RP3|m", diff(P, "012rr0|m", "rp3b0.2|m", bk, two)[0])

say("\n## A3. Equal tuning budget (selection on val uniform by R@100, then train uniform)\n")
for m, (R, K) in DATA.items():
    two = m == "tc"
    Gr = load(m, "r4grid")
    eas = sorted(glob.glob(D + (f"tc_*_ease*.parquet" if m == "tc" else f"{m}_ease*.parquet")))
    E = pd.concat([pd.read_parquet(p) for p in eas]) if eas else None
    if E is not None:
        E = E[E.fan.isin(BK)]
    A = pd.concat([x for x in (Gr, E, R[R.ranker.isin(["012f", "blend"])]) if x is not None])
    C = cases(A, sorted(A.ranker.unique()))
    V = C[C.fan.map(BK) == "val"]; Tn = C[C.fan.map(BK) == "train"]
    base = [n for n in C.columns if n.startswith("rp3a") or n.startswith("ease")]
    lv = V[base].mean().sort_values(ascending=False)
    say(f"- {m}: val best five", lv.head(5).round(2).to_dict(), "| EASE on val", {n: round(V[n].mean(), 2) for n in base if n.startswith("ease")})
    best = lv.index[0]; bR = lv[[n for n in base if n.startswith("rp3a")]].idxmax()
    bE = lv[[n for n in base if n.startswith("ease")]].idxmax() if any(n.startswith("ease") for n in base) else None
    say(f"  - chosen: best {best}, best RP3 {bR}, best EASE {bE}; train levels", {n: round(Tn[n].mean(), 2) for n in {best, bR, bE, "rp3a0.5b0.2", "012f", "blend"} if n})
    cand = [n for n in (bR, bE) if n]
    tb = max(cand, key=lambda n: Tn[n].mean())  # the baseline gets the benefit of the choice on train, as D1
    say(f"  - train: D1 re-judged 012f - {tb}", diff(C, "012f", tb, "train", two)[0], f"| H5 re-judged blend - {tb}", diff(C, "blend", tb, "train", two)[0],
        f"| tuned {bR} - rp3a0.5b0.2", diff(C, bR, "rp3a0.5b0.2", "train", two)[0])

say("\n## A4. The own-band list: known-band targets, hits@20 per 100 targets\n")
OBN = ["ob", "ob_new", "ob_pop", "ob_cnt", "rp3b0.2", "blend"]
for m, (R, K) in DATA.items():
    two = m == "tc"
    for at in (20, 100):
        P = micro(R, K, "known", OBN, at)
        for bk in ("val", "train"):
            U = P[P.fan.map(BK) == bk]
            say(f"- {m} {bk} @{at} (n {len(U)}):", {n: round(U[n].mean(), 2) for n in OBN})
        V = P[P.fan.map(BK) == "val"]; tv = max(["ob_new", "ob_pop", "ob_cnt"], key=lambda n: V[n].mean())
        say(f"  - train @{at}: OB - best trivial on val ({tv})", diff(P, "ob", tv, "train", two)[0], "| OB - RP3 b0.2", diff(P, "ob", "rp3b0.2", "train", two)[0],
            "| OB - ob_new", diff(P, "ob", "ob_new", "train", two)[0])

# feed-exposure split (TC): band followed before the cart, among the 300 probe fans
F = pd.read_csv(D + "follows_probe.csv")
F["t"] = pd.to_datetime(F.date_followed, format="%d %b %Y %H:%M:%S GMT", utc=True, errors="coerce").astype("int64") // 1_000_000
trunc = set(F[F.more_available == 1].fan)
fol = {(f, b): t for f, b, t in zip(F.fan, F.band, F.t) if isinstance(b, str) and b}
if "tc" in DATA:
    R, K = DATA["tc"]
    P = micro(R, K, "known", OBN, 20).merge(K[KEY + ["band"]], on=KEY)
    P = P[P.fan.isin(set(F.fan))]
    def st(f, o, b):
        t = fol.get((f, b))
        if t is not None:
            return "followed" if t < o else "followed after"
        return "unknown" if f in trunc else "not followed"
    P["fs"] = [st(f, o, b) for f, o, b in zip(P.fan, P.origin, P.band)]
    say(f"\n- TC probe fans (train and val, {P.fan.nunique()} fans with a known-band target): known-band targets by follow state", P.fs.value_counts().to_dict())
    for grp, U in (("all known-band", P), ("followed before", P[P.fs == "followed"]), ("not followed before (incl. after)", P[P.fs.isin(["not followed", "followed after"])])):
        if len(U):
            say(f"  - {grp} (n {len(U)}, fans {U.fan.nunique()}): levels", {n: round(U[n].mean(), 2) for n in ["ob", "ob_new", "rp3b0.2"]},
                "| OB - RP3", fmt(boot(U, (U.ob - U["rp3b0.2"]).values, True)), "| OB - ob_new", fmt(boot(U, (U.ob - U.ob_new).values, True)))

say("\n## A5. Layout at equal slots: TWO (RP3|m 80 + OB 20; 16 + 4) against BLEND\n")
for m, (R, K) in DATA.items():
    two = m == "tc"
    for name, met, at in (("two100", "recall@100", 100), ("two20", "recall@20", 20)):
        C = cases(R, [name, "blend", "rp3b0.2"], met)
        for bk in ("train", "val"):
            U = C[C.fan.map(BK) == bk]
            say(f"- {m} {bk} all targets {met}: levels", {n: round(U[n].mean(), 2) for n in [name, "blend", "rp3b0.2"]}, f"| {name} - blend", diff(C, name, "blend", bk, two)[0],
                f"| {name} - RP3", diff(C, name, "rp3b0.2", bk, two)[0])
        for kind in ("new", "known"):
            P = micro(R, K, kind, [name, "blend"], at)
            say(f"  - {m} train {kind}-band @{at}: {name} - blend", diff(P, name, "blend", "train", two)[0], "levels", {n: round(P[P.fan.map(BK) == 'train'][n].mean(), 2) for n in [name, 'blend']})

open(D + "tables_r4.md", "w").write("\n".join(L) + "\n")
