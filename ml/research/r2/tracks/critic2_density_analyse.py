"""Critic 2: P1 on the holdout with buyers from 20% / 50% of the graph's fans (critic2_density.py). 0 calls."""
import numpy as np, pandas as pd
exec(open("/work/research/r2/tracks/critic2_analyse.py").read().split("conn = sqlite3")[0].replace("critic2_rows_holdout", "critic2_rows_density"))
def boot(d, a, b, B=2000, seed=0):
    d = d.assign(v=d[a] - d[b])
    pc = d.groupby("cart").agg(fan=("fan", "first"), v=("v", "mean"))
    gs = [g.v.values for _, g in pc.groupby("fan")]
    rng = np.random.default_rng(seed)
    bs = [np.concatenate([gs[i] for i in rng.integers(0, len(gs), len(gs))]).mean() for _ in range(B)]
    lo, hi = np.quantile(bs, [.025, .975])
    return f"{100*pc.v.mean():+.2f} [{100*lo:+.2f}, {100*hi:+.2f}] ({len(pc)} carts, {len(gs)} fans)"
for fr, g in R.groupby("fr"):
    g = g.sort_values(["fan", "tag", "tt"])
    g["cart"] = ((g.fan != g.fan.shift()) | (g.tag != g.tag.shift()) | (g.tt - g.tt.shift() > GAP)).cumsum()
    k = g[(g.n >= 2) & (g.n_src != "unknown")]
    print(f"graph fans kept {fr}: r*-feat {boot(k,'rstar','feat')} | r*-pos {boot(k,'rstar','pos')} | target has buyers {100*(k.buyers_t>0).mean():.1f}%")
