"""The contract's replay curve: v1 and every logged policy, delta(RP3* - pop) R@100 gain over B0 per budget, and v1
minus overlap-first (today's policy) paired at equal budget. -> out/replay.md, out/replay.png"""
import sys; sys.path.insert(0, "/work/research/r3/density")
import numpy as np, pandas as pd, dg, matplotlib; matplotlib.use("Agg"); import matplotlib.pyplot as plt
R = pd.concat([pd.read_parquet(dg.OUT + "h4.parquet"), pd.read_parquet(dg.OUT + "h4v1.parquet").query("policy != 'base'")])
Dn = pd.concat([pd.read_csv(dg.OUT + "h4_density.csv"), pd.read_csv(dg.OUT + "h4v1_density.csv").query("policy != 'base'")])
b = R[R.policy == "base"].sort_values("fan"); db = (b["RP3*"] - b["pop"]).values
G = {k: (g.sort_values("fan")["RP3*"] - g.sort_values("fan")["pop"]).values - db for k, g in R[R.policy != "base"].groupby(["policy", "budget"])}
lines = ["| policy | calls | delta gain, points of R@100 | per 100 calls | reach gain | 10-core edges per call | closed share |", "| --- | --- | --- | --- | --- | --- | --- |"]
nb = Dn[Dn.policy == "base"].iloc[0]
fig, ax = plt.subplots(1, 2, figsize=(11, 4))
for pol in ("v1", "uniform", "design-v3", "ring-pages", "overlap-first", "depth", "v0", "ring-lists"):
    xs, ys, lo, hi, k10 = [0], [0], [0], [0], [0]
    for (p, bud), d in sorted(G.items()):
        if p != pol:
            continue
        m = dg.boot_mean(d); n = Dn[(Dn.policy == p) & (Dn.budget == bud)].iloc[0]
        g = R[(R.policy == p) & (R.budget == bud)]
        lines.append(f"| {p} | {bud} | {dg.fmt(m)} | {m[0]*1e4/bud:+.3f} | {(g.reach.mean()-b.reach.mean())*100:+.2f} | {(n.k10_edges-nb.k10_edges)/bud:.1f} | {n.closed_share:.2f} |")
        xs.append(bud); ys.append(m[0] * 100); lo.append(m[1] * 100); hi.append(m[2] * 100); k10.append(n.k10_edges - nb.k10_edges)
    ax[0].plot(xs, ys, marker="o", label=pol, lw=2.5 if pol == "v1" else 1.2); ax[0].fill_between(xs, lo, hi, alpha=0.08)
    ax[1].plot(np.array(k10) / 1e3, ys, marker="o", label=pol, lw=2.5 if pol == "v1" else 1.2)
ax[0].set(xlabel="calls from B0", ylabel="RP3* minus pop, R@100 gain (points)", title="Replay at equal budget (928 uniform val fans)")
ax[1].set(xlabel="10-core edges added (thousands)", ylabel="RP3* minus pop, R@100 gain (points)", title="Density gained does not buy ranking")
ax[0].axhline(0, color="grey", lw=0.5); ax[1].axhline(0, color="grey", lw=0.5); ax[0].legend(fontsize=8)
fig.tight_layout(); fig.savefig(dg.OUT + "replay.png", dpi=120)
lines.append("\nv1 minus overlap-first (today's policy), paired at equal budget:")
for bud in sorted({k[1] for k in G if k[0] == "v1"}):
    if ("overlap-first", bud) in G:
        lines.append(f"- {bud} calls: {dg.fmt(dg.boot_mean(G[('v1', bud)] - G[('overlap-first', bud)]))}; v1 minus v0 {dg.fmt(dg.boot_mean(G[('v1', bud)] - G[('v0', bud)])) if ('v0', bud) in G else 'n/a'}; v1 minus uniform {dg.fmt(dg.boot_mean(G[('v1', bud)] - G[('uniform', bud)])) if ('uniform', bud) in G else 'n/a'}")
open(dg.OUT + "replay.md", "w").write("\n".join(lines) + "\n"); print("\n".join(lines))
