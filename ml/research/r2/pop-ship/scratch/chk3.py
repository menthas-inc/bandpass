import pandas as pd, numpy as np
d=pd.read_parquet("/work/research/r2/pop-ship/out/person_album.parquet"); d=d[d.tie=="index"]
for n in ("012s+d","012s","pop60m"):
    g=d[d.ranker==n]; r=g["rank"].astype(float)
    print(n, "hits@100 on G targets", int((r[g.in_G]<100).sum()), "on band-term-only targets", int((r[~g.in_G]<100).sum()), "of", int((~g.in_G).sum()), "| median rank of band-term targets", np.nanmedian(r[~g.in_G]) if (~g.in_G).any() else None, "| candidates", int(g.candidates.median()))
