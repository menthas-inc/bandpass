"""H6 analysis: gains over the late base with a two-level (cases x draws) bootstrap, and the first report's cases-only one."""
import sys; sys.path.insert(0, "/work/research/r3/density")
import numpy as np, pandas as pd, dg
from late import boot2, boot1

X = pd.read_parquet(dg.OUT + "late.parquet")
lines = []
for r in ("RP3*", "rp3"):
    def delta(d):
        bp = "pop" if d["pop"].mean() >= d["pop60"].mean() else "pop60"
        return (d.sort_values("fan")[r] - d.sort_values("fan")[bp]).values
    b = delta(X[X.policy == "base"])
    G = {p: np.stack([delta(g) - b for _, g in d.groupby("draw")]) for p, d in X[X.policy != "base"].groupby("policy")}
    lines.append(f"\n## {r} minus the better popularity, gain over the late base at 1,500 calls (points; two-level interval | cases only)\n")
    lines.append("| policy | draws | gain | cases-only interval | draw sd |\n| --- | --- | --- | --- | --- |")
    for p, A in sorted(G.items(), key=lambda kv: -kv[1].mean()):
        G0 = {p: A, "_0": np.zeros_like(A[:1])}
        lines.append(f"| {p} | {len(A)} | {dg.fmt(boot2(G0, p, '_0'))} | {dg.fmt(boot1(G0, p, '_0'))} | {A.mean(1).std(ddof=1) * 100:.2f} |")
    lines.append("\n| contrast | two-level | cases only |\n| --- | --- | --- |")
    for a, c in (("uniform", "overlap-first"), ("uniform", "ring-pages"), ("uniform", "design-v3"), ("design-v3", "overlap-first"),
                 ("ring-pages", "overlap-first"), ("uniform", "v0"), ("design-v3", "v0"), ("ring-pages", "v0"), ("v0", "ring-lists"), ("uniform", "ring-lists")):
        lines.append(f"| {a} minus {c} | {dg.fmt(boot2(G, a, c))} | {dg.fmt(boot1(G, a, c))} |")
txt = "\n".join(lines)
print(txt); open(dg.OUT + "late.md", "w").write("# H6: late base (prereg addendum 2)\n" + txt + "\n")
