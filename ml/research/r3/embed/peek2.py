import sys, glob; sys.path.insert(0, "/work")
import pandas as pd, numpy as np
from lib import evalkit as ek
M_ = sys.argv[2] if len(sys.argv) > 2 else "rh"; B = pd.read_parquet(f"/work/research/r3/embed/out/{M_}_base.parquet"); B = B[B.tag == sys.argv[1]]
F = pd.concat([pd.read_parquet(p).assign(ranker=lambda d, p=p: d.ranker.where(~d.ranker.str.startswith("blend"), d.ranker + "@" + p.split("_final_")[1].split("_")[1])) for p in glob.glob(f"/work/research/r3/embed/out/{M_}_k*_final_*_{sys.argv[1]}.parquet")])
ref = B[B.ranker == "rp3_b0.25"]
for n, g in list(B.groupby("ranker")) + list(F.groupby("ranker")):
    s = ek.summary(g, boot=200)
    d = ek.paired(g, ref, "recall@100", boot=1000) if n != "rp3_b0.25" else (0, 0, 0)
    d20 = ek.paired(g, ref, "recall@20", boot=1000) if n != "rp3_b0.25" else (0, 0, 0)
    print(f"{n:32s} R@100 {100*s['recall@100'][0]:6.2f} R@20 {100*s['recall@20'][0]:6.2f}  dR@100 {100*d[0]:+.2f} [{100*d[1]:+.2f},{100*d[2]:+.2f}]  dR@20 {100*d20[0]:+.2f} [{100*d20[1]:+.2f},{100*d20[2]:+.2f}]")
