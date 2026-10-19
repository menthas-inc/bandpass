import pandas as pd, numpy as np
O="/work/research/r1/content/out"
R=pd.read_parquet(f"{O}/rows_person.parquet"); P=R[(R.ranker=="pop|w=60")&(R.scope=="all")&(R.tag=="pre")]
a=P.assign(h=P["rank"]<100).groupby("origin").h.mean()*100
F=pd.read_parquet(f"{O}/fix_person.parquet"); F=F[(F.ranker=="pop|w=60")&(F.scope=="allR")]
b=F.groupby("origin").hit.mean()*100
X=pd.DataFrame({"index_ties":a,"random_ties":b}); print(X.round(2)); print(X.mean().round(2))
print("targets", len(P), len(F))
