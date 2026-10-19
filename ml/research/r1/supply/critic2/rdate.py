"""Critic 2: do discography release_date values carry a time of day (a publish moment), or only a date?"""
import sys; sys.path.insert(0, "/work"); sys.path.insert(0, "/work/research/r1/supply")
import numpy as np, pandas as pd
from supply import discographies
from lib import evalkit as ek
D = discographies("/work/data/snapshots/crawl-20261017T200735.db")
t = pd.to_datetime(pd.Series([r[2] for _, (_, rel) in D.items() for r in rel]), unit="ms")
print("releases", len(t), "share with a non-midnight UTC time", round((t.dt.floor("D") != t).mean(), 3))
print(t.dt.hour.value_counts().head(8).to_string())
W = ek.load_world("/work/data/snapshots/crawl-20261017T184704.db") if False else None
