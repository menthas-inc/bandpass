"""D1 follow-up: at which response id of the pin does the builder's count of fans with a dated page equal the brief's
36,206, and do the brief's other counts match at that same prefix? 0 calls."""
import json, os, sys
sys.path.insert(0, "/work/dataset")
import numpy as np, pandas as pd
from build import kcore
PARTS = "/work/data/dataset/parts/coll"
c = pd.concat([pd.read_parquet(os.path.join(PARTS, f), columns=["rid", "fan_id", "tralbum_type", "tralbum_id", "album_id", "purchased"]) for f in sorted(os.listdir(PARTS))])
c = c.dropna(subset=["fan_id", "tralbum_id", "purchased"])
PERSON = json.load(open("/work/data/dataset/v1/manifest.json"))["person_fan_id"]  # not hardcoded in the repo
c = c[c.tralbum_type.isin(["a", "t"]) & (c.fan_id != PERSON)]
t2a = pd.read_parquet("/work/data/dataset/v1/tables/tracks.parquet").set_index("track_id").album_id
alb = c.album_id.where(c.tralbum_type != "a", c.tralbum_id)
m = alb.isna(); alb[m] = c.tralbum_id[m].map(t2a)
c["e"] = np.where(alb.notna(), alb.fillna(0).astype("int64"), -c.tralbum_id.astype("int64"))
first = c.groupby("fan_id").rid.min()
resp = pd.read_parquet("/work/data/dataset/v1/tables/responses.parquet").set_index("rid").fetched_at
def at(top):
    d = c[c.rid <= top][["fan_id", "e"]].drop_duplicates()
    fi, ai = pd.factorize(d.fan_id)[0], pd.factorize(d.e)[0]
    deg = np.bincount(ai); k = kcore(fi, ai, 10)
    l = pd.read_parquet("/work/data/dataset/v1/tables/lists.parquet")
    return dict(top=top, at=str(pd.Timestamp(int(resp.loc[:top].max()), unit="ms")), fans=d.fan_id.nunique(), edges=len(d), albums=len(deg),
                deg1=round(float((deg == 1).mean()), 3), deg5=int((deg >= 5).sum()), core10=(int(np.unique(fi[k]).size), int(np.unique(ai[k]).size), int(k.sum())))
srt = np.sort(first.values)
top = int(srt[36206 - 1])  # the response that brought the 36,206th fan
for t in (top - 2000, top, top + 2000, int(c.rid.max())):
    print(at(t), flush=True)
