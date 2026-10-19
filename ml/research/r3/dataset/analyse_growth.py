"""Tables for D4 from out/growth.csv: loss per 1,000 calls removed (mean and 2.5-97.5% over draws), and the prefix curve."""
import pandas as pd
G = pd.read_csv("/work/research/r3/dataset/out/growth.csv")
full = G[G.source == "full"].iloc[0]
M = ["cases", "reach", "core10_fans", "core10_albums", "core10_edges", "ucore10_fans", "ucore10_edges"]
S = G[~G.source.isin(["full", "prefix"])]
rows = []
for s, g in S.groupby("source"):
    r = {"source": s, "calls": int(g.calls.iloc[0])}
    for m in M:
        loss = full[m] - g[m]
        r[m] = f"{loss.mean():,.0f} [{loss.quantile(.025):,.0f}, {loss.quantile(.975):,.0f}]"
    r["_sort"] = (full["core10_edges"] - g["core10_edges"]).mean()
    rows.append(r)
T = pd.DataFrame(rows).sort_values("_sort", ascending=False).drop(columns="_sort")
print("| " + " | ".join(T.columns) + " |\n|" + " --- |" * len(T.columns))
for r in T.itertuples(index=False):
    print("| " + " | ".join(str(x) for x in r) + " |")
P = G[G.source == "prefix"][["draw", "calls"] + M + ["page_edges", "targets"]]
P["reach_share"] = (P.reach / P.targets).round(3)
print(P.to_string(index=False))
