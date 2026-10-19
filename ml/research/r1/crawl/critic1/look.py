import pandas as pd
d=pd.read_csv("/work/research/r1/crawl/out/breadth-rows.csv")
d=d[(d.tag=="pre")&(d.strict)]
p=d.pivot_table(index=["i"],columns=["N","seed"],values="r100")
print((p*100).round(2).to_string())
c=d.pivot_table(index="i",columns="N",values="ceil").mul(100).round(1); print(c)
