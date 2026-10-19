"""H1's rule on R0 T1 album (prereg.md), then frozen.json. Prints every candidate at T1 (and T2, T3 when present)."""
import json, os, sys
sys.path.insert(0, "/work")
import pandas as pd
from lib import evalkit as ek
D = "/work/research/r2/pop-ship/out/"
c = lambda t: f"{100*t[0]:.2f} [{100*t[1]:.2f}, {100*t[2]:.2f}]"
d = pd.read_parquet(D + "fan_album_T1.parquet")
by = {n: g for n, g in d.groupby("ranker")}
NAMES = ("pop2", "pop60m", "pop60", "pop2m")
pt = {n: ek.summary(by[n], boot=2000)["recall@100"] for n in NAMES}
for n in NAMES:
    print(f"T1 {n:7s} R@100 {c(pt[n])}")
best = max(NAMES, key=lambda n: pt[n][0])
F, why = best, "highest R@100 point"
if best in ("pop2", "pop60"):
    m = max(("pop2m", "pop60m"), key=lambda n: pt[n][0])
    dd = ek.paired(by[m], by[best], "recall@100", boot=4000)
    print(f"{m} - {best}: {c(dd)}")
    if dd[1] <= 0 <= dd[2]:
        F, why = m, f"{best} highest, {m} - {best} {c(dd)} includes zero: the month-granular one"
print("FROZEN", F, "-", why)
if not os.path.exists(D + "../frozen.json"):
    json.dump({"F": F, "why": why, "T1_R@100": {n: pt[n] for n in NAMES}}, open(D + "../frozen.json", "w"), indent=1)
