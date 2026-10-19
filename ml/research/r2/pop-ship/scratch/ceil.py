import sys; sys.path.insert(0,"/work")
import pandas as pd; from lib import evalkit as ek
for u in ("album","label"):
  for T in ("T1","T2","T3"):
    d=pd.read_parquet(f"/work/research/r2/pop-ship/out/fan_{u}_{T}.parquet"); g=d[d.ranker=="pop60m"]; s=ek.summary(g,boot=200); print(u,T,"ceiling",round(100*s["ceiling"][0],1),"targets",len(g))
