"""Descriptive: which fans with a page would lib/evalkit.admissible keep (on a buyer list of the person's items)?"""
import sys; sys.path.insert(0, "/work/research/r3/density"); sys.path.insert(0, "/work")
import pandas as pd, dg
from lib.bpdata import load_export
R, P, L = dg.load(); x = load_export()
own = set(x.owned.key) | set(x.wished)
onlist = set(L.fan[L.key.isin(own)].unique())
first = R[(R.endpoint == "collection_items") & ~R.deep].sort_values("rid").drop_duplicates("fan")
first["adm"] = first.fan.isin(onlist)
print(first.groupby("requester").adm.agg(["size", "mean"]).round(3).to_string())
print("all fans with a page", len(first), "admissible", int(first.adm.sum()))
