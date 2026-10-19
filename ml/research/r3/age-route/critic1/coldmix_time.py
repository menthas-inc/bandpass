"""Critic 1: coldmix (B 60, TC) with a time-respecting fit. coldmix.py fits one model on train-bucket carts from all six
cutoffs and scores val carts at the same cutoffs, so a val cart at T is scored by a model that saw other fans' carts
after T on the same items (age and pop counts fingerprint an item at a cutoff). Variants, same pool, same filter:
  all   : coldmix.py's fit (reproduction)
  loco  : for each val cutoff, fit on train carts from the other cutoffs
  fwd   : for each val cutoff, fit only on train carts from earlier cutoffs whose 30 d window closed before T
  noage : the 'all' fit without age and the pop windows (no fine-grained item fingerprint)
Reported against ownband and the best parent on the same val cases (cases with a fwd model only, for fwd)."""
import glob, hashlib, sys
sys.path.insert(0, "/work/research/r3/age-route")
import numpy as np, pandas as pd, lightgbm as lgb
from lib_an import boot_diff, level, fmt, D
B = 60
S = pd.read_parquet(D + "strata_full.parquet"); uni = set(S[S.stratum == "uniform"].fan)
bk = lambda f: (lambda h: "train" if h < 60 else "val" if h < 80 else "locked")(int(hashlib.md5(f"bandpass-r0-bucket:{int(f)}".encode()).hexdigest(), 16) % 100)
SKIP = ("case", "ent", "label", "fan", "origin", "T", "bucket", "cid", "age", "followed", "popall")
parts = []; rng = np.random.default_rng(0)
for p in sorted(glob.glob(D + "tc_*_pool*.parquet")):
    X = pd.read_parquet(p).drop(columns=["case", "popall"], errors="ignore")
    X = X[X.fan.isin(uni)]
    if not len(X): continue
    X = X.astype({c: np.float32 for c in X.columns if X[c].dtype == np.float64})
    cid = pd.factorize(pd.Series(list(zip(X.fan, X.origin))))[0]
    keep = np.zeros(len(X), bool)
    for n in [c for c in X.columns if c not in SKIP]:
        v = X[n].where(X[n] > 0)
        keep |= (v.groupby(cid).rank(ascending=False, method="first") <= 200).fillna(False).values
    X = X[keep]; cid = cid[keep]
    tr = X.fan.map(bk).values == "train"
    r = pd.Series(rng.random(len(X))).groupby(cid).rank(method="first").values
    X = X[~tr | X.label.values | (r <= 300)]
    X = X[X.age <= B]
    parts.append(X)
PL = pd.concat(parts, ignore_index=True); del parts
PL["bucket"] = PL.fan.map({f: bk(f) for f in PL.fan.unique()})
PL["cid"] = pd.factorize(pd.Series(list(zip(PL.fan, PL.origin, PL["T"]))))[0]
R = pd.concat([pd.read_parquet(p, columns=["ranker", "fan", "origin", "target", "age", "T"]) for p in sorted(glob.glob(D + "tc_17*.parquet")) if "_pool" not in p and "_test" not in p])
R = R[(R.ranker == "pop60m") & R.fan.isin(uni) & (R.age <= B)]
R = R[R.fan.map(bk) == "val"]
den = R.groupby(["fan", "origin"]).size(); Tden = R.groupby(["fan", "origin"])["T"].first().reindex(den.index).values
fans = np.array([f for f, _ in den.index])
feats_all = [c for c in PL.columns if (c not in SKIP or c == "age")]
Ts = sorted(PL["T"].unique()); WIN = 30 * 86_400_000 + 3 * 86_400_000
def fit(tr, feats):
    tr = tr[tr.groupby("cid").label.transform("max") > 0].sort_values("cid")
    m = lgb.LGBMRanker(objective="lambdarank", n_estimators=200, learning_rate=0.05, num_leaves=15, min_child_samples=50,
                       subsample=0.8, subsample_freq=1, colsample_bytree=0.8, verbose=-1, random_state=0)
    m.fit(tr[feats].values, tr.label.values.astype(int), group=tr.groupby("cid").size().values)
    return m
def recall(va, s):
    rk = va.assign(s=s).groupby("cid").s.rank(ascending=False, method="first").values - 1
    h = pd.Series(va.label.values & (rk < 100)).groupby([va.fan.values, va.origin.values]).sum()
    return (h.reindex(den.index).fillna(0) / den).values
TR, VA = PL[PL.bucket == "train"], PL[PL.bucket == "val"].copy()
scores = {}
m = fit(TR, feats_all); scores["all"] = m.predict(VA[feats_all].values)
fe2 = [f for f in feats_all if f != "age" and not (f.startswith("pop") and f.endswith("d"))]
m = fit(TR, fe2); scores["noage"] = m.predict(VA[fe2].values)
for v in ("loco", "fwd"): scores[v] = np.full(len(VA), np.nan)
for T in Ts:
    iv = (VA["T"] == T).values
    m = fit(TR[TR["T"] != T], feats_all); scores["loco"][iv] = m.predict(VA.loc[iv, feats_all].values)
    trf = TR[TR["T"] + WIN <= T]
    if trf.cid.nunique() >= 100:
        m = fit(trf, feats_all); scores["fwd"][iv] = m.predict(VA.loc[iv, feats_all].values)
    print("T", pd.Timestamp(T, unit="ms").date(), "fwd train cases", trf.cid.nunique(), flush=True)
out = {k: recall(VA, s) for k, s in scores.items() if k != "fwd"}
for n in ("ownband", "ease1000", "ease3000", "rp3", "RP3*", "012", "pop60m", "pop2"):
    out[n] = recall(VA, VA[n].values)
okf = ~np.isnan(scores["fwd"]); VF = VA[okf]
fw = VF.assign(s=scores["fwd"][okf])
rk = fw.groupby("cid").s.rank(ascending=False, method="first").values - 1
h = pd.Series(fw.label.values & (rk < 100)).groupby([fw.fan.values, fw.origin.values]).sum()
fwd_cases = set(zip(fw.fan, fw.origin))
mask_f = np.array([k in fwd_cases for k in den.index]) | np.isin(Tden, [T for T in Ts if not np.isnan(scores["fwd"][(VA["T"] == T).values]).any()])
out["fwd"] = np.where(np.isin(Tden, list(VF["T"].unique())), (h.reindex(den.index).fillna(0) / den).values, np.nan)
L = []
say = lambda *a: (print(*a, flush=True), L.append(" ".join(map(str, a))))
say(f"# coldmix time check, TC uniform val young_{B}: {len(den)} cases; fwd scored on cutoffs {[str(pd.Timestamp(t, unit='ms').date()) for t in VF['T'].unique()]}")
for k in ("all", "loco", "fwd", "noage", "ownband", "ease1000", "ease3000", "rp3", "012"):
    say(f"- {k}: R@100 {level(out[k]):.2f}")
fm = np.isfinite(out["fwd"])
for k in ("all", "loco", "noage", "fwd"):
    mm = fm if k == "fwd" else np.ones(len(fans), bool)
    say(f"- {k} minus ownband {fmt(boot_diff(out[k][mm], out['ownband'][mm], fans[mm], Tden[mm]))}; minus ease1000 {fmt(boot_diff(out[k][mm], out['ease1000'][mm], fans[mm], Tden[mm]))}; minus ease3000 {fmt(boot_diff(out[k][mm], out['ease3000'][mm], fans[mm], Tden[mm]))}")
say(f"- on the fwd cases only: all minus ownband {fmt(boot_diff(out['all'][fm], out['ownband'][fm], fans[fm], Tden[fm]))}; fwd minus all {fmt(boot_diff(out['fwd'][fm], out['all'][fm], fans[fm], Tden[fm]))}")
open("/work/research/r3/age-route/critic1/coldmix_time.md", "w").write("\n".join(L) + "\n")
