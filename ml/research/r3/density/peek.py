import pandas as pd, glob
D="/work/research/r3/density/out/"
R=pd.concat([pd.read_parquet(f) for f in sorted(glob.glob(D+"resp-*.parquet"))])
P=pd.concat([pd.read_parquet(f) for f in sorted(glob.glob(D+"pitems-*.parquet"))])
L=pd.concat([pd.read_parquet(f) for f in sorted(glob.glob(D+"lmem-*.parquet"))])
print(len(R), len(P), len(L))
print(R.groupby(["endpoint","requester","deep"]).agg(n=("rid","size"), items=("n","mean"), more=("more","mean")).to_string())
print(P.t.isna().sum(), L.t.isna().sum(), P.head(2).to_string())
