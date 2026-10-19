import pandas as pd
d=pd.read_parquet("/work/research/r2/pop-ship/out/person_album.parquet.part"); d=d[d.tie=="index"]
print(d.origin.nunique(), d.groupby("ranker")["rank"].apply(lambda r: int((r.astype(float)<100).sum())).to_dict())
