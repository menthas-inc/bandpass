import pandas as pd
for f in ["research/r1/structure/out_rev/person_cart_band_2021.parquet","research/r1/supply/rev_c22.parquet","research/r1/person/out/h6/g72.parquet","research/r1/structure/out_rev/port_person_cart_album.parquet"]:
    d = pd.read_parquet(f); o = pd.to_datetime(d.origin, unit="ms")
    print(f, o.min(), o.max(), d.groupby("tag").origin.nunique().to_dict(), sorted(d.ranker.unique())[:40])
import pickle
x = pickle.load(open("research/r1/loop/arms_rows.pkl","rb")); print(type(x), (list(x.keys())[:20] if isinstance(x, dict) else len(x)))
