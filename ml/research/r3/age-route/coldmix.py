"""coldmix (prereg H1's learned cold model): LightGBM lambdarank over the young_90 pool's features (every ranker's score
and the age), fitted on train-bucket uniform cases, scored on val. Every ranker is re-ranked inside the same pool, so
the comparison is like for like (a pool rank is at most the true rank: levels here are above run.py's).
    ml/bin/py research/r3/age-route/coldmix.py tc|rh|rhc      -> out/coldmix_<mode>.md"""
import glob, hashlib, sys
sys.path.insert(0, "/work/research/r3/age-route")
import numpy as np, pandas as pd, lightgbm as lgb
from lib_an import boot_diff, level, fmt, D, BS

mode = sys.argv[1]
DROP = sys.argv[2].split(",") if len(sys.argv) > 2 else []   # features left out (e.g. ownband,ownlabel: the feed-like ones)
TAG = ("_no-" + "-".join(DROP)) if DROP else ""
ps = sorted(glob.glob(D + "tc_*_pool*.parquet"))
if mode != "tc":   # RH / RHC pools hold val cases only: fit on TC's train pools, score the RH val pools (no refit)
    ps = ps + sorted(glob.glob(D + f"{mode}_pool*.parquet"))
S = pd.read_parquet(D + "strata_full.parquet"); uni = set(S[S.stratum == "uniform"].fan)
bk = lambda f: (lambda h: "train" if h < 60 else "val" if h < 80 else "locked")(int(hashlib.md5(f"bandpass-r0-bucket:{int(f)}".encode()).hexdigest(), 16) % 100)
SKIP = ("case", "ent", "label", "fan", "origin", "T", "bucket", "cid", "age", "followed", "popall")
parts, kept_t, all_t = [], 0, 0
rng = np.random.default_rng(0)
for p in ps:   # part by part: the whole pool does not fit 3 GB
    X = pd.read_parquet(p).drop(columns=["case", "popall"], errors="ignore")
    X = X[X.fan.isin(uni)]
    if mode != "tc":
        X = X[(X.fan.map(bk).values == "train") == ("/tc_" in p)]   # TC: train rows only; RH/RHC: val rows
    if not len(X):
        continue
    X = X.astype({c: np.float32 for c in X.columns if X[c].dtype == np.float64})
    cid = pd.factorize(pd.Series(list(zip(X.fan, X.origin))))[0]
    # run.py added every young target to its case's pool: a row in no ranker's top 200 is then a target by construction,
    # a leak a non-monotone model learns (the smoke test gave +40 points). Keep rows some ranker put in its top 200
    # young_90: a pool holds every ranker's top 200, so "pool rank <= 200 among positive scores" is "in its top 200".
    keep = np.zeros(len(X), bool)
    for n in [c for c in X.columns if c not in SKIP]:
        v = X[n].where(X[n] > 0)
        keep |= (v.groupby(cid).rank(ascending=False, method="first") <= 200).fillna(False).values
    all_t += int(X.label.sum()); kept_t += int(X.label[keep].sum())
    X = X[keep]; cid = cid[keep]
    tr = X.fan.map(bk).values == "train"
    r = pd.Series(rng.random(len(X))).groupby(cid).rank(method="first").values
    X = X[~tr | X.label.values | (r <= 300)]   # train: every positive and at most 300 negatives per case
    parts.append(X)
PL = pd.concat(parts, ignore_index=True); del parts
print("targets kept by the top-200 filter", kept_t, "of", all_t, flush=True)
bmap = {f: bk(f) for f in PL.fan.unique()}
PL["bucket"] = PL.fan.map(bmap)
PL["cid"] = pd.factorize(pd.Series(list(zip(PL.fan, PL.origin, PL["T"]))))[0]
# targets per case in run.py's rows (denominator: every young_B target of the case, pooled or not)
R = (pd.concat([pd.read_parquet(p, columns=["ranker", "fan", "origin", "target", "age", "T"]) for p in sorted(glob.glob(D + "tc_17*.parquet")) if "_pool" not in p and "_test" not in p])
     if mode == "tc" else pd.read_parquet(D + f"{mode}.parquet", columns=["ranker", "fan", "origin", "target", "age", "T"]))
R = R[(R.ranker == "pop60m") & R.fan.isin(uni)]
feats = [c for c in PL.columns if (c not in SKIP or c == "age") and c not in DROP]
L, RK = [], []
say = lambda *a: (print(*a, flush=True), L.append(" ".join(map(str, a))))
say(f"# coldmix {mode}: pool rows {len(PL)}, cases {PL.cid.nunique()}, features {feats}")
for B in BS:
    P = PL[PL.age <= B]
    tr, va = P[P.bucket == "train"], P[P.bucket == "val"]
    tr = tr[tr.groupby("cid").label.transform("max") > 0]
    tr = tr.sort_values("cid"); grp = tr.groupby("cid").size().values
    m = lgb.LGBMRanker(objective="lambdarank", n_estimators=200, learning_rate=0.05, num_leaves=15, min_child_samples=50,
                       subsample=0.8, subsample_freq=1, colsample_bytree=0.8, verbose=-1, random_state=0)
    m.fit(tr[feats].values, tr.label.values.astype(int), group=grp)
    va = va.assign(coldmix=m.predict(va[feats].values))
    # denominator: the val case's young_B targets (in G) from run.py rows
    rv = R[(R.age <= B)]
    rv = rv[rv.fan.map(lambda f: bmap.get(f, bk(f))) == "val"]
    den = rv.groupby(["fan", "origin"]).size()
    names = feats + ["coldmix"] + [d for d in DROP if d in va]
    out = {}
    for n in names:
        s = va[n].values
        rk = va.assign(s=s).groupby("cid").s.rank(ascending=False, method="first").values - 1
        hit = va.label.values & (rk < 100)
        h = pd.Series(hit).groupby([va.fan.values, va.origin.values]).sum()
        out[n] = (h.reindex(den.index).fillna(0) / den).values
        if n == "coldmix":   # per-target young_B ranks of the learned model, for the routed list (analyse.py)
            RK.append(pd.DataFrame({"fan": va.fan.values, "origin": va.origin.values, "ent": va.ent.values, "label": va.label.values, "B": B, "rank": rk})[va.label.values])
    fans = np.array([f for f, _ in den.index]); Ts = rv.groupby(["fan", "origin"])["T"].first().reindex(den.index).values
    two = Ts if mode == "tc" else None
    lv = {n: level(v) for n, v in out.items()}
    top = sorted(lv, key=lambda n: -lv[n])
    bc = max((n for n in feats + [d for d in DROP if d in lv] if n != "age"), key=lambda n: lv[n])
    say(f"\n## B {B}: train cases {len(grp)}, val cases {len(den)}; pool R@100 on young_{B}: " + ", ".join(f"{n} {lv[n]:.2f}" for n in top[:8]))
    say(f"- coldmix minus best single ranker on val ({bc}, chosen on val: strict): {fmt(boot_diff(out['coldmix'], out[bc], fans, two))}")
    bpar = max((n for n in ("pop60m", "pop2", "rp3", "RP3*", "ease1000", "012") if n in lv), key=lambda n: lv[n])
    say(f"- coldmix minus best parent on val ({bpar}): {fmt(boot_diff(out['coldmix'], out[bpar], fans, two))}; R@100 in slice {lv['coldmix']:.2f} vs {lv[bpar]:.2f}")
    imp = sorted(zip(feats, m.booster_.feature_importance("gain")), key=lambda x: -x[1])[:6]
    say(f"- gain importance: " + ", ".join(f"{a} {b:.0f}" for a, b in imp))
pd.concat(RK).to_parquet(D + f"coldmix_ranks_{mode}{TAG}.parquet")
open(D + f"coldmix_{mode}{TAG}.md", "w").write("\n".join(L) + "\n")
