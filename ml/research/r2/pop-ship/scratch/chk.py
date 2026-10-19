import pandas as pd
for T in ("T1","T2","T3"):
    d=pd.read_parquet(f"/work/research/r2/pop-ship/out/fan_label_{T}.parquet"); print(T, d["T"].unique(), len(d), d.groupby("ranker")["rank"].apply(lambda r: int((r.astype(float)<100).sum())).to_dict())
