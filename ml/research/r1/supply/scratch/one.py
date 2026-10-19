import sys; sys.path.insert(0,"/work"); sys.path.insert(0,"/work/research/r1/supply")
import pandas as pd
R=pd.read_parquet("/work/research/r1/supply/rev_c22.parquet")
r=R[(R.ranker=="feed-mix")&(R.origin==R[R.origin>=1754092800000].origin.min())]
print(r[["origin","target","rank","cold","avail","seg","in_DF"]])
# E1 feed-mix hits not available
e1=R[(R.tag=="pre")&(R.origin>=1704067200000)]
for n in ("feed-mix","S-mix","pop|w=60","U-mix"):
    x=e1[e1.ranker==n]; h=x["rank"].astype(float)<100
    print(n,"hits",int(h.sum()),"hits on cold",int((h&x.cold).sum()),"hits unavailable",int((h&~x.avail).sum()))
