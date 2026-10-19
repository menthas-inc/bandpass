
import pandas as pd
d=pd.read_csv('research/r2/crawl-clean/out/e5-nextpop-full.csv'); d['arm']=d.set.str.replace(r'\d+$','',regex=True)
q=d[(d.kind=='cart')&(d.tag=='pre')&(d.ranker=='pop|w=60')]
print(q.groupby(['ci','arm']).n_adm.mean().unstack().round(0).to_string())

