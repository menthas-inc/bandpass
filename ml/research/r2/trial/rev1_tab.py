"""Tabulate the amendment-2 null runs: max type I per file and horizon, and cells over 0.05 + 2 SE (0.0597)."""
import glob, pandas as pd
for f in sorted(glob.glob("/work/research/r2/trial/null_*_K*.csv")):
    d = pd.read_csv(f); d = d[d.model != "N0"]
    if d.share0.isna().all(): print(f.split("/")[-1], "empty lists"); continue
    g = d.groupby(["horizon", "model"]).type1.max().round(4).to_dict()
    print(f.split("/")[-1], g, "cells>0.0597:", int((d.type1 > 0.0597).sum()), "of", len(d))
