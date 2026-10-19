import sys; sys.path.insert(0, "/work/research/r3/density")
import pandas as pd, dg
H = pd.read_parquet(dg.OUT + "h4post.parquet")
P = H.pivot_table(index="fan", columns="lists", values="RP3*"); Q = H.pivot_table(index="fan", columns="lists", values="pop")
print(P.mean() * 100)
for c in P.columns[1:]:
    print("RP3* lists", c, "minus 0:", dg.fmt(dg.boot_mean(P[c] - P[0])), " delta(RP3*-pop):", dg.fmt(dg.boot_mean((P[c] - Q[c]) - (P[0] - Q[0]))))
