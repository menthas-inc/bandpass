import pandas as pd
pd.set_option("display.width", 250); pd.set_option("display.max_rows", 500)
for f in ("null_ext_3team", "null_pin_3team", "null_ext_pairs", "null_ext_2team_eqown", "null_pin_2team_eqown"):
    d = pd.read_csv(f + ".csv"); thr = d.bound.iloc[0] + 2 * d.se.iloc[0]
    e = d[d.horizon == "8wk"]
    t = e.pivot_table(index=["model", "K", "h"], columns="pair", values="type1", aggfunc="max").round(3)
    u = d[d.horizon == "uncapped"].pivot_table(index=["model", "K", "h"], columns="pair", values="type1", aggfunc="max").round(3)
    dr = e[e.q_min == 10].pivot_table(index=["model", "K", "h"], columns="pair", values="drift").round(3)
    sh = e[e.q_min == 10].groupby(["model", "K", "h"])[["share0", "share1", "share2", "depth0", "depth1", "depth2"]].first().round(3)
    print(f"\n=== {f}: kill threshold {thr:.4f}; 8wk type I (max over q_min) | uncapped | drift (q10) | shares, depth")
    print(pd.concat([t, u.add_suffix(" unc"), dr.add_suffix(" drift"), sh], axis=1))
    prim = e[(e.model.isin(["N1", "N2"])) & (e.K.isin([60, 200]))]
    print("primary cells over threshold:", int((prim.type1 > thr).sum()), "of", len(prim), "; max", prim.type1.max().round(4))
