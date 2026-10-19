"""K0 exactly as registered: per age bin up to 90 d, pop60m and pop2 against the best graph parent in that bin (most hits
among rp3, RP3*, ease1000, 012), TC uniform val, fan x cutoff."""
import sys
sys.path.insert(0, "/work/research/r3/age-route")
import numpy as np
from analyse import Pop, boot_micro
P = Pop("tc"); m = P.sel("uniform", "val"); tsel = m[P.codes]; a = P.key.age.values
for lo, hi in [(-1, 14), (14, 30), (30, 60), (60, 90)]:
    tm = tsel & np.isfinite(a) & (a > lo) & (a <= hi)
    h = {n: (P.cols["r_all"][n].values < 100).astype(float) for n in ("pop60m", "pop2", "rp3", "RP3*", "ease1000", "012")}
    g = max(("rp3", "RP3*", "ease1000", "012"), key=lambda n: h[n][tm].sum())
    out = [f"{p} - {g} " + "{:+.1f} [{:+.1f}, {:+.1f}]".format(*boot_micro(h[p] - h[g], tm, P)) for p in ("pop60m", "pop2")]
    print(f"- ({max(lo, 0)}, {hi}] {int(tm.sum())} targets, best graph parent {g}: " + "; ".join(out))
