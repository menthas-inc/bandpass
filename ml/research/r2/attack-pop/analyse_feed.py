import sys; sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r2/attack-pop")
import pandas as pd, numpy as np
import analyse as A
for tie in ("idx", "seed0"):
    R = A.load("feed", tie)
    for k, m in A.strata(R).items():
        pc = A.per_cart(R, m, "hit")
        t = A.diff(pc, A.BASE, "ctl|feed")
        print(tie, f"{k:10s} levels pop2 {pc[A.BASE].mean()*100:.2f} feed {pc['ctl|feed'].mean()*100:.2f}  pop2 - feed {A.fmt(t)}  micro {A.micro(R, m, A.BASE, 'ctl|feed')}")
