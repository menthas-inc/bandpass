"""H8 analysis: TC gains per cutoff, K8, Kendall tau between RH (late.parquet) and TC orderings, and the person."""
import sys; sys.path.insert(0, "/work/research/r3/density")
import numpy as np, pandas as pd, dg
from scipy.stats import kendalltau

POL = ["uniform", "design-v3", "overlap-first", "ring-pages", "v0"]
rng = np.random.default_rng(0)
delta = lambda d: d["RP3*"].values - d[max(("pop", "pop60"), key=lambda c: d[c].mean())].values

T = pd.read_parquet(dg.OUT + "tc.parquet").sort_values(["cut", "policy", "fan"])
cuts = sorted(T.cut.unique())
gain = {c: {p: delta(T[(T.cut == c) & (T.policy == p)]) - delta(T[(T.cut == c) & (T.policy == "base")]) for p in POL} for c in cuts}
lines = ["# H8: TC at six cutoffs, late base + one draw of 1,500 calls (prereg addendum 2)\n",
         "Gain in RP3* minus the better popularity over the base, points of R@100, val fans (cases per cutoff in brackets).\n",
         "| policy | " + " | ".join(f"T-{c}d ({len(gain[c]['uniform'])})" for c in cuts) + " | mean over cutoffs |", "| --- |" + " --- |" * (len(cuts) + 1)]
tc_mean = {}
for p in POL:
    pts = [gain[c][p].mean() for c in cuts]
    bs = [np.mean([gain[c][p][rng.integers(0, len(gain[c][p]), len(gain[c][p]))].mean() for c in cuts]) for _ in range(1000)]
    tc_mean[p] = np.mean(pts)
    lines.append(f"| {p} | " + " | ".join(f"{v * 100:+.2f}" for v in pts) + f" | {np.mean(pts) * 100:+.2f} [{np.percentile(bs, 2.5) * 100:+.2f}, {np.percentile(bs, 97.5) * 100:+.2f}] |")
for a, b in (("uniform", "overlap-first"), ("uniform", "ring-pages"), ("uniform", "v0")):
    d = [gain[c][a] - gain[c][b] for c in cuts]
    bs = [np.mean([x[rng.integers(0, len(x), len(x))].mean() for x in d]) for _ in range(1000)]
    lines.append(f"\n{a} minus {b}, mean over cutoffs: {np.mean([x.mean() for x in d]) * 100:+.2f} [{np.percentile(bs, 2.5) * 100:+.2f}, {np.percentile(bs, 97.5) * 100:+.2f}]; "
                 f"{a} below {b} at {sum(x.mean() < 0 for x in d)} of {len(cuts)} cutoffs")
k8 = sum(gain[c]["uniform"].mean() < gain[c]["v0"].mean() for c in cuts)
lines.append(f"\n**K8** (uniform below v0 at 3 or more of 6 cutoffs): {k8} of {len(cuts)}: {'FIRES' if k8 >= 3 else 'does not fire'}.")

X = pd.read_parquet(dg.OUT + "late.parquet").sort_values(["policy", "draw", "fan"])
b = delta(X[X.policy == "base"])
rh = {p: np.mean([delta(g) - b for _, g in X[X.policy == p].groupby("draw")], 0) for p in POL}
rh_mean = {p: v.mean() for p, v in rh.items()}
tau = kendalltau([rh_mean[p] for p in POL], [tc_mean[p] for p in POL]).statistic
bt = []
for _ in range(1000):
    i = rng.integers(0, len(b), len(b))
    tcb = {p: np.mean([gain[c][p][rng.integers(0, len(gain[c][p]), len(gain[c][p]))].mean() for c in cuts]) for p in POL}
    bt.append(kendalltau([rh[p][i].mean() for p in POL], [tcb[p] for p in POL]).statistic)
lines.append(f"\nKendall tau, RH (late base, draws averaged) vs TC (mean over cutoffs), five policies: {tau:+.2f} [{np.nanpercentile(bt, 2.5):+.2f}, {np.nanpercentile(bt, 97.5):+.2f}]. "
             f"P8 (tau >= 0.6): {'holds' if tau >= 0.6 else 'fails'}.")
lines.append("RH order: " + " > ".join(sorted(POL, key=lambda p: -rh_mean[p])) + "; TC order: " + " > ".join(sorted(POL, key=lambda p: -tc_mean[p])))

Pp = pd.read_parquet(dg.OUT + "tc_person.parquet")
lines.append("\n## The person (diagnostic; exposure-confounded: the person buys mostly from Bandcamp's feed; selection-confounded toward ring-1 pools)\n")
lines.append("| cutoff | targets | reach | base RP3* | base pop | base pop60 | " + " | ".join(f"{p} gain" for p in POL) + " |\n| --- |" + " --- |" * (5 + len(POL)))
pg = {p: [] for p in POL}
for c, d in Pp.groupby("cut"):
    dl = lambda r: r["RP3*"] - max(r["pop"], r["pop60"])
    base = d[d.policy == "base"].iloc[0]
    for p in POL:
        pg[p].append(dl(d[d.policy == p].iloc[0]) - dl(base))
    lines.append(f"| T-{c}d | {base.targets} | {base.reach * 100:.0f}% | {base['RP3*'] * 100:.1f} | {base['pop'] * 100:.1f} | {base['pop60'] * 100:.1f} | " + " | ".join(f"{pg[p][-1] * 100:+.1f}" for p in POL) + " |")
pm = {p: np.mean(v) for p, v in pg.items()}
tp = kendalltau([rh_mean[p] for p in POL], [pm[p] for p in POL]).statistic
bt = [kendalltau([rh_mean[p] for p in POL], [np.mean(np.array(pg[p])[j]) for p in POL]).statistic for j in (rng.integers(0, len(pg["uniform"]), len(pg["uniform"])) for _ in range(1000))]
lines.append(f"\nTransfer: Kendall tau, val RH vs the person (mean gain over {len(pg['uniform'])} cutoffs): {tp:+.2f} "
             f"(bootstrap over cutoffs [{np.nanpercentile(bt, 2.5):+.2f}, {np.nanpercentile(bt, 97.5):+.2f}], {np.mean(np.isnan(bt)):.0%} of resamples all-tied). "
             f"Person mean gains: " + ", ".join(f"{p} {pm[p] * 100:+.2f}" for p in POL))
txt = "\n".join(lines); print(txt); open(dg.OUT + "tc.md", "w").write(txt + "\n")
