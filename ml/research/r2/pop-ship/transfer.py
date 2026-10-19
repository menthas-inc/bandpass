"""Transfer (evidence standard 8): Kendall tau between the R0 T1 fan ordering and the person's cart ordering of the same
configurations, R@100, with evalkit's shared-resample interval."""
import sys
sys.path.insert(0, "/work")
import pandas as pd
from lib import evalkit as ek
D = "/work/research/r2/pop-ship/out/"
for unit in sys.argv[1:]:
    f = pd.read_parquet(D + f"fan_{unit}_T1.parquet"); p = pd.read_parquet(D + f"person_{unit}.parquet")
    p = p[p.tie == "index"].drop(columns=["tie", "in_G"])
    for names in (("pop2", "pop60m", "pop60", "pop2m"), ("pop2", "pop60m", "pop60", "pop2m", "012s")):
        fr = {n: g for n, g in f.groupby("ranker") if n in names}; pr = {n: g for n, g in p.groupby("ranker") if n in names}
        t = ek.kendall_boot(fr, pr, "recall@100", boot=500)
        print(f"{unit} {names}: tau {t[0]:+.2f} [{t[1]:+.2f}, {t[2]:+.2f}]")
