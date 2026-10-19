import sys, json; sys.path.insert(0, "/work")
import pandas as pd
from lib import evalkit as ek
R = pd.read_parquet("/work/research/r2/pop-ship/out/h6_fan.parquet")
c = lambda t: f"{100*t[0]:+.2f} [{100*t[1]:+.2f}, {100*t[2]:+.2f}]"
p = R[R.ranker == "pop60m"]
for n, g in R.groupby("ranker", sort=False):
    s = ek.summary(g, boot=200)
    print(f"{n:18s} R@20 {100*s['recall@20'][0]:5.2f} R@100 {100*s['recall@100'][0]:5.2f}", "" if n == "pop60m" else "pop60m-minus R@100 " + c(ek.paired(p, g, "recall@100")))
for f in json.load(open("/work/research/r2/pop-ship/out/h6_fan_fits.json")):
    print(f["v"], f["cases"], f["person_case"], {k: round(v, 2) for k, v in f["w"].items()})
