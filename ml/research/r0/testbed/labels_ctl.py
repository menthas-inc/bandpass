"""Real-label targets: the selected RP3 against the 012 port (best on the subset at T1) and the own-items control, every cutoff and the person."""
import sys
sys.path.insert(0, "/work")
import pandas as pd
from lib import evalkit as ek
D = "research/r0/testbed/"
c = lambda t: f"{100 * t[0]:+.2f} [{100 * t[1]:+.2f}, {100 * t[2]:+.2f}]"
L = lambda f: (lambda d: d[d.target.str.startswith("l")])(pd.read_parquet(D + f))
sets = {"T1": L("out/fan_label.parquet"), "T2": L("out_T2/fan_label.parquet"), "T3": L("out_T3/fan_label.parquet"), "person pre": (lambda d: d[d.tag == "pre"])(L("out/person_label.parquet"))}
t1 = sets["T1"]
port = max((n for n in t1.ranker.unique() if n.startswith("012|")), key=lambda n: ek.case_metrics(t1[t1.ranker == n])["recall@20"].mean())
co = "rp3|a=0.5,b=0.0"
print(f"| Set | {co} R@20 / R@100 / AUC | vs {port} R@20 | R@100 | AUC | vs ctl|own R@20 | R@100 | AUC |\n|---|---|---|---|---|---|---|---|")
for k, d in sets.items():
    x = d[d.ranker == co]; s = ek.summary(x, 500)
    row = [k, f"{100*s['recall@20'][0]:.2f} / {100*s['recall@100'][0]:.2f} / {100*s['auc'][0]:.1f}"]
    for o in (port, "ctl|own"):
        row += [c(ek.paired(x, d[d.ranker == o], m)) for m in ("recall@20", "recall@100", "auc")]
    print("| " + " | ".join(row) + " |")
