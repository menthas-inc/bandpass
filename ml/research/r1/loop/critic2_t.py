import sys, pickle; sys.path.insert(0, "/work")
import pandas as pd
W = pickle.load(open("/work/research/r1/loop/world.pkl", "rb"))
P = W.edges[W.edges.src != "list"]; ts = pd.to_datetime(P.t, unit="ms")
print(W.edges.src.value_counts().to_dict()); print("page edges on day 1 of month:", round((ts.dt.day == 1).mean(), 3), "at midnight:", round(((ts.dt.hour == 0) & (ts.dt.minute == 0)).mean(), 3))
