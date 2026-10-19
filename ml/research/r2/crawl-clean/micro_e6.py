import pandas as pd
d = pd.read_csv("/work/research/r2/crawl-clean/out/e6-density.csv")
q = d[(d.kind == "cart") & (d.tag == "pre") & (d.ranker == "pop|w=60")]
print(q.groupby(["rule", "budget"]).hits.sum().unstack() / 3)
print("targets", q[(q.rule == "census0") & (q.budget == 500)].targets.sum() / 3)
