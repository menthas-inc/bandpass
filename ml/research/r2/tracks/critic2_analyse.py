"""Critic 2: P1 (prereg addendum 1) on the uniform holdout rows from critic2_holdout.py. 0 calls."""
import json, sqlite3, numpy as np, pandas as pd
D = "/work/research/r2/tracks/"
GAP = 72 * 3_600_000
R = pd.read_parquet(D + "critic2_rows_holdout.parquet")
R = R.sort_values(["fan", "tag", "tt"])
R["cart"] = ((R.fan != R.fan.shift()) | (R.tag != R.tag.shift()) | (R.tt - R.tt.shift() > GAP)).cumsum()
for r in ("rstar", "feat", "pos", "buyers"):
    R[r] = (R[f"w_{r}"] == 0).astype(float)
R["rand"] = 1 / R.n
conn = sqlite3.connect("file:/work/data/snapshots/crawl-20261017T222218.db?mode=ro", uri=True)
r0 = {int(json.loads(p)["fan_id"]) for (p,) in conn.execute(
    "select r.params from responses r join jobs j on j.response_id = r.id where j.requester = 'round0-pages100' "
    "and r.outcome = 'ok' and r.endpoint = 'collection_items'")}
R["r0"] = R.fan.isin(r0)

def boot(d, a, b, B=2000, seed=0):
    d = d.assign(v=d[a] - d[b])
    pc = d.groupby("cart").agg(fan=("fan", "first"), v=("v", "mean"), w=("w", "first"))
    pt = np.average(pc.v, weights=pc.w)
    gs = [(g.v.values, g.w.values) for _, g in pc.groupby("fan")]
    rng = np.random.default_rng(seed); bs = []
    for _ in range(B):
        idx = rng.integers(0, len(gs), len(gs))
        v = np.concatenate([gs[i][0] for i in idx]); w = np.concatenate([gs[i][1] for i in idx]); bs.append(np.average(v, weights=w))
    lo, hi = np.quantile(bs, [.025, .975])
    return f"{100*pt:+.2f} [{100*lo:+.2f}, {100*hi:+.2f}] ({len(pc)} carts, {len(gs)} fans)"

def lv(d, c):
    return 100 * d.groupby("cart")[c].mean().mean()

known = lambda d: d[(d.n >= 2) & (d.n_src != "unknown")]
print("all rows", len(R), "fans", R.fan.nunique(), "R0 overlap fans", R[R.r0].fan.nunique())
strata = [("holdout, known size (primary)", known(R)), ("  min_hist >= 3", known(R[R.nhist >= 3])),
          ("  out-of-ego (not in the as-of graph)", known(R[~R.ingraph])), ("  in the as-of graph", known(R[R.ingraph])),
          ("  not R0 fans", known(R[~R.r0])), ("  T1", known(R[R.tag == "T1"])), ("  T2", known(R[R.tag == "T2"])), ("  T3", known(R[R.tag == "T3"])),
          ("holdout, unknown size included", R[R.n >= 2])]
for lab, d in strata:
    print(f"{lab}: r*-feat {boot(d,'rstar','feat')} | r*-pos {boot(d,'rstar','pos')} | feat-pos {boot(d,'feat','pos')} | "
          f"C r*/feat/pos/buyers/1n {lv(d,'rstar'):.1f}/{lv(d,'feat'):.1f}/{lv(d,'pos'):.1f}/{lv(d,'buyers'):.1f}/{lv(d,'rand'):.1f}")
k = known(R)
for z, e in (("target 0 buyers", k[k.buyers_t == 0]), ("target >=1 buyer", k[k.buyers_t > 0])):
    print(f"{z} ({len(e)}): r* {100*e.rstar.mean():.1f} feat {100*e.feat.mean():.1f} pos {100*e.pos.mean():.1f} 1/n {100*e.rand.mean():.1f}")
# how often r* differs from position 1 (the card would change)
print("share of known-size targets' albums where r* top != pos top: approx via w_ cols not stored; skip")
print("share of targets with any sibling buyer evidence: target buyers>0", round((k.buyers_t > 0).mean(), 3))
