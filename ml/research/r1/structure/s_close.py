"""S4's asked split, non-strict T1 album (strict drops every fan under 9 shared): s >= 3 against s < 3, FULL."""
import sys; sys.path.insert(0, "/work")
import pandas as pd
from lib import evalkit as ek
D = "research/r1/structure/out_n_T1/"
d = pd.read_parquet(D + "fan_album.parquet"); cv = pd.read_parquet(D + "cov_album.parquet")
c = lambda t: f"{100 * t[0]:+.2f} [{100 * t[1]:+.2f}, {100 * t[2]:+.2f}]"
for lab, fans in (("s >= 3", set(cv.fan[cv.s >= 3])), ("s < 3", set(cv.fan[cv.s < 3]))):
    x = d[d.fan.isin(fans)]
    a, b = x[x.ranker == "rp3|a=0.5,b=0.0"], x[x.ranker == "pop|w=60"]
    print(f"- {lab}: {len(fans)} fans; rp3 R@100 {100 * ek.case_metrics(a)['recall@100'].mean():.2f}, pop w=60 {100 * ek.case_metrics(b)['recall@100'].mean():.2f}, "
          f"diff {c(ek.paired(a, b, 'recall@100'))}; ceiling {100 * ek.case_metrics(a)['ceiling'].mean():.1f}")
