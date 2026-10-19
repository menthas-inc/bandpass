import sys, pandas as pd
pd.set_option("display.width", 250); pd.set_option("display.max_rows", 500)
for f in sys.argv[1:]:
    d = pd.read_csv(f)
    if f.startswith("null"):
        d = d[d.horizon == "8wk"]
        p = d.pivot_table(index=["model", "K", "h", "q_min"], columns="pair", values="type1").round(4)
        dr = d[d.q_min == 10].pivot_table(index=["model", "K", "h"], columns="pair", values="drift").round(3)
        print(f, "bound", d.bound.iloc[0], "+2SE", round(d.bound.iloc[0] + 2 * d.se.iloc[0], 4)); print(p); print("drift per credit (q_min 10)"); print(dr)
        print(d[d.q_min == 10].groupby(["model", "K", "h"])[["share0", "share1", "share2", "depth0", "depth1", "depth2"]].first().round(3))
    else:
        print(f); print(d[d.weeks == 8].pivot_table(index=["pace", "h", "scenario"], columns="q_min", values="replace").round(3))
        print(d[(d.q_min == 5)].pivot_table(index=["pace", "h", "scenario"], columns="weeks", values="replace").round(3))
