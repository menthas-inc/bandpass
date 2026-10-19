"""Descriptives per call: what a second page holds vs a new fan's first page vs a ring page vs a ring list."""
import sys, glob; sys.path.insert(0, "/work/research/r3/density")
import numpy as np, pandas as pd, dg
W = dg.world(); E = W["E"]
EP = E[E.src != "list"]
pair = EP[["fan", "ent"]].drop_duplicates()
holders = pair.groupby("ent").size()
def stats(name, e):
    e = e.drop_duplicates(["fan", "ent", "rid"])
    other = holders.reindex(e.ent).fillna(0).values - e.fan.isin(set(EP.fan)).values * 1  # holders besides this fan (approx: page fans)
    calls = e.rid.nunique()
    yr = pd.to_datetime(e.t, unit="ms").dt.year
    print(f"{name:14s} calls {calls:6d}  edges/call {len(e)/calls:6.1f}  held by another page fan {np.mean(other >= 1)*100:5.1f}%  by 5+ {np.mean(other >= 5)*100:5.1f}%  2026 share {np.mean(yr == 2026)*100:5.1f}%  median year {int(yr.median())}  new ents/call {(holders.reindex(e.ent).fillna(0).values <= 1).sum()/calls:5.1f}")
uni = W["uni"]
stats("depth-probe", EP[EP.req == "depth-probe"])
stats("syn-r1 deep", EP[(EP.req == "synthesis-r1") & (EP.src == "pd")])
stats("uniform p1", EP[(EP.req == "holdout") & (EP.src == "p1")])
stats("ring pages", EP[EP.req == "bg-ring"])
stats("bg-round0", EP[EP.req == "bg-round0"])
stats("design-v3", EP[EP.req == "synthesis-r2"])
L = E[(E.src == "list") & (E.req == "bg-ring")]
paged = set(EP.fan.unique())
print("ring lists: memberships/call", round(len(L) / L.rid.nunique(), 1), " on fans with a page", round(L.fan.isin(paged).mean() * 100, 1), "%  of which new (fan, album) pairs",
      round((~pd.MultiIndex.from_arrays([L.fan, L.ent]).isin(pd.MultiIndex.from_frame(pair))).mean() * 100, 1), "%")
lo = L[~L.fan.isin(paged)].groupby("fan").size()
print("ring lists: list-only fans", len(lo), " with 2+ memberships", int((lo >= 2).sum()), " with 3+", int((lo >= 3).sum()))
