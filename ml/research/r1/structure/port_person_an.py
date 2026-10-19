import sys; sys.path.insert(0, "/work")
import numpy as np, pandas as pd
from lib import evalkit as ek
D = "research/r1/structure/out_s_T1/"
d = pd.concat([pd.read_parquet(D + p) for p in ("person_album.parquet", "ctl_person_album.parquet", "port_person_album.parquet")])
d = d[d.tag == "pre"]
by = {n: g for n, g in d.groupby("ranker")}
c = lambda t: f"{100 * t[0]:+.2f} [{100 * t[1]:+.2f}, {100 * t[2]:+.2f}]"
def op(a, b, m, boot=4000):
    x = (ek.case_metrics(a).set_index("origin")[m] - ek.case_metrics(b).set_index("origin")[m]).values
    r = np.random.default_rng(0); B = [x[r.integers(0, len(x), len(x))].mean() for _ in range(boot)]
    return x.mean(), np.quantile(B, .025), np.quantile(B, .975)
print("# The shipped 012 ranker against two-window popularity on the person (album, pre-ship, strict, origin-level)\n")
for p012 in ("012|l2=0.01,steps=120", "012|l2=1,steps=120"):
    cm = ek.case_metrics(by[p012])
    print(f"- `{p012}`: R@20 {100 * cm['recall@20'].mean():.2f}, R@100 {100 * cm['recall@100'].mean():.2f}, AUC {100 * cm['auc'].mean():.2f}, reach {100 * cm['reached'].mean():.1f}")
    for p, m in (("pop2|w=30,g=0.5", "recall@20"), ("pop2|w=30,g=0.5", "recall@100"), ("pop2|w=60,g=2", "auc"), ("pop|w=60", "recall@100")):
        print(f"  - {m}: `{p}` minus 012 {c(op(by[p], by[p012], m))}")
