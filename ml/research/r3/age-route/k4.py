"""K4 and the feed overlap: young-by-first-sale targets against crawled release dates; on probe fans, how many young
targets are by a band the fan follows (Bandcamp's feed shows those) vs owned but not followed. 0 calls."""
import glob, sys
sys.path.insert(0, "/work/research/r3/age-route")
import numpy as np, pandas as pd
from lib_an import D
X = pd.read_parquet(D + "reach_rows.parquet")
R = pd.concat([pd.read_parquet(p) for p in sorted(glob.glob(D + "tc_17*.parquet")) if "_pool" not in p and "_test" not in p])
R = R[R.ranker == "ownband"][["fan", "T", "target", "age", "r_60", "r_all"]].drop_duplicates(["fan", "T", "target"])
X = X.merge(R, on=["fan", "T", "target"], how="left")
L = []
say = lambda *a: (print(*a), L.append(" ".join(map(str, a))))
for b in ("train", "val"):
    x = X[X.bucket == b]
    for B in (14, 30, 60, 90):
        y = x[(x.age <= B)]
        d = y.rel_age_at_T.dropna()
        say(f"- K4 {b} young_{B}: {len(y)} targets, release date known {len(d)}: released within 365 d before T or after T {100 * (d <= 365).mean():.0f}%, within 60 d {100 * (d <= 60).mean():.0f}%, median release age {d.median():.0f} d")
    c = x[x.age > 60].rel_age_at_T.dropna()
    say(f"- K4 {b} catalog_60: release date known {len(c)}: within 365 d {100 * (c <= 365).mean():.0f}%, median {c.median():.0f} d")
p = X[X.probe & (X.age <= 60)]
say(f"- probe fans, young_60 targets in G: {len(p)}; by a followed band or label {100 * p.followed.mean():.0f}%, by an owned band {100 * p.ownband.mean():.0f}%, owned and not followed {100 * (p.ownband & ~p.followed).mean():.0f}%, followed and not owned {100 * (p.followed & ~p.ownband).mean():.0f}%, neither {100 * (~p.ownband & ~p.followed & ~p.ownlabel).mean():.0f}%")
h = p[p.r_60 < 100]
say(f"- of those that ownband's young_60 list hits in its top 100 ({len(h)}): by a followed band or label {100 * h.followed.mean():.0f}% (Bandcamp's feed shows a followed band's release; the rest it does not push by follow)")
open(D + "k4.md", "w").write("\n".join(L) + "\n")
