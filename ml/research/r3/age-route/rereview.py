"""Critique 1's demanded tests (prereg addendum 2): coldmix fit forward in time, the product comparisons (the New tab as
extra exposure: K-P1; taking slots: K-P3), coldmix vs ownband at the tab's size (K-P2), a real no-band ablation and the
not-owned-band targets (K-P4), the whole EASE family in the best parent. B 60, uniform val. 0 calls.
    ml/bin/py research/r3/age-route/rereview.py tc|rh|rhc      -> out/rereview_<mode>.md
Fits: TC forward only (val cutoff T <- train carts whose 33-day window closed by T; cutoff 1 has no model and is left
out for every ranker). RH/RHC: the TC train fit (every TC window closed by 2026-10-04, before RH's T); RH also an
RH-fitted model when out/rh_train_pool.* exists (no EASE features: that run has none)."""
import glob, hashlib, sys
sys.path.insert(0, "/work/research/r3/age-route")
import numpy as np, pandas as pd, lightgbm as lgb
from lib_an import boot_diff, level, fmt, D

mode = sys.argv[1]; B = 60; DAY = 86_400_000; WIN = 33 * DAY
SKIP = {"case", "ent", "label", "fan", "origin", "T", "bucket", "cid", "age", "followed", "popall"}
NOBAND = ["012", "coband", "colabel", "ownband", "ownlabel"]
PAR = ["pop60m", "pop2", "rp3", "RP3*", "rp3b5", "ease300", "ease1000", "ease3000", "ease10000", "012"]
S = pd.read_parquet(D + "strata_full.parquet"); uni = set(S[S.stratum == "uniform"].fan)
bk = lambda f: (lambda h: "train" if h < 60 else "val" if h < 80 else "locked")(int(hashlib.md5(f"bandpass-r0-bucket:{int(f)}".encode()).hexdigest(), 16) % 100)
rng = np.random.default_rng(0)


def load(paths, want):
    """pool rows of bucket `want` (train | val), top-200 filtered as coldmix.py, age <= B; plus the unfiltered label rows."""
    parts, labs = [], []
    for p in paths:
        X = pd.read_parquet(p).drop(columns=["case", "popall"], errors="ignore")
        X = X[X.fan.isin(uni) & (X.fan.map(bk).values == want)]
        if not len(X):
            continue
        X = X.astype({c: np.float32 for c in X.columns if X[c].dtype == np.float64 and c != "age"})
        labs.append(X[X.label.values & (X.age.values <= B)])
        cid = pd.factorize(pd.Series(list(zip(X.fan, X.origin))))[0]
        keep = np.zeros(len(X), bool)
        for n in [c for c in X.columns if c not in SKIP]:
            v = X[n].where(X[n] > 0)
            keep |= (v.groupby(cid).rank(ascending=False, method="first") <= 200).fillna(False).values
        X, cid = X[keep], cid[keep]
        if want == "train":
            r = pd.Series(rng.random(len(X))).groupby(cid).rank(method="first").values
            X = X[X.label.values | (r <= 300)]
        parts.append(X[X.age.values <= B])
    P = pd.concat(parts, ignore_index=True)
    P["cid"] = pd.factorize(pd.Series(list(zip(P.fan, P.origin, P["T"]))))[0]
    return P, pd.concat(labs, ignore_index=True)


def fit(tr, feats):
    tr = tr[tr.groupby("cid").label.transform("max") > 0].sort_values("cid")
    m = lgb.LGBMRanker(objective="lambdarank", n_estimators=200, learning_rate=0.05, num_leaves=15, min_child_samples=50,
                       subsample=0.8, subsample_freq=1, colsample_bytree=0.8, verbose=-1, random_state=0)
    m.fit(tr[feats].values, tr.label.values.astype(int), group=tr.groupby("cid").size().values)
    return m, tr.cid.nunique()


tcp = sorted(glob.glob(D + "tc_*_pool*.parquet"))
TR, _ = load(tcp, "train")
VA, LAB = load(tcp if mode == "tc" else sorted(glob.glob(D + f"{mode}_pool*.parquet")), "val")
feats = lambda df, drop=(): [c for c in df.columns if (c not in SKIP or c == "age") and c not in drop and df[c].notna().any()]
L = []
say = lambda *a: (print(*a, flush=True), L.append(" ".join(map(str, a))))
say(f"# rereview {mode.upper()}, uniform val, young_{B} (prereg addendum 2)")
models = {}
for tag, drop in (("coldmix", ()), ("coldmix_noband", NOBAND)):
    fs = [f for f in feats(TR, drop) if f in VA.columns]
    s = np.full(len(VA), np.nan)
    if mode == "tc":
        for T in sorted(VA["T"].unique()):
            trf = TR[TR["T"] + WIN <= T]
            if trf.cid.nunique() < 100:
                continue
            m, n = fit(trf, fs); iv = (VA["T"] == T).values; s[iv] = m.predict(VA.loc[iv, fs].values)
            say(f"- {tag} forward fit for {pd.Timestamp(T, unit='ms').date()}: {n} train cases")
    else:
        m, n = fit(TR, fs); s[:] = m.predict(VA[fs].values)
        say(f"- {tag} TC-train fit (all cutoffs, all windows closed before RH's T): {n} train cases")
    models[tag] = s
    imp = sorted(zip(fs, m.booster_.feature_importance("gain")), key=lambda x: -x[1])[:6]
    say(f"  - gain importance (last fit): " + ", ".join(f"{a} {b:.0f}" for a, b in imp))
if mode == "rh" and glob.glob(D + "rh_train_pool*.parquet"):
    RT, _ = load(sorted(glob.glob(D + "rh_train_pool*.parquet")), "train")
    for tag, drop in (("coldmix_rhfit", ()), ("coldmix_rhfit_noband", NOBAND)):
        fs = [f for f in feats(RT, drop) if f in VA.columns]
        m, n = fit(RT, fs); models[tag] = m.predict(VA[fs].values)
        say(f"- {tag}: RH train-fan fit, {n} train cases with a young_{B} positive, features {fs}")
ok = np.isfinite(models["coldmix"])           # TC: cutoffs with a forward model
VA = VA[ok]; models = {k: v[ok] for k, v in models.items()}
Ts_ok = set(VA["T"].unique()); LAB = LAB[LAB["T"].isin(Ts_ok)]
# in-pool young_60 ranks per val case, for each model and ranker
names = list(models) + [n for n in ["ownband", "ownlabel", "coband"] + PAR if n in VA.columns]
RK = {}
for n in names:
    s = models[n] if n in models else VA[n].values
    s = np.where(np.isfinite(s) & ((s > 0) | (n in models)), s, -np.inf)
    RK[n] = np.where(np.isfinite(s), pd.Series(s).groupby(VA.cid.values).rank(ascending=False, method="first").values - 1, np.inf)
lab = VA.label.values
tgt = VA.loc[lab, ["fan", "origin", "T", "ent"]].assign(**{f"k_{n}": RK[n][lab] for n in names})
T1 = LAB.merge(tgt, on=["fan", "origin", "T", "ent"], how="left")   # every young_60 target in G; unfiltered -> inf
for n in names:
    T1[f"k_{n}"] = T1[f"k_{n}"].fillna(np.inf)
# run.py rows: every target of the case (in G or not), for the all-target comparisons
if mode == "tc":
    R = pd.concat([pd.read_parquet(p, columns=["ranker", "fan", "origin", "age", "r_all", "r_60", "T"]) for p in sorted(glob.glob(D + "tc_17*.parquet")) if "_pool" not in p and "_test" not in p])
else:
    R = pd.read_parquet(D + f"{mode}.parquet", columns=["ranker", "fan", "origin", "age", "r_all", "r_60", "T"])
R = R[R.fan.isin(uni) & (R.fan.map(bk) == "val") & R["T"].isin(Ts_ok)]
par = [n for n in PAR if n in set(R.ranker.unique()) and n in VA.columns]
cases = R[R.ranker == "pop60m"].groupby(["fan", "origin", "T"]).size().rename("n_all").reset_index()
cases["ci"] = np.arange(len(cases))
fans, Tc = cases.fan.values, cases["T"].values
two = Tc if mode == "tc" else None
ci_of = lambda df: df.merge(cases[["fan", "origin", "T", "ci"]], on=["fan", "origin", "T"]).ci.values
T1["ci"] = ci_of(T1)
ny = np.bincount(T1.ci, minlength=len(cases)).astype(float)
say(f"- val cases {len(cases)} (cutoffs {[str(pd.Timestamp(t, unit='ms').date()) for t in sorted(Ts_ok)]}); with a young_{B} target {int((ny > 0).sum())}; young_{B} targets {len(T1)} of {int(cases.n_all.sum())}; pool keeps {int(np.isfinite(T1.k_rp3.values).sum() if 'k_rp3' in T1 else 0)} by rp3 rank, {int(T1[[c for c in T1 if c.startswith('k_')]].apply(np.isfinite).any(axis=1).sum())} by any")
rate = lambda hit, den: np.where(den > 0, np.bincount(T1.ci, hit.astype(float), len(cases)) / np.maximum(den, 1), np.nan)


def slice_r(n, K, sub=None):
    h = T1[f"k_{n}"].values < K
    if sub is None:
        return rate(h, ny)
    return np.where(np.bincount(T1.ci, sub.astype(float), len(cases)) > 0,
                    np.bincount(T1.ci, (h & sub).astype(float), len(cases)) / np.maximum(np.bincount(T1.ci, sub.astype(float), len(cases)), 1), np.nan)


D2 = lambda a, b, m=None: fmt(boot_diff(a if m is None else a[m], b if m is None else b[m], fans if m is None else fans[m], two if (m is None or two is None) else two[m]))
cms = list(models)
for K in (100, 20):
    lv = {n: level(slice_r(n, K)) for n in names}
    bp = max((n for n in par), key=lambda n: lv[n])
    say(f"\n## In-slice R@{K} on young_{B} (every young target in G is in the denominator)")
    say("- levels: " + ", ".join(f"{n} {lv[n]:.2f}" for n in sorted(lv, key=lambda n: -lv[n])) + f"; best parent {bp} (chosen on these val cases: strict)")
    for c in cms:
        say(f"- {c} minus {bp} {D2(slice_r(c, K), slice_r(bp, K))}; minus ownband {D2(slice_r(c, K), slice_r('ownband', K))}")
    say(f"- ownband minus {bp} {D2(slice_r('ownband', K), slice_r(bp, K))}")
# K-P4: targets by a band the fan does not own (ownband feature < 0.5: own count is integer, the tie term < 1e-4)
nob = T1.ownband.values < 0.5
say(f"\n## K-P4: young_{B} targets by a band the fan does not own: {int(nob.sum())} of {len(T1)} ({100 * nob.mean():.0f}%), R@100")
lvn = {n: level(slice_r(n, 100, nob)) for n in names}
bpn = max(par, key=lambda n: lvn[n])
say("- levels: " + ", ".join(f"{n} {lvn[n]:.2f}" for n in sorted(lvn, key=lambda n: -lvn[n])[:9]))
for c in cms + ["ownband"]:
    say(f"- {c} minus {bpn} {D2(slice_r(c, 100, nob), slice_r(bpn, 100, nob))}")
fol = T1.followed.values >= 0.5
import json
pf = set(json.load(open("/work/research/r3/age-route/probe_fans.json"))["val"])
pm = np.isin(fans, list(pf))
sub2 = nob & ~fol & (T1.ownlabel.values < 0.5)
say(f"- probe val fans ({int(pm.sum())} cases): targets neither owned band or label nor followed {int((sub2 & np.isin(T1.fan.values, list(pf))).sum())}; " +
    "; ".join(f"{c} minus {bpn} {D2(slice_r(c, 100, sub2), slice_r(bpn, 100, sub2), pm)}" for c in cms[:2]))
# the all-target comparisons need each young target's rank in the parents' full lists (run.py rows). Match a pool
# label row to its run.py row by (case, age); same-age targets in a case (about 2%) are paired by that parent's score.
def attach(n):
    k = ["fan", "origin", "T", "a32"]   # the pool stored age as float32
    r = R[(R.ranker == n) & (R.age <= B)].assign(a32=lambda x: x.age.astype(np.float32)).sort_values(k + ["r_all"])
    r = r.assign(j=r.groupby(k).cumcount())
    t = T1.assign(_s=-T1[n].values, a32=T1.age.astype(np.float32)).sort_values(k + ["_s", "ent"])
    t = t.assign(j=t.groupby(k).cumcount())
    mm = t.merge(r[k + ["j", "r_all"]], on=k + ["j"], how="left")
    assert mm.r_all.notna().all() and len(r) == len(t), (n, len(r), len(t), int(mm.r_all.isna().sum()))
    return mm.set_index(t.index).r_all.reindex(T1.index).values


ra = {}
allr = {}
for n in par:
    ra[n] = attach(n)
    x = R[R.ranker == n]
    allr[n] = x.assign(ci=ci_of(x))
lev_all = {n: level(np.bincount(allr[n].ci, (allr[n].r_all < 100).astype(float), len(cases)) / cases.n_all.values) for n in par}
bpa = max(par, key=lambda n: lev_all[n])
say(f"\n## All targets (in G or not); parents R@100: " + ", ".join(f"{n} {v:.2f}" for n, v in sorted(lev_all.items(), key=lambda x: -x[1])) + f"; best {bpa}")
N = cases.n_all.values.astype(float)
cnt = lambda ci, h: np.bincount(ci, h.astype(float), len(cases))
for p in sorted({bpa, "RP3*"} & set(par)):
    a = allr[p]
    nxt = cnt(a.ci, (a.r_all >= 100) & (a.r_all < 120)) / N          # the graph list's next 20
    top100 = cnt(a.ci, a.r_all < 100) / N
    say(f"\n### K-P1, the New tab as extra exposure, against {p}: the tab's hits outside {p}'s top 100 minus {p}'s ranks 100-119")
    say(f"- {p} ranks 100-119 hit {level(nxt):.3f} points of all targets (top 100: {level(top100):.2f})")
    for c in cms + ["ownband"]:
        new = cnt(T1.ci, (T1[f"k_{c}"].values < 20) & (ra[p] >= 100)) / N
        say(f"- {c} top 20 young_{B}, outside {p} top 100: {level(new):.3f}; minus {p} 100-119 {D2(new, nxt)}")
    # K-P3: the tab takes 20 slots: 20 young (the tab) + p's top 80 catalog_60 against p's top 100 (all targets)
    cat80 = cnt(a.ci, (a.age > B) & (a.r_60 < 80)) / N
    for c in cms + ["ownband"]:
        split = cat80 + cnt(T1.ci, T1[f"k_{c}"].values < 20) / N
        say(f"- K-P3 {c} 20 + {p} catalog 80, minus {p} top 100: {D2(split, top100)}")
open(D + f"rereview_{mode}.md", "w").write("\n".join(L) + "\n")
